import type { SchedulingAvailabilitySlot } from './types';

export interface BusyInterval {
  scheduled_start: string;
  scheduled_end: string;
  staff_id?: string | null;
  resource_id?: string | null;
}

export interface ComputedTimeSlot {
  label: string; // "09:00"
  startIso: string;
  endIso: string;
  availableStaffIds: string[];
  availableResourceIds: string[];
}

export interface ComputeSlotsInput {
  /** YYYY-MM-DD in local business timezone */
  date: string;
  /** Timezone offset string like "-03:00" (default America/Sao_Paulo = -03:00) */
  tzOffset?: string;
  durationMinutes: number;
  bufferMinutes?: number;
  slotIntervalMinutes?: number;
  minAdvanceHours?: number;
  now?: Date;
  availability: SchedulingAvailabilitySlot[];
  busyMeetings: BusyInterval[];
  /** Candidate staff IDs eligible for the service */
  candidateStaffIds: string[];
  /** Optional specific staff requested */
  requestedStaffId?: string | null;
  /** Optional candidate resource IDs if service requires resource */
  candidateResourceIds?: string[];
  requiresResource?: boolean;
}

function parseTimeToMinutes(timeStr: string): number {
  const [h = '0', m = '0'] = String(timeStr).split(':');
  return Number(h) * 60 + Number(m);
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function intervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number
): boolean {
  return startA < endB && endA > startB;
}

/**
 * Computes real bookable time slots for a date respecting:
 * - Multiple shifts per weekday (e.g. morning + afternoon with lunch break)
 * - Staff-specific availability overrides (falling back to global rules)
 * - Service duration + buffer minutes
 * - Per-staff and per-resource conflict checks (allowing parallel bookings for different doctors/boxes)
 * - Minimum advance booking window
 */
export function computeAvailableSlots(
  input: ComputeSlotsInput
): ComputedTimeSlot[] {
  const {
    date,
    tzOffset = '-03:00',
    durationMinutes,
    bufferMinutes = 0,
    slotIntervalMinutes = 30,
    minAdvanceHours = 0,
    now = new Date(),
    availability,
    busyMeetings,
    candidateStaffIds,
    requestedStaffId,
    candidateResourceIds = [],
    requiresResource = false,
  } = input;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const noonProbe = new Date(`${date}T12:00:00${tzOffset}`);
  if (Number.isNaN(noonProbe.getTime())) return [];
  const weekday = noonProbe.getUTCDay(); // safe around noon for -03:00

  const activeRules = availability.filter(
    (a) => a.is_active !== false && Number(a.weekday) === weekday
  );
  if (!activeRules.length) return [];

  const staffPool = requestedStaffId
    ? candidateStaffIds.filter((id) => id === requestedStaffId)
    : candidateStaffIds;

  // If no staff is configured at all, treat as single generic slot pool
  const effectiveStaff = staffPool.length > 0 ? staffPool : ['__generic__'];

  const totalBlockMinutes = Math.max(5, durationMinutes) + Math.max(0, bufferMinutes);
  const step = Math.max(5, slotIntervalMinutes);
  const minStartMs = now.getTime() + Math.max(0, minAdvanceHours) * 3600 * 1000;

  const parsedBusy = busyMeetings
    .map((m) => ({
      startMs: new Date(m.scheduled_start).getTime(),
      endMs: new Date(m.scheduled_end).getTime(),
      staffId: m.staff_id ?? null,
      resourceId: m.resource_id ?? null,
    }))
    .filter((m) => !Number.isNaN(m.startMs) && !Number.isNaN(m.endMs));

  const slotMap = new Map<number, ComputedTimeSlot>();

  for (const staffId of effectiveStaff) {
    const staffSpecific =
      staffId === '__generic__'
        ? []
        : activeRules.filter((r) => r.staff_id === staffId);
    const rulesForStaff =
      staffSpecific.length > 0
        ? staffSpecific
        : activeRules.filter((r) => !r.staff_id);

    for (const rule of rulesForStaff) {
      const shiftStart = parseTimeToMinutes(rule.start_time);
      const shiftEnd = parseTimeToMinutes(rule.end_time);

      for (
        let minute = shiftStart;
        minute + durationMinutes <= shiftEnd;
        minute += step
      ) {
        const label = formatMinutes(minute);
        const startDate = new Date(`${date}T${label}:00${tzOffset}`);
        const startMs = startDate.getTime();
        const endMs = startMs + durationMinutes * 60000;
        const blockEndMs = startMs + totalBlockMinutes * 60000;

        if (startMs < minStartMs) continue;

        // Check staff conflict
        const staffBusy = parsedBusy.some((m) => {
          if (!intervalsOverlap(startMs, blockEndMs, m.startMs, m.endMs)) {
            return false;
          }
          if (staffId === '__generic__') return true;
          // Conflict if same staff OR legacy meeting with no staff assigned
          return m.staffId === staffId || m.staffId === null;
        });

        if (staffBusy) continue;

        // Check resource availability if required and resources exist
        let freeResources: string[] = [];
        if (requiresResource && candidateResourceIds.length > 0) {
          freeResources = candidateResourceIds.filter((resId) => {
            return !parsedBusy.some(
              (m) =>
                m.resourceId === resId &&
                intervalsOverlap(startMs, blockEndMs, m.startMs, m.endMs)
            );
          });
          if (freeResources.length === 0) continue;
        } else {
          freeResources = candidateResourceIds;
        }

        const existing = slotMap.get(minute);
        if (existing) {
          if (
            staffId !== '__generic__' &&
            !existing.availableStaffIds.includes(staffId)
          ) {
            existing.availableStaffIds.push(staffId);
          }
        } else {
          slotMap.set(minute, {
            label,
            startIso: startDate.toISOString(),
            endIso: new Date(endMs).toISOString(),
            availableStaffIds: staffId === '__generic__' ? [] : [staffId],
            availableResourceIds: freeResources,
          });
        }
      }
    }
  }

  return Array.from(slotMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, slot]) => slot);
}
