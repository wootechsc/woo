import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { computeAvailableSlots } from '@/lib/scheduling/slots';
import {
  loadGoogleBusyForDate,
  mergeBusyIntervals,
} from '@/lib/scheduling/google-availability';
import {
  DEFAULT_BOOKING_RULES,
  DEFAULT_SETTINGS,
  DEFAULT_TERMINOLOGY,
} from '@/lib/scheduling/types';

type Params = { params: Promise<{ token: string }> };

async function resolve(token: string) {
  const db = supabaseAdmin();
  const { data: page } = await db
    .from('scheduling_booking_pages')
    .select('*')
    .eq('token', token)
    .eq('is_active', true)
    .maybeSingle();
  return page;
}

export async function GET(request: Request, { params }: Params) {
  const page = await resolve((await params).token);
  if (!page) {
    return NextResponse.json(
      { error: 'Agenda não encontrada ou desativada.' },
      { status: 404 }
    );
  }

  const url = new URL(request.url);
  const date = url.searchParams.get('date');
  const serviceId = url.searchParams.get('serviceId');
  const staffId = url.searchParams.get('staffId');
  const db = supabaseAdmin();

  const [settingsRes, servicesRes, staffRes, resourcesRes, availabilityRes, meetingsRes] =
    await Promise.all([
      db
        .from('scheduling_settings')
        .select('*')
        .eq('account_id', page.account_id)
        .maybeSingle(),
      db
        .from('scheduling_services')
        .select(
          'id,name,description,category,duration_minutes,price,buffer_minutes,color,requires_resource,preparation_notes'
        )
        .eq('account_id', page.account_id)
        .eq('is_active', true)
        .order('category', { ascending: true, nullsFirst: false })
        .order('name'),
      db
        .from('scheduling_staff')
        .select('id,name,role,specialty,color,scheduling_staff_services(service_id)')
        .eq('account_id', page.account_id)
        .eq('is_active', true)
        .order('name'),
      db
        .from('scheduling_resources')
        .select('id,name,resource_type,color')
        .eq('account_id', page.account_id)
        .eq('is_active', true)
        .order('name'),
      db
        .from('scheduling_availability')
        .select('weekday,start_time,end_time,staff_id,timezone,is_active')
        .eq('account_id', page.account_id)
        .eq('is_active', true),
      date && /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? db
            .from('meetings')
            .select('scheduled_start,scheduled_end,staff_id,resource_id')
            .eq('account_id', page.account_id)
            .in('status', ['scheduled', 'confirmed', 'in_progress'])
            .gte('scheduled_start', `${date}T00:00:00-03:00`)
            .lte('scheduled_start', `${date}T23:59:59-03:00`)
        : Promise.resolve({ data: [], error: null }),
    ]);

  const rawSettings = settingsRes.error ? null : settingsRes.data;
  const settings = rawSettings
    ? {
        niche_key: rawSettings.niche_key || DEFAULT_SETTINGS.niche_key,
        niche_label: rawSettings.niche_label || DEFAULT_SETTINGS.niche_label,
        terminology: {
          ...DEFAULT_TERMINOLOGY,
          ...(rawSettings.terminology ?? {}),
        },
        custom_fields: Array.isArray(rawSettings.custom_fields)
          ? rawSettings.custom_fields
          : [],
        booking_rules: {
          ...DEFAULT_BOOKING_RULES,
          ...(rawSettings.booking_rules ?? {}),
        },
      }
    : DEFAULT_SETTINGS;

  const staff = (staffRes.data ?? []).map((st) => ({
    id: st.id,
    name: st.name,
    role: st.role,
    specialty: st.specialty,
    color: st.color,
    service_ids: Array.isArray(st.scheduling_staff_services)
      ? st.scheduling_staff_services
          .map((l: { service_id?: string }) => l.service_id)
          .filter(Boolean)
      : [],
  }));

  const services = servicesRes.data ?? [];
  const resources = resourcesRes.error ? [] : (resourcesRes.data ?? []);
  const availability = availabilityRes.data ?? [];

  let availableSlots: ReturnType<typeof computeAvailableSlots> = [];
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && serviceId) {
    const selectedService = services.find((s) => s.id === serviceId);
    if (selectedService) {
      const eligibleStaff = staff
        .filter(
          (st) =>
            st.service_ids.length === 0 || st.service_ids.includes(serviceId)
        )
        .map((st) => st.id);

      const google = await loadGoogleBusyForDate(
        db,
        page.account_id,
        eligibleStaff,
        date,
      );
      if (
        (settings.booking_rules as { require_google_calendar?: boolean })
          .require_google_calendar === true &&
        google.hasError
      ) {
        return NextResponse.json(
          {
            error:
              'A disponibilidade está temporariamente indisponível. Tente novamente em instantes.',
            code: 'GOOGLE_AVAILABILITY_UNAVAILABLE',
          },
          { status: 503 },
        );
      }

      availableSlots = computeAvailableSlots({
        date,
        durationMinutes: Number(selectedService.duration_minutes || 60),
        bufferMinutes: Number(selectedService.buffer_minutes || 0),
        slotIntervalMinutes: Number(
          settings.booking_rules.slot_interval_minutes || 30
        ),
        minAdvanceHours: Number(settings.booking_rules.min_advance_hours || 1),
        availability,
        busyMeetings: mergeBusyIntervals(
          meetingsRes.data ?? [],
          google.intervals,
        ),
        candidateStaffIds: eligibleStaff,
        requestedStaffId: staffId || null,
        candidateResourceIds: resources.map((r) => r.id),
        requiresResource: Boolean(selectedService.requires_resource),
      });
    }
  }

  return NextResponse.json({
    title: page.title,
    subtitle: page.subtitle ?? null,
    welcome_message: page.welcome_message ?? null,
    primary_color: page.primary_color || '#2563eb',
    show_prices: page.show_prices !== false,
    show_staff_picker: page.show_staff_picker !== false,
    settings,
    services,
    staff,
    resources,
    availability,
    availableSlots,
  });
}

export async function POST(request: Request, { params }: Params) {
  const page = await resolve((await params).token);
  if (!page) {
    return NextResponse.json(
      { error: 'Agenda não encontrada.' },
      { status: 404 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const email = body.email ? String(body.email).trim() : null;
  const serviceId = String(body.serviceId || '');
  const requestedStaffId = body.staffId ? String(body.staffId) : null;
  const requestedResourceId = body.resourceId ? String(body.resourceId) : null;
  const startRaw = String(body.scheduledStart || '');
  const notes = body.notes ? String(body.notes).trim() : null;
  const customData =
    body.customData && typeof body.customData === 'object'
      ? body.customData
      : {};

  if (!name || !phone || !serviceId || !startRaw) {
    return NextResponse.json(
      { error: 'Nome, WhatsApp, serviço e horário são obrigatórios.' },
      { status: 400 }
    );
  }

  const start = new Date(startRaw);
  if (Number.isNaN(start.getTime())) {
    return NextResponse.json(
      { error: 'Horário selecionado é inválido.' },
      { status: 400 }
    );
  }

  const db = supabaseAdmin();
  const { data: service } = await db
    .from('scheduling_services')
    .select('id,name,duration_minutes,buffer_minutes,price,requires_resource')
    .eq('id', serviceId)
    .eq('account_id', page.account_id)
    .eq('is_active', true)
    .single();

  if (!service) {
    return NextResponse.json(
      { error: 'Serviço indisponível.' },
      { status: 400 }
    );
  }

  const end = new Date(
    start.getTime() + Number(service.duration_minutes) * 60000
  );

  // Check overlapping active appointments
  const { data: overlapping } = await db
    .from('meetings')
    .select('id, staff_id, resource_id')
    .eq('account_id', page.account_id)
    .in('status', ['scheduled', 'confirmed', 'in_progress'])
    .lt('scheduled_start', end.toISOString())
    .gt('scheduled_end', start.toISOString());

  let finalStaffId = requestedStaffId;
  if (!finalStaffId) {
    // Auto-assign first free eligible staff
    const { data: staffRows } = await db
      .from('scheduling_staff')
      .select('id, scheduling_staff_services(service_id)')
      .eq('account_id', page.account_id)
      .eq('is_active', true);

    const eligible = (staffRows ?? []).filter((st) => {
      const links = Array.isArray(st.scheduling_staff_services)
        ? st.scheduling_staff_services
        : [];
      return (
        links.length === 0 ||
        links.some((l: { service_id?: string }) => l.service_id === service.id)
      );
    });

    const busyStaff = new Set(
      (overlapping ?? []).map((m) => m.staff_id).filter(Boolean)
    );
    const freeStaff = eligible.find((st) => !busyStaff.has(st.id));
    if (eligible.length > 0 && !freeStaff) {
      return NextResponse.json(
        {
          error: 'Este horário acabou de ser ocupado. Por favor, escolha outro.',
          conflict: true,
        },
        { status: 409 }
      );
    }
    finalStaffId = freeStaff?.id ?? null;
  } else if ((overlapping ?? []).some((m) => m.staff_id === finalStaffId)) {
    return NextResponse.json(
      {
        error: 'Este profissional já está ocupado neste horário. Escolha outro horário.',
        conflict: true,
      },
      { status: 409 }
    );
  }

  // Auto-assign physical resource if required
  let finalResourceId = requestedResourceId;
  if (service.requires_resource && !finalResourceId) {
    const { data: resRows } = await db
      .from('scheduling_resources')
      .select('id')
      .eq('account_id', page.account_id)
      .eq('is_active', true);

    if (resRows && resRows.length > 0) {
      const busyResources = new Set(
        (overlapping ?? []).map((m) => m.resource_id).filter(Boolean)
      );
      const freeRes = resRows.find((r) => !busyResources.has(r.id));
      if (!freeRes) {
        return NextResponse.json(
          {
            error: 'Não há sala/box disponível neste horário. Por favor, selecione outro.',
            conflict: true,
          },
          { status: 409 }
        );
      }
      finalResourceId = freeRes.id;
    }
  }

  // Link or create CRM contact
  const { data: owner } = await db
    .from('profiles')
    .select('user_id')
    .eq('account_id', page.account_id)
    .limit(1)
    .maybeSingle();

  let contactId: string | null = null;
  if (owner?.user_id) {
    const existing = await db
      .from('contacts')
      .select('id')
      .eq('account_id', page.account_id)
      .eq('phone', phone)
      .limit(1)
      .maybeSingle();
    if (existing.data) {
      contactId = existing.data.id;
    } else {
      const created = await db
        .from('contacts')
        .insert({
          account_id: page.account_id,
          user_id: owner.user_id,
          phone,
          name,
          email,
        })
        .select('id')
        .single();
      contactId = created.data?.id ?? null;
    }
  }

  const { data: settingsRow } = await db
    .from('scheduling_settings')
    .select('booking_rules')
    .eq('account_id', page.account_id)
    .maybeSingle();

  const autoConfirm =
    (settingsRow?.booking_rules as { auto_confirm?: boolean } | null)
      ?.auto_confirm !== false;

  // Atomic: the RPC serializes bookings per account, re-checks the
  // conflict and inserts in one transaction, so two simultaneous
  // confirmations cannot both reserve the same slot.
  const { data: meetingId, error } = await db.rpc(
    'book_scheduling_meeting',
    {
      p_account_id: page.account_id,
      p_assigned_user_id: owner?.user_id ?? null,
      p_contact_id: contactId,
      p_service_id: service.id,
      p_staff_id: finalStaffId,
      p_resource_id: finalResourceId,
      p_title: `${service.name} — ${name}`,
      p_start: start.toISOString(),
      p_end: end.toISOString(),
      p_status: autoConfirm ? 'confirmed' : 'scheduled',
      p_source: 'public_booking',
      p_price: service.price,
      p_client_name: name,
      p_client_phone: phone,
      p_notes: notes,
      p_custom_data: customData,
      p_meeting_url: null,
    },
  );

  if (error) {
    const taken = /slot_taken/i.test(error.message ?? '');
    return NextResponse.json(
      {
        error: taken
          ? 'Este horário acabou de ser ocupado. Por favor, escolha outro.'
          : error.message,
        conflict: taken,
      },
      { status: taken ? 409 : 400 },
    );
  }

  const { data: meeting } = await db
    .from('meetings')
    .select('id, title, scheduled_start, scheduled_end, status')
    .eq('id', meetingId)
    .eq('account_id', page.account_id)
    .maybeSingle();

  let googleSync: { synced: boolean; error?: string } | null = null;
  try {
    const { syncMeetingToGoogle } = await import(
      '@/lib/scheduling/google-sync'
    );
    googleSync = await syncMeetingToGoogle(db, {
      accountId: page.account_id,
      meetingId: String(meetingId),
      createMeet: Boolean(body.createMeet),
    });
  } catch (syncErr) {
    console.warn('[scheduling] google sync skipped:', syncErr);
  }

  return NextResponse.json(
    { success: true, meetingId, meeting, google_sync: googleSync },
    { status: 201 },
  );
}
