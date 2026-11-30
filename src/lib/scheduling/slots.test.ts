import { describe, it, expect } from 'vitest';
import { computeAvailableSlots } from './slots';
import { SCHEDULING_NICHES, detectNicheFromText } from './niches';

describe('scheduling niches', () => {
  it('provides at least 10 local business niches with complete presets', () => {
    expect(SCHEDULING_NICHES.length).toBeGreaterThanOrEqual(10);
    for (const niche of SCHEDULING_NICHES) {
      expect(niche.services.length).toBeGreaterThan(0);
      expect(niche.staff.length).toBeGreaterThan(0);
      expect(niche.resources.length).toBeGreaterThan(0);
      expect(niche.availability.length).toBeGreaterThan(0);
      expect(niche.terminology.clientLabel).toBeTruthy();
      expect(niche.terminology.staffLabel).toBeTruthy();
    }
  });

  it('detects medical clinic and auto repair from Portuguese descriptions', () => {
    expect(detectNicheFromText('Tenho uma oficina mecânica com 3 elevadores')?.key).toBe('auto_repair');
    expect(detectNicheFromText('Clínica médica com dermatologista e cardiologista')?.key).toBe('medical_clinic');
    expect(detectNicheFromText('Clínica veterinária para cães e gatos')?.key).toBe('vet_clinic');
  });
});

describe('computeAvailableSlots', () => {
  const monday = '2026-12-07'; // Monday (weekday 1)
  const baseAvailability = [
    { weekday: 1, start_time: '08:00', end_time: '12:00' },
    { weekday: 1, start_time: '14:00', end_time: '18:00' },
  ];

  it('respects lunch breaks and service duration', () => {
    const slots = computeAvailableSlots({
      date: monday,
      durationMinutes: 60,
      slotIntervalMinutes: 60,
      now: new Date('2026-12-01T00:00:00Z'),
      availability: baseAvailability,
      busyMeetings: [],
      candidateStaffIds: ['staff-1'],
    });
    expect(slots.map((s) => s.label)).toEqual([
      '08:00',
      '09:00',
      '10:00',
      '11:00',
      '14:00',
      '15:00',
      '16:00',
      '17:00',
    ]);
  });

  it('allows parallel bookings when another staff member is free', () => {
    const slots = computeAvailableSlots({
      date: monday,
      durationMinutes: 60,
      slotIntervalMinutes: 60,
      now: new Date('2026-12-01T00:00:00Z'),
      availability: [{ weekday: 1, start_time: '09:00', end_time: '11:00' }],
      busyMeetings: [
        {
          scheduled_start: '2026-12-07T09:00:00-03:00',
          scheduled_end: '2026-12-07T10:00:00-03:00',
          staff_id: 'doc-1',
        },
      ],
      candidateStaffIds: ['doc-1', 'doc-2'],
    });
    const nineAm = slots.find((s) => s.label === '09:00');
    expect(nineAm).toBeDefined();
    expect(nineAm?.availableStaffIds).toEqual(['doc-2']);
  });

  it('blocks slot when all required physical resources (e.g. mechanic boxes) are occupied', () => {
    const slots = computeAvailableSlots({
      date: monday,
      durationMinutes: 60,
      slotIntervalMinutes: 60,
      now: new Date('2026-12-01T00:00:00Z'),
      availability: [{ weekday: 1, start_time: '09:00', end_time: '11:00' }],
      busyMeetings: [
        {
          scheduled_start: '2026-12-07T09:00:00-03:00',
          scheduled_end: '2026-12-07T10:00:00-03:00',
          staff_id: 'mec-1',
          resource_id: 'box-1',
        },
      ],
      candidateStaffIds: ['mec-1', 'mec-2'],
      candidateResourceIds: ['box-1'],
      requiresResource: true,
    });
    expect(slots.map((s) => s.label)).toEqual(['10:00']);
  });
});
