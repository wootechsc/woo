import { describe, it, expect } from 'vitest'
import { computeAvailableSlots } from './slots'
import { mergeBusyIntervals } from './google-availability'

describe('mergeBusyIntervals', () => {
  it('drops invalid intervals and deduplicates', () => {
    const local = [
      { scheduled_start: '2026-12-07T09:00:00-03:00', scheduled_end: '2026-12-07T10:00:00-03:00', staff_id: 's1' },
    ]
    const google = [
      { scheduled_start: '2026-12-07T09:00:00-03:00', scheduled_end: '2026-12-07T10:00:00-03:00', staff_id: 's1' },
      { scheduled_start: 'nope', scheduled_end: '2026-12-07T11:00:00-03:00', staff_id: 's1' },
      { scheduled_start: '2026-12-07T15:00:00-03:00', scheduled_end: '2026-12-07T15:30:00-03:00', staff_id: 's1' },
    ]
    const merged = mergeBusyIntervals(local, google)
    expect(merged).toHaveLength(2)
  })

  it('a Google block removes that slot from availability', () => {
    const slots = computeAvailableSlots({
      date: '2026-12-07',
      durationMinutes: 60,
      slotIntervalMinutes: 60,
      now: new Date('2026-12-01T00:00:00Z'),
      availability: [{ weekday: 1, start_time: '08:00', end_time: '12:00' }],
      busyMeetings: mergeBusyIntervals([], [
        {
          scheduled_start: '2026-12-07T09:00:00-03:00',
          scheduled_end: '2026-12-07T10:00:00-03:00',
          staff_id: 's1',
        },
      ]),
      candidateStaffIds: ['s1'],
    })
    expect(slots.map((s) => s.label)).toEqual(['08:00', '10:00', '11:00'])
  })
})
