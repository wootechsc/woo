import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { chunk, fetchAllPages } from '@/lib/supabase/paged-query';

const DELETE_CHUNK_SIZE = 50;
const LOOKUP_CHUNK_SIZE = 100;

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = (await request.json().catch(() => null)) as {
      conversationIds?: string[];
      deleteAll?: boolean;
      channelId?: string;
    } | null;

    if (!body) {
      return NextResponse.json({ error: 'Payload inválido.' }, { status: 400 });
    }

    const deleteAll = body.deleteAll === true;
    const channelId =
      typeof body.channelId === 'string' && body.channelId.trim() && body.channelId !== 'all'
        ? body.channelId.trim()
        : null;
    const conversationIds = Array.isArray(body.conversationIds)
      ? Array.from(
          new Set(body.conversationIds.map((id) => String(id).trim()).filter(Boolean))
        )
      : [];

    if (!deleteAll && conversationIds.length === 0) {
      return NextResponse.json(
        { error: 'Selecione ao menos uma conversa para excluir.' },
        { status: 400 }
      );
    }

    const db = supabaseAdmin();

    // Check if the user is a platform mega_admin
    const { data: platMember } = await db
      .from('platform_members')
      .select('role')
      .eq('user_id', ctx.userId)
      .maybeSingle();

    const isMegaAdmin = platMember?.role === 'mega_admin';

    let targetIds: string[] = [];

    if (conversationIds.length > 0) {
      for (const idChunk of chunk(conversationIds, LOOKUP_CHUNK_SIZE)) {
        if (isMegaAdmin) {
          const { data: found, error: listErr } = await db
            .from('conversations')
            .select('id')
            .in('id', idChunk);
          if (listErr) {
            return NextResponse.json({ error: listErr.message }, { status: 400 });
          }
          for (const r of found || []) targetIds.push(String(r.id));
        } else {
          const { data: owned, error: listErr } = await db
            .from('conversations')
            .select('id')
            .eq('account_id', ctx.accountId)
            .in('id', idChunk);
          if (listErr) {
            return NextResponse.json({ error: listErr.message }, { status: 400 });
          }
          for (const r of owned || []) targetIds.push(String(r.id));
        }
      }
    } else if (deleteAll) {
      // Accidental data loss prevention: deleting ALL conversations in an account requires admin/owner or mega_admin
      if (ctx.role !== 'admin' && ctx.role !== 'owner' && !isMegaAdmin) {
        return NextResponse.json(
          { error: 'Apenas administradores podem excluir todas as conversas da conta.' },
          { status: 403 }
        );
      }

      try {
        const convRows = await fetchAllPages<{ id: string }>(async (from, to) => {
          let query = db
            .from('conversations')
            .select('id')
            .eq('account_id', ctx.accountId)
            .order('id', { ascending: true })
            .range(from, to);
          if (channelId) {
            query = query.eq('channel_id', channelId);
          }
          return await query;
        });
        targetIds = convRows.map((r) => String(r.id));
      } catch (listErr) {
        return NextResponse.json(
          { error: listErr instanceof Error ? listErr.message : 'Erro ao listar conversas.' },
          { status: 400 }
        );
      }
    }

    if (targetIds.length === 0) {
      return NextResponse.json(
        { error: 'Nenhuma conversa elegível para exclusão foi encontrada ou você não tem permissão para excluí-las.' },
        { status: 404 }
      );
    }

    let deletedCount = 0;

    for (let i = 0; i < targetIds.length; i += DELETE_CHUNK_SIZE) {
      const chunk = targetIds.slice(i, i + DELETE_CHUNK_SIZE);

      // Unlink references that don't CASCADE to avoid FK constraint violations
      await db.from('deals').update({ conversation_id: null }).in('conversation_id', chunk);
      await db.from('tasks').update({ conversation_id: null }).in('conversation_id', chunk);
      await db.from('flow_runs').update({ conversation_id: null, last_prompt_message_id: null }).in('conversation_id', chunk);
      await db.from('ai_usage_log').update({ conversation_id: null }).in('conversation_id', chunk);

      // Delete dependent rows
      await db.from('notifications').delete().in('conversation_id', chunk);
      await db.from('sdr_qualifications').delete().in('conversation_id', chunk);
      await db.from('message_reactions').delete().in('conversation_id', chunk);
      await db.from('messages').delete().in('conversation_id', chunk);

      // Delete conversations
      const deleteQuery = db.from('conversations').delete({ count: 'exact' }).in('id', chunk);
      if (!isMegaAdmin) {
        deleteQuery.eq('account_id', ctx.accountId);
      }
      const { count, error: delErr } = await deleteQuery;

      if (delErr) {
        console.error('[bulk-delete] conversation delete error:', delErr);
        return NextResponse.json({ error: delErr.message }, { status: 400 });
      }
      deletedCount += count ?? 0;
    }

    return NextResponse.json({ success: true, deletedCount });
  } catch (err) {
    return toErrorResponse(err);
  }
}
