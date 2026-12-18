import { describe, expect, it } from 'vitest';
import { makeDemo } from './demo';
import { pickupReminder, pickupsFor, pickupsOn } from './pickup';

const tz = 'America/New_York';
const schedule = pickupsFor(null);
const names = (d: string) => pickupsOn(schedule, d).map((p) => p.name);
const at = (iso: string) => pickupReminder(schedule, tz, new Date(iso))?.text ?? null;

describe('trash pickup', () => {
  it('knows the schedule', () => {
    expect(names('2026-12-19')).toEqual(['trash', 'yard waste']); // Saturday
    expect(names('2026-12-23')).toEqual(['trash', 'recycling']); // 4th Wednesday
    expect(names('2026-12-09')).toEqual(['trash', 'recycling', 'bulk trash']); // 2nd Wednesday
    expect(names('2027-01-06')).toEqual(['trash', 'recycling']); // 1st Wednesday
    expect(names('2027-01-13')).toContain('bulk trash');
    expect(names('2026-12-20')).toEqual([]);
    expect(names('2027-12-25')).toEqual([]); // Christmas on a Saturday
  });
  it('reminds from 4 pm the day before until 7 am', () => {
    expect(at('2026-12-18T15:59:00-05:00')).toBeNull();
    expect(at('2026-12-18T16:00:00-05:00')).toBe('Put out the trash and yard waste tonight! 🗑️🌿');
    expect(at('2026-12-18T23:59:00-05:00')).toContain('tonight');
    expect(at('2026-12-19T06:59:00-05:00')).toContain('by 7 am');
    expect(at('2026-12-19T07:00:00-05:00')).toBeNull();
    expect(at('2026-12-19T20:00:00-05:00')).toBeNull();
    expect(at('2027-01-12T18:00:00-05:00')).toContain('trash, recycling and bulk trash tonight');
    expect(at('2026-07-31T16:30:00-04:00')).toContain('yard waste'); // summer time, month end
  });
  it('is dated from 4 pm', () => {
    expect(pickupReminder(schedule, tz, new Date('2026-12-19T01:30:00-05:00'))!.created_at).toBe('2026-12-18T21:00:00.000Z');
  });
  it("uses the house's own schedule once it has one", () => {
    const house = { ...makeDemo().house, pickups: [{ name: 'glass', icon: '🍾', days: [1], week: null }] };
    expect(pickupsOn(pickupsFor(house), '2026-12-21').map((p) => p.name)).toEqual(['glass']);
    expect(pickupsFor({ ...house, pickups: [] })).toEqual([]);
    expect(pickupsFor({ ...house, pickups: null })).toBe(schedule);
  });
});
