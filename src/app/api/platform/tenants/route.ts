import { NextResponse } from 'next/server';
import { requirePlatformRole } from '@/lib/saas/platform-access';
import { toErrorResponse } from '@/lib/auth/account';
import { resellerAdminClient } from '@/lib/resellers/admin-client';
import { assignPlanToAccount } from '@/lib/saas/subscriptions';
import { applyNicheModules } from '@/lib/saas/modules';
import { isSegmentId } from '@/lib/segments';
import { seedSegmentResources } from '@/lib/segments/seeding';
import { filterVisibleAccountMemberRows } from '@/lib/account/member-visibility';
import type { SubscriptionStatus } from '@/lib/saas/types';

export const runtime = 'nodejs';

const VALID_SUBSCRIPTION_STATUSES = new Set<SubscriptionStatus>([
  'active',
  'trial',
  'past_due',
  'suspended',
  'canceled',
]);

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function GET() {
  try {
    await requirePlatformRole('mega_admin');
    const admin = resellerAdminClient();

    const [accountsRes, profilesRes, channelsRes, subscriptionsRes, accountModulesRes] = await Promise.all([
      admin
        .from('accounts')
        .select('id, name, owner_user_id, segment, created_at, reseller_id, resellers(name)')
        .order('created_at', { ascending: false }),
      admin
        .from('profiles')
        .select('account_id, user_id, full_name, email, account_role, created_at'),
      admin.from('whatsapp_channels').select('account_id'),
      admin
        .from('subscriptions')
        .select('account_id, plan_id, status, current_period_start, current_period_end, plans(id, code, name)'),
      admin.from('account_modules').select('account_id, module_code, enabled').eq('module_code', 'medical_clinic_commercial'),
    ]);

    if (accountsRes.error) {
      return NextResponse.json({ error: accountsRes.error.message }, { status: 400 });
    }

    type ProfileRow = {
      account_id: string | null;
      user_id: string;
      full_name: string | null;
      email: string | null;
      account_role: string | null;
      created_at?: string;
    };

    const profilesByAccount = new Map<string, ProfileRow[]>();
    for (const p of (profilesRes.data ?? []) as ProfileRow[]) {
      if (!p.account_id) continue;
      const list = profilesByAccount.get(p.account_id) ?? [];
      list.push(p);
      profilesByAccount.set(p.account_id, list);
    }

    const channelsByAccount = new Map<string, number>();
    for (const c of (channelsRes.data ?? []) as Array<{ account_id: string | null }>) {
      if (c.account_id) {
        channelsByAccount.set(c.account_id, (channelsByAccount.get(c.account_id) ?? 0) + 1);
      }
    }

    const medicalModuleByAccount = new Map<string, boolean>();
    for (const row of (accountModulesRes.data ?? []) as Array<{ account_id: string; enabled?: boolean | null }>) {
      medicalModuleByAccount.set(row.account_id, row.enabled === true);
    }

    type RawSubscription = {
      account_id: string;
      plan_id: string;
      status: string;
      current_period_start: string;
      current_period_end: string;
      plans?:
        | { id: string; code: string; name: string }
        | Array<{ id: string; code: string; name: string }>
        | null;
    };

    const subscriptionByAccount = new Map<
      string,
      {
        planId: string;
        planCode: string;
        planName: string;
        status: string;
        currentPeriodStart: string;
        currentPeriodEnd: string;
      }
    >();

    for (const s of (subscriptionsRes.data ?? []) as unknown as RawSubscription[]) {
      const planObj = Array.isArray(s.plans) ? s.plans[0] : s.plans;
      subscriptionByAccount.set(s.account_id, {
        planId: s.plan_id,
        planCode: planObj?.code ?? '',
        planName: planObj?.name ?? 'Plano Personalizado',
        status: s.status,
        currentPeriodStart: s.current_period_start,
        currentPeriodEnd: s.current_period_end,
      });
    }

    type RawAccount = {
      id: string;
      name: string;
      owner_user_id?: string | null;
      segment?: string | null;
      created_at: string;
      reseller_id?: string | null;
      resellers?: { name?: string | null } | Array<{ name?: string | null }> | null;
    };

    const megaAdminUserIds = new Set<string>();
    const resellerSuperAdminsByReseller = new Map<string, Set<string>>();
    try {
      const [platformMembersRes, resellerMembersRes] = await Promise.all([
        admin.from('platform_members').select('user_id, role').eq('role', 'mega_admin'),
        admin.from('reseller_members').select('reseller_id, user_id, role').eq('role', 'super_admin'),
      ]);
      for (const pm of (platformMembersRes?.data ?? []) as Array<{ user_id?: string | null }>) {
        if (pm.user_id) megaAdminUserIds.add(pm.user_id);
      }
      for (const rm of (resellerMembersRes?.data ?? []) as Array<{
        reseller_id?: string | null;
        user_id?: string | null;
      }>) {
        if (!rm.reseller_id || !rm.user_id) continue;
        const set = resellerSuperAdminsByReseller.get(rm.reseller_id) ?? new Set<string>();
        set.add(rm.user_id);
        resellerSuperAdminsByReseller.set(rm.reseller_id, set);
      }
    } catch {
      // Best-effort filter; tolerate environments/mocks without these tables.
    }

    const tenants = ((accountsRes.data ?? []) as unknown as RawAccount[]).map((a) => {
      const rObj = Array.isArray(a.resellers) ? a.resellers[0] : a.resellers;
      const rawMembers = profilesByAccount.get(a.id) ?? [];
      const resellerSuperAdminIds =
        a.reseller_id ? resellerSuperAdminsByReseller.get(a.reseller_id) ?? new Set<string>() : new Set<string>();
      const members = filterVisibleAccountMemberRows(rawMembers, {
        accountOwnerUserId: a.owner_user_id ?? null,
        accountResellerId: a.reseller_id ?? null,
        megaAdminUserIds,
        resellerSuperAdminUserIds: resellerSuperAdminIds,
        callerIsMegaAdmin: true,
      });
      const ownerProfile =
        members.find((m) => a.owner_user_id && m.user_id === a.owner_user_id) ??
        members.find((m) => m.account_role === 'owner') ??
        members[0] ??
        null;

      const sub = subscriptionByAccount.get(a.id) ?? null;

      return {
        id: a.id,
        name: a.name,
        segment: a.segment ?? 'generico',
        resellerId: a.reseller_id ?? null,
        resellerName: rObj?.name ?? (a.reseller_id ? 'Revenda' : 'Direto / SaaS'),
        isDirect: !a.reseller_id,
        ownerUserId: a.owner_user_id ?? ownerProfile?.user_id ?? null,
        ownerName: ownerProfile?.full_name || a.name,
        ownerEmail: ownerProfile?.email ?? null,
        users: members.map((m) => ({
          userId: m.user_id,
          fullName: m.full_name || m.email || 'Usuário',
          email: m.email,
          role: m.account_role ?? 'member',
        })),
        channelsCount: channelsByAccount.get(a.id) ?? 0,
        usersCount: members.length,
        subscription: sub,
        createdAt: a.created_at,
        medicalClinicCommercialEnabled: medicalModuleByAccount.get(a.id) ?? false,
      };
    });

    return NextResponse.json({ tenants });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requirePlatformRole('mega_admin');

    const body = (await request.json().catch(() => null)) as {
      fullName?: unknown;
      email?: unknown;
      password?: unknown;
      companyName?: unknown;
      segment?: unknown;
      planCode?: unknown;
      subscriptionStatus?: unknown;
      periodDays?: unknown;
    } | null;

    const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const rawCompanyName =
      typeof body?.companyName === 'string' ? body.companyName.trim() : '';
    const companyName = rawCompanyName || fullName;
    const rawSegment =
      typeof body?.segment === 'string' ? body.segment.trim().toLowerCase() : 'generico';
    const segment = isSegmentId(rawSegment) ? rawSegment : 'generico';
    const planCode =
      typeof body?.planCode === 'string' ? body.planCode.trim().toLowerCase() : '';
    const subscriptionStatus: SubscriptionStatus =
      body?.subscriptionStatus === 'trial' ? 'trial' : 'active';
    const rawPeriodDays = Number(body?.periodDays);
    const periodDays =
      Number.isFinite(rawPeriodDays) && rawPeriodDays >= 1
        ? Math.min(3650, Math.floor(rawPeriodDays))
        : 30;

    if (!fullName || !email || !password || !planCode) {
      return NextResponse.json(
        { error: 'Nome completo, e-mail, senha e plano são obrigatórios.' },
        { status: 400 }
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: 'Informe um endereço de e-mail válido.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'A senha inicial deve ter pelo menos 6 caracteres.' },
        { status: 400 }
      );
    }

    const admin = resellerAdminClient();

    // 1. Validate selected plan exists and is active
    const { data: plan, error: planErr } = await admin
      .from('plans')
      .select('id, code, name')
      .eq('code', planCode)
      .maybeSingle();

    if (planErr || !plan) {
      return NextResponse.json(
        { error: `Plano '${planCode}' não encontrado no sistema.` },
        { status: 400 }
      );
    }

    // 2. Check duplicate email in profiles before Auth user creation
    const { data: existingProfile } = await admin
      .from('profiles')
      .select('user_id')
      .eq('email', email)
      .maybeSingle();

    if (existingProfile?.user_id) {
      return NextResponse.json(
        { error: 'Já existe um usuário cadastrado com este e-mail.' },
        { status: 409 }
      );
    }

    // 3. Create Supabase Auth user (auto-confirmed so client can sign in immediately)
    const { data: authData, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
      },
    });

    if (authErr || !authData?.user) {
      const msg = authErr?.message || 'Erro ao criar usuário de acesso.';
      const isDuplicate =
        /already|exists|registered/i.test(msg) ||
        (authErr as { status?: number } | null)?.status === 422;
      return NextResponse.json(
        { error: isDuplicate ? 'Já existe um usuário cadastrado com este e-mail.' : msg },
        { status: isDuplicate ? 409 : 400 }
      );
    }

    const newUser = authData.user;
    let accountId: string | null = null;
    let createdAt = new Date().toISOString();

    try {
      // 4. Resolve account created by handle_new_user() trigger (or create explicitly as fallback)
      const { data: profileRow } = await admin
        .from('profiles')
        .select('account_id')
        .eq('user_id', newUser.id)
        .maybeSingle();

      if (profileRow?.account_id) {
        accountId = profileRow.account_id;
        const { data: updatedAcc, error: updErr } = await admin
          .from('accounts')
          .update({
            name: companyName,
            segment,
            reseller_id: null,
            onboarding_completed_at: new Date().toISOString(),
          })
          .eq('id', accountId)
          .select('id, created_at')
          .single();

        if (updErr) {
          throw new Error(updErr.message);
        }
        if (updatedAcc?.created_at) {
          createdAt = updatedAcc.created_at;
        }

        await admin
          .from('profiles')
          .update({
            full_name: fullName,
            email,
            account_role: 'owner',
          })
          .eq('user_id', newUser.id);
      } else {
        const { data: createdAcc, error: accErr } = await admin
          .from('accounts')
          .insert({
            name: companyName,
            owner_user_id: newUser.id,
            segment,
            reseller_id: null,
            onboarding_completed_at: new Date().toISOString(),
          })
          .select('id, created_at')
          .single();

        if (accErr || !createdAcc) {
          throw new Error(accErr?.message || 'Falha ao provisionar conta do usuário.');
        }

        accountId = createdAcc.id;
        createdAt = createdAcc.created_at;

        const { error: profInsertErr } = await admin.from('profiles').insert({
          user_id: newUser.id,
          full_name: fullName,
          email,
          account_id: accountId,
          account_role: 'owner',
        });

        if (profInsertErr) {
          throw new Error(profInsertErr.message);
        }
      }

      if (!accountId) {
        throw new Error('Não foi possível resolver a conta do usuário.');
      }

      // 5. Seed segment funnel, stages and fields + apply niche module preset (best-effort)
      try {
        await seedSegmentResources(admin, {
          accountId,
          userId: newUser.id,
        });
      } catch (seedErr) {
        console.warn('[platform/tenants] seed resources warning:', seedErr);
      }

      try {
        await applyNicheModules(admin, accountId, segment, { source: 'preset' });
      } catch (modErr) {
        console.warn('[platform/tenants] apply niche modules warning:', modErr);
      }

      // 6. Bind sold plan subscription
      const assigned = await assignPlanToAccount(
        admin,
        accountId,
        plan.code,
        subscriptionStatus,
        periodDays
      );

      if (!assigned) {
        throw new Error('Falha ao vincular plano à conta criada.');
      }
    } catch (setupErr) {
      // Best-effort rollback of Auth user if account/subscription setup failed
      try {
        await admin.auth.admin.deleteUser(newUser.id);
      } catch (cleanupErr) {
        console.warn('[platform/tenants] cleanup user warning:', cleanupErr);
      }
      console.error('[platform/tenants] POST setup error:', setupErr);
      return NextResponse.json(
        {
          error:
            setupErr instanceof Error
              ? setupErr.message
              : 'Não foi possível concluir o cadastro do usuário.',
        },
        { status: 500 }
      );
    }

    // 7. Audit trail
    try {
      await admin.from('audit_log').insert({
        account_id: accountId,
        actor_id: ctx.userId,
        actor_role: 'mega_admin',
        action: 'platform.direct_user_created',
        target_type: 'account',
        target_id: accountId,
        details: {
          user_id: newUser.id,
          email,
          full_name: fullName,
          company_name: companyName,
          segment,
          plan_code: plan.code,
          subscription_status: subscriptionStatus,
          period_days: periodDays,
        },
      });
    } catch (auditErr) {
      console.warn('[platform/tenants] audit log warning:', auditErr);
    }

    return NextResponse.json(
      {
        success: true,
        tenant: {
          id: accountId,
          name: companyName,
          segment,
          resellerId: null,
          resellerName: 'Direto / SaaS',
          isDirect: true,
          ownerUserId: newUser.id,
          ownerName: fullName,
          ownerEmail: email,
          users: [
            {
              userId: newUser.id,
              fullName,
              email,
              role: 'owner',
            },
          ],
          channelsCount: 0,
          usersCount: 1,
          subscription: {
            planId: plan.id,
            planCode: plan.code,
            planName: plan.name,
            status: subscriptionStatus,
            currentPeriodStart: new Date().toISOString(),
            currentPeriodEnd: new Date(
              Date.now() + periodDays * 24 * 60 * 60 * 1000
            ).toISOString(),
          },
          createdAt,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requirePlatformRole('mega_admin');

    const body = (await request.json().catch(() => null)) as {
      accountId?: unknown;
      planCode?: unknown;
      status?: unknown;
      periodDays?: unknown;
    } | null;

    const accountId = typeof body?.accountId === 'string' ? body.accountId.trim() : '';
    const planCode =
      typeof body?.planCode === 'string' ? body.planCode.trim().toLowerCase() : '';
    const rawStatus =
      typeof body?.status === 'string' ? (body.status.trim() as SubscriptionStatus) : 'active';
    const status: SubscriptionStatus = VALID_SUBSCRIPTION_STATUSES.has(rawStatus)
      ? rawStatus
      : 'active';
    const rawPeriodDays = Number(body?.periodDays);
    const periodDays =
      Number.isFinite(rawPeriodDays) && rawPeriodDays >= 1
        ? Math.min(3650, Math.floor(rawPeriodDays))
        : 30;

    if (!accountId || !planCode) {
      return NextResponse.json(
        { error: 'ID da conta e código do plano são obrigatórios.' },
        { status: 400 }
      );
    }

    const admin = resellerAdminClient();

    const { data: account, error: accErr } = await admin
      .from('accounts')
      .select('id, name')
      .eq('id', accountId)
      .maybeSingle();

    if (accErr || !account) {
      return NextResponse.json({ error: 'Conta não encontrada.' }, { status: 404 });
    }

    const { data: plan, error: planErr } = await admin
      .from('plans')
      .select('id, code, name')
      .eq('code', planCode)
      .maybeSingle();

    if (planErr || !plan) {
      return NextResponse.json(
        { error: `Plano '${planCode}' não encontrado no sistema.` },
        { status: 400 }
      );
    }

    const ok = await assignPlanToAccount(admin, accountId, plan.code, status, periodDays);
    if (!ok) {
      return NextResponse.json(
        { error: 'Não foi possível atualizar a assinatura da conta.' },
        { status: 500 }
      );
    }

    try {
      await admin.from('audit_log').insert({
        account_id: accountId,
        actor_id: ctx.userId,
        actor_role: 'mega_admin',
        action: 'platform.subscription_updated',
        target_type: 'account',
        target_id: accountId,
        details: {
          account_name: account.name,
          plan_code: planCode,
          status,
          period_days: periodDays,
        },
      });
    } catch (auditErr) {
      console.warn('[platform/tenants] PATCH audit log warning:', auditErr);
    }

    return NextResponse.json({
      success: true,
      subscription: {
        accountId,
        planCode,
        status,
        periodDays,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
