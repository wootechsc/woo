import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { computeAvailableSlots } from '@/lib/scheduling/slots';

export async function GET(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const url = new URL(request.url);
    const date = url.searchParams.get('date') || '';
    const serviceId = url.searchParams.get('serviceId') || '';
    const staffId = url.searchParams.get('staffId') || null;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { error: 'Parâmetro date (YYYY-MM-DD) é obrigatório.' },
        { status: 400 }
      );
    }

    const [settingsRes, serviceRes, staffRes, resourcesRes, availabilityRes, meetingsRes] =
      await Promise.all([
        ctx.supabase
          .from('scheduling_settings')
          .select('booking_rules')
          .eq('account_id', ctx.accountId)
          .maybeSingle(),
        serviceId
          ? ctx.supabase
              .from('scheduling_services')
              .select('id, duration_minutes, buffer_minutes, requires_resource')
              .eq('account_id', ctx.accountId)
              .eq('id', serviceId)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        ctx.supabase
          .from('scheduling_staff')
          .select('id, scheduling_staff_services(service_id)')
          .eq('account_id', ctx.accountId)
          .eq('is_active', true),
        ctx.supabase
          .from('scheduling_resources')
          .select('id')
          .eq('account_id', ctx.accountId)
          .eq('is_active', true),
        ctx.supabase
          .from('scheduling_availability')
          .select('weekday, start_time, end_time, staff_id, is_active')
          .eq('account_id', ctx.accountId)
          .eq('is_active', true),
        ctx.supabase
          .from('meetings')
          .select('scheduled_start, scheduled_end, staff_id, resource_id')
          .eq('account_id', ctx.accountId)
          .in('status', ['scheduled', 'confirmed', 'in_progress'])
          .gte('scheduled_start', `${date}T00:00:00-03:00`)
          .lte('scheduled_start', `${date}T23:59:59-03:00`),
      ]);

    const rules = (settingsRes.data?.booking_rules ?? {}) as Record<string, unknown>;
    const durationMinutes = Number(
      serviceRes.data?.duration_minutes ?? url.searchParams.get('duration') ?? 60
    );
    const bufferMinutes = Number(serviceRes.data?.buffer_minutes ?? 0);
    const requiresResource = Boolean(serviceRes.data?.requires_resource);

    const eligibleStaffIds = (staffRes.data ?? [])
      .filter((st) => {
        if (!serviceId) return true;
        const links = Array.isArray(st.scheduling_staff_services)
          ? st.scheduling_staff_services
          : [];
        if (links.length === 0) return true;
        return links.some((l: { service_id?: string }) => l.service_id === serviceId);
      })
      .map((st) => st.id);

    const slots = computeAvailableSlots({
      date,
      durationMinutes,
      bufferMinutes,
      slotIntervalMinutes: Number(rules.slot_interval_minutes ?? 30),
      minAdvanceHours: Number(rules.min_advance_hours ?? 0),
      availability: availabilityRes.data ?? [],
      busyMeetings: meetingsRes.data ?? [],
      candidateStaffIds: eligibleStaffIds,
      requestedStaffId: staffId,
      candidateResourceIds: (resourcesRes.data ?? []).map((r) => r.id),
      requiresResource,
    });

    return NextResponse.json({ date, slots });
  } catch (error) {
    return toErrorResponse(error);
  }
}
