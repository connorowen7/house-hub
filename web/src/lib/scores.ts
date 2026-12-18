// Latest results for the house's teams, from TheSportsDB's free API (its terms allow app use; ~30 requests/min).
// The free "last events" endpoint only lists home games, so football results also come from each week's fixtures.

const API = 'https://www.thesportsdb.com/api/v1/json/123';
const MAX_AGE_DAYS = 45; // drop results once a season is well over
const GAP_MS = 2500; // space requests out to stay under the rate limit

export interface Team {
  id: string;
  name: string;
  icon: string;
  league: string;
  /** Weeks to add to the NFL week number to get this league's round. */
  weekOffset: number;
  lastRound: number;
}

export const TEAMS: Team[] = [
  { id: '134941', name: 'Vikings', icon: '🏈', league: '4391', weekOffset: 0, lastRound: 18 },
  { id: '134949', name: 'Seahawks', icon: '🏈', league: '4391', weekOffset: 0, lastRound: 18 },
  { id: '136920', name: 'Mississippi State football', icon: '🏈', league: '4479', weekOffset: 1, lastRound: 15 },
  // Basketball has no weekly rounds (lastRound 0), so only home games show up.
  { id: '138506', name: 'Mississippi State basketball', icon: '🏀', league: '4607', weekOffset: 0, lastRound: 0 },
];

export interface SportsEvent {
  idEvent: string;
  idHomeTeam: string;
  idAwayTeam: string;
  strHomeTeam: string;
  strAwayTeam: string;
  intHomeScore: string | number | null;
  intAwayScore: string | number | null;
  strTimestamp: string | null;
  dateEvent: string;
}

export interface Score {
  teamId: string;
  /** Kickoff time (ms), so cached results can expire. */
  at: number;
  icon: string;
  text: string;
}

/** Football season and week: week 1 starts the Tuesday after Labor Day (the first Monday in September). */
export function footballWeek(now: Date): { season: number; week: number } {
  const y = now.getUTCFullYear();
  const season = now.getUTCMonth() >= 7 ? y : y - 1;
  const sept1 = new Date(Date.UTC(season, 8, 1)).getUTCDay();
  const laborDay = 1 + ((8 - sept1) % 7);
  const start = Date.UTC(season, 8, laborDay + 1);
  return { season, week: Math.floor((now.getTime() - start) / (7 * 864e5)) + 1 };
}

const played = (e: SportsEvent) => e.intHomeScore !== null && e.intHomeScore !== '' && e.intAwayScore !== null && e.intAwayScore !== '';

export const eventTime = (e: SportsEvent) => Date.parse(e.strTimestamp ? `${e.strTimestamp.replace(/(Z|\+00:00)$/, '')}Z` : `${e.dateEvent}T12:00:00Z`);

/** Newest finished game for a team, or null if there isn't a recent one. */
export function latestGame(events: SportsEvent[], teamId: string, now: Date): SportsEvent | null {
  const games = events
    .filter((e) => (e.idHomeTeam === teamId || e.idAwayTeam === teamId) && played(e))
    // A game in progress also has a score: wait until it must be over.
    .filter((e) => now.getTime() - eventTime(e) > 4.5 * 3600e3 && now.getTime() - eventTime(e) < MAX_AGE_DAYS * 864e5)
    .sort((a, b) => eventTime(b) - eventTime(a));
  return games[0] || null;
}

export function describeGame(team: Team, e: SportsEvent, tz: string): string {
  const home = e.idHomeTeam === team.id;
  const us = Number(home ? e.intHomeScore : e.intAwayScore);
  const them = Number(home ? e.intAwayScore : e.intHomeScore);
  const other = home ? e.strAwayTeam : e.strHomeTeam;
  const verb = us > them ? 'beat' : us < them ? 'lost to' : 'tied';
  const date = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric' }).format(new Date(eventTime(e)));
  return `${team.name} ${verb} ${other} ${Math.max(us, them)}-${Math.min(us, them)} (${date})`;
}

/** Keep the newest result per team, so a failed or rate-limited refresh never blanks the ticker. */
export function mergeScores(old: Score[], fresh: Score[], now: Date): Score[] {
  return TEAMS.map((team) => [...fresh, ...old].filter((s) => s.teamId === team.id).sort((a, b) => b.at - a.at)[0])
    .filter((s) => s && now.getTime() - s.at < MAX_AGE_DAYS * 864e5);
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function get(path: string): Promise<SportsEvent[]> {
  const res = await fetch(`${API}/${path}`);
  if (!res.ok) throw new Error(`Scores: ${res.status}`);
  const body = await res.json();
  return (body && (body.events || body.results)) || [];
}

export async function fetchScores(tz: string, now: Date = new Date()): Promise<Score[]> {
  const seen: Record<string, SportsEvent[]> = {};
  const load = async (path: string) => {
    if (!seen[path]) {
      seen[path] = await get(path).catch(() => [] as SportsEvent[]);
      await sleep(GAP_MS);
    }
    return seen[path];
  };
  const { season, week } = footballWeek(now);
  const out: Score[] = [];
  for (const team of TEAMS) {
    const events = (await load(`eventslast.php?id=${team.id}`)).slice();
    // Look back from this week until we find the team's game (covers bye weeks and the gap after the season).
    const from = Math.min(week + team.weekOffset, team.lastRound);
    for (let round = from; round >= 1 && round > from - 4; round--) {
      const games = await load(`eventsround.php?id=${team.league}&r=${round}&s=${season}`);
      events.push(...games);
      if (latestGame(games, team.id, now)) break;
    }
    const game = latestGame(events, team.id, now);
    if (game) out.push({ teamId: team.id, at: eventTime(game), icon: team.icon, text: describeGame(team, game, tz) });
  }
  return out;
}
