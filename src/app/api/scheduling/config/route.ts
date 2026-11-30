import { NextResponse } from 'next/server';
import {
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import {
  DEFAULT_BOOKING_RULES,
  DEFAULT_SETTINGS,
  DEFAULT_TERMINOLOGY,
} from '@/lib/scheduling/types';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const [settingsRes, servicesRes, staffRes, resourcesRes, availabilityRes, bookingPageRes] =
      await Promise.all([
        ctx.supabase
          .from('scheduling_settings')
          .select('*')
          .eq('account_id', ctx.accountId)
          .maybeSingle(),
        ctx.supabase
          .from('scheduling_services')
          .select('*')
          .eq('account_id', ctx.accountId)
          .order('category', { ascending: true, nullsFirst: false })
          .order('name'),
        ctx.supabase
          .from('scheduling_staff')
          .select('*, scheduling_staff_services(service_id)')
          .eq('account_id', ctx.accountId)
          .order('name'),
        ctx.supabase
          .from('scheduling_resources')
          .select('*')
          .eq('account_id', ctx.accountId)
          .order('name'),
        ctx.supabase
          .from('scheduling_availability')
          .select('*')
          .eq('account_id', ctx.accountId)
          .order('weekday')
          .order('start_time'),
        ctx.supabase
          .from('scheduling_booking_pages')
          .select('*')
          .eq('account_id', ctx.accountId)
          .maybeSingle(),
      ]);

    const coreError =
      servicesRes.error || staffRes.error || availabilityRes.error;
    if (coreError) {
      return NextResponse.json({ error: coreError.message }, { status: 400 });
    }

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

    const staff = (staffRes.data ?? []).map((member) => {
      const links = Array.isArray(member.scheduling_staff_services)
        ? member.scheduling_staff_services
        : [];
      return {
        ...member,
        service_ids: links
          .map((l: { service_id?: string }) => l.service_id)
          .filter(Boolean),
      };
    });

    return NextResponse.json({
      settings,
      services: servicesRes.data ?? [],
      staff,
      resources: resourcesRes.error ? [] : (resourcesRes.data ?? []),
      availability: availabilityRes.data ?? [],
      bookingPage: bookingPageRes.error ? null : bookingPageRes.data,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const body = await request.json().catch(() => ({}));
    const {
      settings,
      services = [],
      staff = [],
      resources = [],
      availability = [],
    } = body;

    if (
      !Array.isArray(services) ||
      !Array.isArray(staff) ||
      !Array.isArray(availability) ||
      !Array.isArray(resources)
    ) {
      return NextResponse.json(
        { error: 'A configuração da agenda precisa conter listas válidas.' },
        { status: 400 }
      );
    }

    // 1. Upsert scheduling_settings (if table exists / migrated)
    if (settings && typeof settings === 'object') {
      const settingsPayload = {
        account_id: ctx.accountId,
        niche_key: String(settings.niche_key || 'general'),
        niche_label: String(settings.niche_label || 'Negócio Local'),
        terminology: {
          ...DEFAULT_TERMINOLOGY,
          ...(settings.terminology || {}),
        },
        custom_fields: Array.isArray(settings.custom_fields)
          ? settings.custom_fields
          : [],
        booking_rules: {
          ...DEFAULT_BOOKING_RULES,
          ...(settings.booking_rules || {}),
        },
      };
      const settingsUpsert = await ctx.supabase
        .from('scheduling_settings')
        .upsert(settingsPayload, { onConflict: 'account_id' });
      if (
        settingsUpsert.error &&
        !settingsUpsert.error.message.includes('does not exist')
      ) {
        return NextResponse.json(
          { error: settingsUpsert.error.message },
          { status: 400 }
        );
      }
    }

    // 2. Sync services (upsert by account_id + name, deactivate removed ones to preserve FK history)
    const cleanServices = services
      .filter((s: Record<string, unknown>) => String(s.name ?? '').trim())
      .map((s: Record<string, unknown>) => ({
        account_id: ctx.accountId,
        name: String(s.name).trim(),
        description: s.description ? String(s.description).trim() : null,
        category: s.category ? String(s.category).trim() : null,
        duration_minutes: Math.max(
          5,
          Math.min(1440, Number(s.duration_minutes ?? 60))
        ),
        price:
          s.price === '' || s.price == null || Number.isNaN(Number(s.price))
            ? null
            : Math.max(0, Number(s.price)),
        buffer_minutes: Math.max(
          0,
          Math.min(240, Number(s.buffer_minutes ?? 0))
        ),
        color: String(s.color || '#3b82f6'),
        requires_resource: Boolean(s.requires_resource),
        preparation_notes: s.preparation_notes
          ? String(s.preparation_notes).trim()
          : null,
        is_active: s.is_active !== false,
      }));

    // Deduplicate by name
    const uniqueServicesMap = new Map<string, (typeof cleanServices)[number]>();
    for (const svc of cleanServices) {
      uniqueServicesMap.set(svc.name.toLowerCase(), svc);
    }
    const dedupedServices = Array.from(uniqueServicesMap.values());

    let savedServices: Array<{ id: string; name: string }> = [];
    if (dedupedServices.length > 0) {
      const upserted = await ctx.supabase
        .from('scheduling_services')
        .upsert(dedupedServices, { onConflict: 'account_id,name' })
        .select('id,name');
      if (upserted.error) {
        return NextResponse.json(
          { error: upserted.error.message },
          { status: 400 }
        );
      }
      savedServices = upserted.data ?? [];

      const activeIds = savedServices.map((s) => s.id);
      await ctx.supabase
        .from('scheduling_services')
        .update({ is_active: false })
        .eq('account_id', ctx.accountId)
        .not('id', 'in', `(${activeIds.join(',')})`);
    }

    const serviceIdByName = new Map(
      savedServices.map((s) => [s.name.toLowerCase(), s.id])
    );

    // 3. Sync staff (preserve existing IDs when matching id or name, deactivate removed)
    const { data: existingStaffList } = await ctx.supabase
      .from('scheduling_staff')
      .select('id,name')
      .eq('account_id', ctx.accountId);

    type ExistingStaff = { id: string; name: string };
    const existingStaffRows = (existingStaffList ?? []) as ExistingStaff[];
    const existingStaffById = new Map<string, ExistingStaff>(
      existingStaffRows.map((st) => [st.id, st] as const)
    );
    const existingStaffByName = new Map<string, ExistingStaff>(
      existingStaffRows.map((st) => [st.name.toLowerCase(), st] as const)
    );

    const savedStaff: Array<{
      id: string;
      name: string;
      requestedServiceIds?: string[];
      requestedServiceNames?: string[];
    }> = [];

    for (const raw of staff as Array<Record<string, unknown>>) {
      const name = String(raw.name ?? '').trim();
      if (!name) continue;
      const matchedById = raw.id
        ? existingStaffById.get(String(raw.id))
        : undefined;
      const matched: ExistingStaff | undefined =
        matchedById || existingStaffByName.get(name.toLowerCase());

      const payload = {
        account_id: ctx.accountId,
        name,
        role: raw.role ? String(raw.role).trim() : null,
        specialty: raw.specialty ? String(raw.specialty).trim() : null,
        color: String(raw.color || '#10b981'),
        email: raw.email ? String(raw.email).trim() : null,
        phone: raw.phone ? String(raw.phone).trim() : null,
        bio: raw.bio ? String(raw.bio).trim() : null,
        is_active: raw.is_active !== false,
      };

      if (matched) {
        const { data, error } = await ctx.supabase
          .from('scheduling_staff')
          .update(payload)
          .eq('id', matched.id)
          .eq('account_id', ctx.accountId)
          .select('id,name')
          .single();
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 400 });
        }
        savedStaff.push({
          ...data,
          requestedServiceIds: Array.isArray(raw.service_ids)
            ? (raw.service_ids as string[])
            : undefined,
          requestedServiceNames: Array.isArray(raw.service_names)
            ? (raw.service_names as string[])
            : undefined,
        });
      } else {
        const { data, error } = await ctx.supabase
          .from('scheduling_staff')
          .insert(payload)
          .select('id,name')
          .single();
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 400 });
        }
        savedStaff.push({
          ...data,
          requestedServiceIds: Array.isArray(raw.service_ids)
            ? (raw.service_ids as string[])
            : undefined,
          requestedServiceNames: Array.isArray(raw.service_names)
            ? (raw.service_names as string[])
            : undefined,
        });
      }
    }

    // Deactivate staff removed from the list
    const keptStaffIds = savedStaff.map((s) => s.id);
    if (keptStaffIds.length > 0) {
      await ctx.supabase
        .from('scheduling_staff')
        .update({ is_active: false })
        .eq('account_id', ctx.accountId)
        .not('id', 'in', `(${keptStaffIds.join(',')})`);
    }

    // 4. Rebuild staff <-> service links
    if (existingStaffList?.length) {
      await ctx.supabase
        .from('scheduling_staff_services')
        .delete()
        .in(
          'staff_id',
          existingStaffList.map((row) => row.id)
        );
    }

    if (savedStaff.length > 0 && savedServices.length > 0) {
      const validServiceIdSet = new Set(savedServices.map((s) => s.id));
      const links: Array<{ staff_id: string; service_id: string }> = [];

      for (const member of savedStaff) {
        let resolvedIds: string[] = [];
        if (member.requestedServiceIds?.length) {
          resolvedIds = member.requestedServiceIds.filter((id) =>
            validServiceIdSet.has(id)
          );
        } else if (member.requestedServiceNames?.length) {
          resolvedIds = member.requestedServiceNames
            .map((n) => serviceIdByName.get(String(n).toLowerCase()))
            .filter((id): id is string => Boolean(id));
        }
        // Default: link to all active services if none specifically restricted
        if (resolvedIds.length === 0) {
          resolvedIds = savedServices.map((s) => s.id);
        }
        for (const sid of new Set(resolvedIds)) {
          links.push({ staff_id: member.id, service_id: sid });
        }
      }

      if (links.length > 0) {
        const linkRes = await ctx.supabase
          .from('scheduling_staff_services')
          .insert(links);
        if (linkRes.error) {
          return NextResponse.json(
            { error: linkRes.error.message },
            { status: 400 }
          );
        }
      }
    }

    // 5. Sync physical resources (rooms, boxes/elevadores, chairs, cabins)
    const cleanResources = resources
      .filter((r: Record<string, unknown>) => String(r.name ?? '').trim())
      .map((r: Record<string, unknown>) => ({
        account_id: ctx.accountId,
        name: String(r.name).trim(),
        resource_type: String(r.resource_type || 'room'),
        capacity: Math.max(1, Number(r.capacity ?? 1)),
        color: String(r.color || '#6366f1'),
        notes: r.notes ? String(r.notes).trim() : null,
        is_active: r.is_active !== false,
      }));

    const uniqueResourcesMap = new Map<
      string,
      (typeof cleanResources)[number]
    >();
    for (const res of cleanResources) {
      uniqueResourcesMap.set(res.name.toLowerCase(), res);
    }
    const dedupedResources = Array.from(uniqueResourcesMap.values());

    let savedResources: Array<{ id: string; name: string }> = [];
    if (dedupedResources.length > 0) {
      const upsertedRes = await ctx.supabase
        .from('scheduling_resources')
        .upsert(dedupedResources, { onConflict: 'account_id,name' })
        .select('id,name');
      if (
        upsertedRes.error &&
        !upsertedRes.error.message.includes('does not exist')
      ) {
        return NextResponse.json(
          { error: upsertedRes.error.message },
          { status: 400 }
        );
      }
      savedResources = upsertedRes.data ?? [];
      if (savedResources.length > 0) {
        await ctx.supabase
          .from('scheduling_resources')
          .update({ is_active: false })
          .eq('account_id', ctx.accountId)
          .not('id', 'in', `(${savedResources.map((r) => r.id).join(',')})`);
      }
    }

    // 6. Rebuild availability shifts
    await ctx.supabase
      .from('scheduling_availability')
      .delete()
      .eq('account_id', ctx.accountId);

    const availabilityRows = availability
      .filter((a: Record<string, unknown>) => a.start_time && a.end_time)
      .map((a: Record<string, unknown>) => ({
        account_id: ctx.accountId,
        weekday: Number(a.weekday),
        start_time: String(a.start_time),
        end_time: String(a.end_time),
        staff_id: a.staff_id || null,
        timezone: String(a.timezone || 'America/Sao_Paulo'),
        is_active: a.is_active !== false,
      }));

    if (availabilityRows.length > 0) {
      const avRes = await ctx.supabase
        .from('scheduling_availability')
        .insert(availabilityRows);
      if (avRes.error) {
        return NextResponse.json(
          { error: avRes.error.message },
          { status: 400 }
        );
      }
    }

    return NextResponse.json(
      {
        success: true,
        services: savedServices,
        staff: savedStaff.map(({ id, name }) => ({ id, name })),
        resources: savedResources,
      },
      { status: 201 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
