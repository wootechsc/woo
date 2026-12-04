import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  isWithinBusinessHours,
  calculateNextStepTime,
  interpolateVariables,
  personalizeMessageWithAi,
  CadenceStep,
  LeadContext,
} from '@/lib/cadences/engine';
import { getCurrentAccount } from '@/lib/auth/account';
import { sendCommercialEmail } from '@/lib/email/smtp-client';
import { resolveProvider, type ProviderId } from '@/lib/whatsapp/providers';
import { decrypt } from '@/lib/whatsapp/encryption';

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase admin credentials missing.');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization') || '';
    const cronSecretHeader = request.headers.get('x-cron-secret') || '';
    const isCron =
      process.env.AUTOMATION_CRON_SECRET &&
      (cronSecretHeader === process.env.AUTOMATION_CRON_SECRET ||
        authHeader === `Bearer ${process.env.AUTOMATION_CRON_SECRET}`);

    let accountId: string | null = null;
    if (!isCron) {
      const ctx = await getCurrentAccount();
      accountId = ctx.accountId;
    }

    const supabase = getSupabaseAdmin();

    // 1. Fetch pending enrollments due
    let query = supabase
      .from('cadence_enrollments')
      .select('*, cadences(*, cadence_steps(*)), prospecting_leads(*, companies(*))')
      .eq('status', 'active')
      .lte('next_step_at', new Date().toISOString())
      .limit(20);

    if (accountId) {
      query = query.eq('account_id', accountId);
    }

    const { data: enrollments, error: enrollErr } = await query;
    if (enrollErr) {
      return NextResponse.json({ error: enrollErr.message }, { status: 400 });
    }

    if (!enrollments || enrollments.length === 0) {
      return NextResponse.json({ processed: 0, message: 'Nenhuma etapa de cadência pendente no momento.' });
    }

    let processedCount = 0;
    const now = new Date();

    for (const enr of enrollments) {
      const cadence = enr.cadences as any;
      if (!cadence || !cadence.is_active) continue;

      // Check business hours
      if (!isWithinBusinessHours(now, cadence.settings)) {
        continue;
      }

      // Check daily limit for this account
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const { count: dailyCount } = await supabase
        .from('cadence_logs')
        .select('*', { count: 'exact', head: true })
        .eq('account_id', enr.account_id)
        .gte('sent_at', startOfDay)
        .in('status', ['sent', 'delivered']);

      const dailyLimit = cadence.settings?.daily_limit || 50;
      if ((dailyCount || 0) >= dailyLimit) {
        continue; // Skip, account reached daily quota
      }

      // Find current step
      const steps: CadenceStep[] = (cadence.cadence_steps || []).sort(
        (a: CadenceStep, b: CadenceStep) => a.step_order - b.step_order
      );

      const currentStep = steps.find((s) => s.step_order === enr.current_step_order);
      if (!currentStep) {
        // No current step found -> complete enrollment
        await supabase
          .from('cadence_enrollments')
          .update({ status: 'completed', updated_at: now.toISOString() })
          .eq('id', enr.id);
        continue;
      }

      // Human-review steps must never auto-send. Persist a draft for the
      // Inbox and advance the enrollment without counting a send.
      if ((currentStep as CadenceStep & { requires_human_review?: boolean }).requires_human_review) {
        const { createFollowupDraft } = await import('@/lib/cadences/followup-draft');
        let conversationId: string | null = null;
        if (enr.contact_id) {
          const { data: conv } = await supabase
            .from('conversations')
            .select('id')
            .eq('account_id', enr.account_id)
            .eq('contact_id', enr.contact_id)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();
          conversationId = conv?.id ?? null;
        }
        try {
          await createFollowupDraft(supabase, {
            accountId: enr.account_id,
            enrollmentId: enr.id,
            conversationId,
            useAi: Boolean(currentStep.ai_personalize),
          });
        } catch (draftErr) {
          console.warn('[cadence-queue] draft creation failed:', draftErr);
        }

        const nextIdx = steps.findIndex((s) => s.step_order === currentStep.step_order) + 1;
        const reviewNext = steps[nextIdx];
        if (reviewNext) {
          const nextTime = calculateNextStepTime(now, reviewNext.delay_days, reviewNext.delay_hours, cadence.settings);
          await supabase
            .from('cadence_enrollments')
            .update({
              current_step_order: reviewNext.step_order,
              next_step_at: nextTime.toISOString(),
              updated_at: now.toISOString(),
            })
            .eq('id', enr.id);
        } else {
          await supabase
            .from('cadence_enrollments')
            .update({ status: 'completed', updated_at: now.toISOString() })
            .eq('id', enr.id);
        }
        processedCount++;
        continue;
      }

      // Prepare lead context
      const lead = enr.prospecting_leads;
      const company = lead?.companies;
      const leadCtx: LeadContext = {
        id: lead?.id || enr.lead_id,
        name: lead?.name || 'Cliente',
        tradeName: lead?.trade_name || company?.razao_social,
        companyName: company?.razao_social || lead?.trade_name,
        cnpj: lead?.cnpj,
        phone: lead?.phone,
        email: lead?.email,
        city: lead?.city,
        state: lead?.state,
      };

      // Render message
      let renderedBody = interpolateVariables(currentStep.template_body, leadCtx);
      if (currentStep.ai_personalize) {
        renderedBody = await personalizeMessageWithAi(
          enr.account_id,
          currentStep.template_body,
          leadCtx,
          currentStep.ai_prompt
        );
      }

      let dispatchStatus: 'sent' | 'failed' | 'skipped' = 'sent';
      let errorMsg: string | undefined;

      if (currentStep.channel === 'email') {
        if (!leadCtx.email) {
          dispatchStatus = 'skipped';
          errorMsg = 'Lead sem endereço de e-mail cadastrado';
        } else {
          const subject = interpolateVariables(
            currentStep.template_subject || 'Contato comercial — {{company}}',
            leadCtx
          );
          const emailRes = await sendCommercialEmail({
            accountId: enr.account_id,
            to: leadCtx.email,
            subject,
            text: renderedBody,
            leadId: leadCtx.id,
            cadenceId: cadence.id,
            enrollmentId: enr.id,
          });
          if (!emailRes.success) {
            dispatchStatus = emailRes.skipped ? 'skipped' : 'failed';
            errorMsg = emailRes.skipReason || emailRes.error;
          }
        }
      } else if (currentStep.channel === 'whatsapp') {
        if (!leadCtx.phone) {
          dispatchStatus = 'skipped';
          errorMsg = 'Lead sem telefone/WhatsApp cadastrado';
        } else {
          const { data: connChannel } = await supabase
            .from('whatsapp_channels')
            .select('id, provider, phone_number_id, access_token')
            .eq('account_id', enr.account_id)
            .eq('connection_state', 'connected')
            .limit(1)
            .maybeSingle();

          let waChannel = connChannel;
          if (!waChannel) {
            const { data: wcConfig } = await supabase
              .from('whatsapp_config')
              .select('id, provider, phone_number_id, access_token, status')
              .eq('account_id', enr.account_id)
              .maybeSingle();
            if (wcConfig && wcConfig.status === 'connected') {
              waChannel = wcConfig;
            }
          }
          if (!waChannel) {
            const { data: fallbackWaha } = await supabase
              .from('whatsapp_channels')
              .select('id, provider, phone_number_id, access_token')
              .eq('account_id', enr.account_id)
              .eq('provider', 'waha')
              .limit(1)
              .maybeSingle();
            if (fallbackWaha) waChannel = fallbackWaha;
          }

          if (!waChannel?.phone_number_id) {
            dispatchStatus = 'failed';
            errorMsg = 'Nenhum canal WhatsApp conectado para disparo';
          } else {
            let accessToken = '';
            if (waChannel.access_token) {
              try {
                accessToken = decrypt(waChannel.access_token);
              } catch {
                accessToken = waChannel.access_token;
              }
            }
            const provider = resolveProvider(
              (waChannel.provider as ProviderId) || 'meta'
            );
            try {
              await provider.sendText({
                phoneNumberId: waChannel.phone_number_id,
                accessToken,
                to: leadCtx.phone,
                text: renderedBody,
              });
            } catch (waErr) {
              dispatchStatus = 'failed';
              errorMsg =
                waErr instanceof Error
                  ? waErr.message
                  : 'Falha ao enviar mensagem pelo WhatsApp';
            }
          }
        }
      }

      // Log dispatch
      await supabase.from('cadence_logs').insert({
        account_id: enr.account_id,
        enrollment_id: enr.id,
        cadence_id: cadence.id,
        step_id: currentStep.id,
        channel: currentStep.channel,
        status: dispatchStatus,
        message_rendered: renderedBody,
        error_message: errorMsg || null,
        sent_at: now.toISOString(),
      });

      // Find next step
      const nextStepIndex = steps.findIndex((s) => s.step_order === currentStep.step_order) + 1;
      const nextStep = steps[nextStepIndex];

      if (nextStep) {
        const nextTime = calculateNextStepTime(now, nextStep.delay_days, nextStep.delay_hours, cadence.settings);
        await supabase
          .from('cadence_enrollments')
          .update({
            current_step_order: nextStep.step_order,
            next_step_at: nextTime.toISOString(),
            last_contacted_at: now.toISOString(),
            updated_at: now.toISOString(),
          })
          .eq('id', enr.id);
      } else {
        // Completed all steps
        await supabase
          .from('cadence_enrollments')
          .update({
            status: 'completed',
            last_contacted_at: now.toISOString(),
            updated_at: now.toISOString(),
          })
          .eq('id', enr.id);
      }

      processedCount++;
    }

    return NextResponse.json({
      success: true,
      processed: processedCount,
      evaluated: enrollments.length,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
