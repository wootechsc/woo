import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';

const ACTIVE_STATUSES = ['scheduled', 'confirmed', 'in_progress'];

export async function GET(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const url = new URL(request.url);
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const staffId = url.searchParams.get('staffId');
    const resourceId = url.searchParams.get('resourceId');
    const serviceId = url.searchParams.get('serviceId');
    const status = url.searchParams.get('status');

    let query = ctx.supabase
      .from('meetings')
      .select(
        '*, contacts(id, name, phone, email), scheduling_services(id, name, color, duration_minutes, price), scheduling_staff(id, name, color, role), scheduling_resources(id, name, color, resource_type)'
      )
      .eq('account_id', ctx.accountId)
      .order('scheduled_start', { ascending: true })
      .limit(500);

    if (from) query = query.gte('scheduled_start', from);
    if (to) query = query.lte('scheduled_start', to);
    if (staffId && staffId !== 'all') query = query.eq('staff_id', staffId);
    if (resourceId && resourceId !== 'all')
      query = query.eq('resource_id', resourceId);
    if (serviceId && serviceId !== 'all')
      query = query.eq('service_id', serviceId);
    if (status && status !== 'all') query = query.eq('status', status);

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const appointments = data ?? [];
    const kpis = {
      total: appointments.length,
      confirmed: appointments.filter(
        (a) => a.status === 'confirmed' || a.status === 'scheduled'
      ).length,
      completed: appointments.filter((a) => a.status === 'completed').length,
      cancelledOrNoShow: appointments.filter(
        (a) => a.status === 'cancelled' || a.status === 'no_show'
      ).length,
      estimatedRevenue: appointments
        .filter((a) => a.status !== 'cancelled' && a.status !== 'no_show')
        .reduce(
          (sum, a) =>
            sum +
            Number(
              a.price ??
                (a.scheduling_services as { price?: number | null } | null)
                  ?.price ??
                0
            ),
          0
        ),
    };

    return NextResponse.json({ appointments, kpis });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const body = await request.json().catch(() => ({}));

    const title = String(body.title || '').trim();
    const scheduledStart = String(body.scheduledStart || '');
    const scheduledEnd = String(body.scheduledEnd || '');
    const serviceId = body.serviceId ? String(body.serviceId) : null;
    const staffId = body.staffId ? String(body.staffId) : null;
    const resourceId = body.resourceId ? String(body.resourceId) : null;
    const contactId = body.contactId ? String(body.contactId) : null;
    const clientName = body.clientName ? String(body.clientName).trim() : null;
    const clientPhone = body.clientPhone
      ? String(body.clientPhone).trim()
      : null;
    const notes = body.notes ? String(body.notes).trim() : null;
    const meetingUrl = body.meetingUrl ? String(body.meetingUrl).trim() : null;
    const status = String(body.status || 'scheduled');
    const source = String(body.source || 'manual');
    const price =
      body.price === '' || body.price == null ? null : Number(body.price);
    const customData =
      body.customData && typeof body.customData === 'object'
        ? body.customData
        : {};
    const ignoreConflict = Boolean(body.ignoreConflict);

    if (!title || !scheduledStart || !scheduledEnd) {
      return NextResponse.json(
        { error: 'Título, data de início e término são obrigatórios.' },
        { status: 400 }
      );
    }

    const start = new Date(scheduledStart);
    const end = new Date(scheduledEnd);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end <= start
    ) {
      return NextResponse.json(
        { error: 'Intervalo de horário inválido.' },
        { status: 400 }
      );
    }

    // Per-staff and per-resource conflict check (supports parallel doctors / mechanic boxes!)
    if (!ignoreConflict) {
      const { data: overlapping } = await ctx.supabase
        .from('meetings')
        .select('id, title, staff_id, resource_id, scheduled_start, scheduled_end')
        .eq('account_id', ctx.accountId)
        .in('status', ACTIVE_STATUSES)
        .lt('scheduled_start', end.toISOString())
        .gt('scheduled_end', start.toISOString());

      if (overlapping && overlapping.length > 0) {
        const staffConflict = staffId
          ? overlapping.find((m) => m.staff_id === staffId)
          : null;
        if (staffConflict) {
          return NextResponse.json(
            {
              error: `Conflito de horário: este profissional já possui "${staffConflict.title}" neste período.`,
              conflict: true,
            },
            { status: 409 }
          );
        }

        const resourceConflict = resourceId
          ? overlapping.find((m) => m.resource_id === resourceId)
          : null;
        if (resourceConflict) {
          return NextResponse.json(
            {
              error: `Conflito de recurso: esta sala/box já está ocupada por "${resourceConflict.title}" neste período.`,
              conflict: true,
            },
            { status: 409 }
          );
        }

        if (!staffId && !resourceId) {
          return NextResponse.json(
            {
              error: `Já existe um agendamento ("${overlapping[0].title}") neste horário. Selecione um profissional ou sala diferente.`,
              conflict: true,
            },
            { status: 409 }
          );
        }
      }
    }

    const { data: createdId, error } = await ctx.supabase.rpc(
      'book_scheduling_meeting',
      {
        p_account_id: ctx.accountId,
        p_assigned_user_id: ctx.userId,
        p_contact_id: contactId,
        p_service_id: serviceId,
        p_staff_id: staffId,
        p_resource_id: resourceId,
        p_title: title,
        p_start: start.toISOString(),
        p_end: end.toISOString(),
        p_status: status,
        p_source: source,
        p_price: price,
        p_client_name: clientName,
        p_client_phone: clientPhone,
        p_notes: notes,
        p_custom_data: customData,
        p_meeting_url: meetingUrl,
      }
    );

    if (error) {
      const taken = /slot_taken/i.test(error.message ?? '');
      return NextResponse.json(
        {
          error: taken
            ? 'Este horário acabou de ser ocupado por outro usuário. Escolha outro.'
            : error.message,
          conflict: taken,
        },
        { status: taken ? 409 : 400 }
      );
    }

    const { data: created } = await ctx.supabase
      .from('meetings')
      .select(
        '*, contacts(id, name, phone, email), scheduling_services(id, name, color, duration_minutes, price), scheduling_staff(id, name, color, role), scheduling_resources(id, name, color, resource_type)'
      )
      .eq('id', createdId)
      .eq('account_id', ctx.accountId)
      .single();

    // Best-effort external sync; a Google outage never fails the booking.
    let googleSync: { synced: boolean; error?: string } | null = null;
    try {
      const { syncMeetingToGoogle } = await import(
        '@/lib/scheduling/google-sync'
      );
      googleSync = await syncMeetingToGoogle(ctx.supabase, {
        accountId: ctx.accountId,
        meetingId: createdId,
        createMeet: Boolean(body.createMeet),
      });
    } catch (syncErr) {
      console.warn('[scheduling] google sync skipped:', syncErr);
    }

    return NextResponse.json(
      { success: true, appointment: created, google_sync: googleSync },
      { status: 201 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || '');
    if (!id) {
      return NextResponse.json(
        { error: 'ID do agendamento é obrigatório.' },
        { status: 400 }
      );
    }

    const patch: Record<string, unknown> = {};
    if (body.title !== undefined) patch.title = String(body.title).trim();
    if (body.status !== undefined) patch.status = String(body.status);
    if (body.notes !== undefined) patch.notes = body.notes ? String(body.notes) : null;
    if (body.staffId !== undefined) patch.staff_id = body.staffId || null;
    if (body.resourceId !== undefined) patch.resource_id = body.resourceId || null;
    if (body.serviceId !== undefined) patch.service_id = body.serviceId || null;
    if (body.scheduledStart !== undefined)
      patch.scheduled_start = new Date(body.scheduledStart).toISOString();
    if (body.scheduledEnd !== undefined)
      patch.scheduled_end = new Date(body.scheduledEnd).toISOString();
    if (body.price !== undefined)
      patch.price = body.price === '' || body.price == null ? null : Number(body.price);
    if (body.clientName !== undefined)
      patch.client_name = body.clientName ? String(body.clientName) : null;
    if (body.clientPhone !== undefined)
      patch.client_phone = body.clientPhone ? String(body.clientPhone) : null;
    if (body.customData !== undefined && typeof body.customData === 'object')
      patch.custom_data = body.customData;

    const { data, error } = await ctx.supabase
      .from('meetings')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select(
        '*, contacts(id, name, phone, email), scheduling_services(id, name, color, duration_minutes, price), scheduling_staff(id, name, color, role), scheduling_resources(id, name, color, resource_type)'
      )
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, appointment: data });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return NextResponse.json(
        { error: 'ID do agendamento é obrigatório.' },
        { status: 400 }
      );
    }

    const { error } = await ctx.supabase
      .from('meetings')
      .delete()
      .eq('id', id)
      .eq('account_id', ctx.accountId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
