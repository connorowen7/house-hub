import { describe, expect, it } from 'vitest';
import { makeDemo } from './demo';
import { describeGame, footballWeek, latestGame, mergeScores, TEAMS, type SportsEvent } from './scores';
import { houseNews } from './ticker';

const game = (home: string, away: string, hs: string | null, as: string | null, ts: string): SportsEvent => ({
  idEvent: ts, idHomeTeam: home, idAwayTeam: away, strHomeTeam: home === '134941' ? 'Minnesota Vikings' : 'New England Patriots',
  strAwayTeam: away === '134941' ? 'Minnesota Vikings' : 'Carolina Panthers', intHomeScore: hs, intAwayScore: as, strTimestamp: ts, dateEvent: ts.slice(0, 10),
});
const now = new Date('2026-12-18T12:00:00Z');

describe('scores', () => {
  it('works out the football week', () => {
    expect(footballWeek(new Date('2026-12-11T12:00:00Z'))).toEqual({ season: 2026, week: 14 });
    expect(footballWeek(new Date('2026-09-10T12:00:00Z'))).toEqual({ season: 2026, week: 1 });
    expect(footballWeek(new Date('2027-01-05T12:00:00Z'))).toEqual({ season: 2026, week: 18 });
  });
  it('picks the newest finished game, home or away, and dates it in house time', () => {
    const list = [
      game('134941', 'x', '30', '17', '2026-12-06T18:00:00'),
      game('y', '134941', '9', '10', '2026-12-11T01:15:00'),
      game('134941', 'z', null, null, '2026-12-21T18:00:00'),
    ];
    const g = latestGame(list, '134941', now)!;
    expect(describeGame(TEAMS[0], g, 'America/New_York')).toBe('Vikings beat New England Patriots 10-9 (Dec 10)');
  });
  it('ignores games still in progress and old seasons', () => {
    expect(latestGame([game('134941', 'x', '7', '0', '2026-12-18T10:00:00')], '134941', now)).toBeNull();
    expect(latestGame([game('134941', 'x', '7', '0', '2026-09-18T10:00:00')], '134941', now)).toBeNull();
  });
  it('keeps old results when a refresh comes back empty', () => {
    const old = [{ teamId: '134941', at: now.getTime() - 864e5, icon: '🏈', text: 'old' }];
    expect(mergeScores(old, [], now)).toEqual(old);
    expect(mergeScores(old, [{ ...old[0], at: now.getTime(), text: 'new' }], now)[0].text).toBe('new');
  });
});

describe('house news', () => {
  it('reports dinner, chores, debts and birthdays', () => {
    const d = makeDemo();
    const text = houseNews(d.t, 'America/New_York', new Date()).map((n) => n.text).join('\n');
    expect(text).toContain("Tonight's dinner: Tacos");
    expect(text).toMatch(/Connor is up today: Bathroom: shower and floor, Kitchen and fridge/);
    expect(text).toMatch(/Sam still owes/);
    expect(text).toMatch(/Sam's birthday: in 4 days/);
  });
});
