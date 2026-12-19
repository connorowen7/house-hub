# House Hub

A shared house app with two views of the same live data:

- **Phone app** (`/`): housemates tick chores, split expenses, add birthdays and events, post announcements and pick dinner. Installable as a PWA.
- **TV view** (`/tv?token=…`): a hands-off slideshow for the living-room TV. No typing, no clicking. It updates within a few seconds when someone changes something on a phone.

```
web/       React + Vite + TypeScript + Tailwind (phone app and TV view)
helper/    Small Node service: keeps Supabase awake, caches weather
supabase/  migrations/ (schema, RLS, realtime, storage) and seed.sql
render.yaml  Render blueprint for both services
```

## Try it without any setup

```powershell
cd web
npm install
npm run dev
```

Open http://localhost:5173 and tap **Try the demo**. Demo data lives in your browser. Open http://localhost:5173/tv?demo in a second tab and the TV follows changes you make in the first tab.

## 1. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com) (the free plan is fine).
2. **Authentication → Sign In / Providers → turn on "Allow anonymous sign-ins".** Every phone and the TV signs in anonymously. The house code decides who can join.
3. **SQL Editor:** paste and run `supabase/migrations/20261216000000_init.sql`, then `supabase/seed.sql`.
   (Or with the Supabase CLI: `supabase link` then `supabase db push`, and run the seed.)
4. The last result of the seed shows the **join code** (for phones) and the **display token** (for the TV). You can see both again later in the app under **More → TV and invites**.

Optional: to change the join code, run `update house_secret set join_code = 'NEWCODE';`.

## 2. Run locally against Supabase

Create `web/.env.local`:

```
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

Then `npm run dev` in `web/`, open the site on your phone (same Wi-Fi: `npm run dev -- --host`), enter the join code, and pick your name or add yourself.

Then in the app, go to **More → House settings** and:
- search for your city, which sets the weather location and the house time zone (chore weeks and months roll over in that zone),
- pick °C or °F,
- optionally upload a house photo for the TV background.

**More → TV photos** is the album the TV shows like a picture frame: two photos every other time around the slides, unless you change how often.

## 3. Deploy on Render

1. Push this repo to GitHub.
2. In Render: **New → Blueprint**, then pick the repo. `render.yaml` creates:
   - `house-hub-web`: a free static site with a rewrite rule so `/tv` works on refresh.
   - `house-hub-helper`: a Node web service on the `starter` (paid, always-on) plan.
3. Fill in the env vars it asks for (see `.env.example`):
   - web: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - helper: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and, optionally, `KEEPALIVE_PROJECTS`

If you'd rather run the helper on a paid web service you already have, don't let the blueprint create a new one. Delete the `house-hub-helper` block, then point your existing service at this repo with root directory `helper`, build `npm ci && npm run build`, start `npm start`, and health check path `/health`.

### Helper server

| Job | When (UTC) | What it does |
| --- | --- | --- |
| Keep-awake | daily, 06:00 | Upserts a row in `keepalive` on **each** project, so free-plan projects never pause |
| Weather | hourly, :02 | Fetches Open-Meteo for every house with a location and saves it in `weather_cache` |

`GET /health` returns 200 with the last result of each job. Every run and every failure is logged.

**Keeping your other Supabase app awake:** add it to `KEEPALIVE_PROJECTS` as `name|https://xyz.supabase.co|service-role-key` (separate several with `;`). For a real write, create this table in that project too:

```sql
create table if not exists public.keepalive (id text primary key, pinged_at timestamptz not null default now());
alter table public.keepalive enable row level security;
```

Without the table, the helper falls back to a read-only API request.

The TV reads weather from Supabase. If the cache is missing or more than 3 hours old (for example, before the helper is deployed), the TV fetches Open-Meteo itself, and if that also fails the weather card is simply hidden.

## 4. Set up the TV

The TV view is just a web page, so any TV with a real web browser works. On the TV, open your site's address, enter the house code and pick **📺 The House** when it asks who you are. The TV signs in read-only and remembers it, so `/tv` is all it needs after that. Or open the TV link from the phone app (**More → TV and invites**), which looks like `https://your-site.onrender.com/tv?token=…`.

- **Fire TV Stick:** open it in the **Silk** browser, bookmark it and use full screen. For a set-and-forget screen that opens the page by itself after a power cut, use a kiosk-style browser app that supports a start URL, launch on boot and full screen (Fully Kiosk Browser is a popular one).
- **LG smart TV (webOS):** open it in LG's built-in **Web Browser** app and bookmark it.
- **Roku: not supported.** Roku has no general web browser.
- Optional later: wrap `/tv` in a tiny Android TV WebView app so it launches from the Fire TV home row.

On the TV:
- Slides change every 12 seconds. **Left/right** on the remote move between slides, and **OK** pauses.
- Slides with nothing to show are skipped. On someone's birthday, a birthday slide comes first.
- It reconnects by itself after Wi-Fi drops and reloads once a night around 4am to pick up new deploys.
- Everything drifts a few pixels every couple of minutes to prevent burn-in.
- The page is laid out at 1920×1080 and scaled to fit, so text looks the same on any TV. The build targets old Chromium (Chrome 53+), and the TV screens avoid newer CSS such as flex `gap` and `inset`.

## How it works

**Access.** Each device gets an anonymous Supabase user. `join_house(code)` makes that user a *member* (read and write), and `register_display(token)` makes the TV a *display* (read only). Row-level security checks membership on every table. The join code and display token live in `house_secret`, which only members can read, so having the TV link doesn't reveal the join code.

**Chores reset by themselves.** A chore counts as done when there's a `chore_done` row for its current period: `2026-W51` (ISO week, starting Monday) or `2026-12`. When a new week or month starts, the key changes and the ticks clear. No cron job is needed. A chore can also have a due day, repeat every few weeks or months, and take turns between any housemates; a missed one stays up until it's done or due again (run `supabase/migrations/20261218030000_chore_schedule.sql` once to save those options).

**Money is integer cents.** Each expense is split evenly between `split_between`, and leftover cents go to the first people so the totals always match. Balance = paid − share. "Who owes whom" uses a greedy settle-up, and **Mark paid** records a `settle_up` expense from debtor to creditor.

**Realtime.** Both views subscribe to Postgres changes and refetch whichever table changed. As a safety net they also do a full refresh every few minutes, when the app comes back to the foreground, and after reconnecting.

### Changes from the original data model

- `house_secret` holds `join_code` and `display_token`, split out of `house` so the TV can't read them.
- `house_member` maps anonymous users to houses with the role `member` or `display`.
- `house.temp_unit` and `house.background_url` were added.
- `chore_done.house_id` was added so RLS and realtime stay simple.
- `event.has_year` was added. Birthdays without a birth year show no "turns N". A birthday's `title` is just the name, e.g. "Sam".
- `dinner_idea` holds the editable dinner list, seeded with 30 meals.
- `weather_cache` and `keepalive` are written by the helper.

## Scripts

| | |
| --- | --- |
| `npm run dev` (in `web/`) | Dev server |
| `npm test` (in `web/`) | Unit tests for splitting money, settle-up, chore periods and birthdays |
| `npm run build` (in `web/`) | Production build to `web/dist` |
| `npm run build` / `npm start` (in `helper/`) | Build and run the helper |

## Not built yet

- **Daily reminders via Web Push** (spec v2): birthday today, chores due, open balances. The service worker is already registered, so this can be added to the helper later.

## News ticker

The bar along the bottom of the TV shows National Weather Service alerts, local headlines, team scores and house news.

- **Headlines:** run `supabase/migrations/20261218000000_ticker.sql` in the Supabase SQL editor. The database then fetches Google News for the house's city every 30 minutes (personal, non-commercial use only). Until it's run, the ticker just leaves headlines out.
- **Scores:** teams are listed in `web/src/lib/scores.ts` and come from TheSportsDB's free API. It covers the regular season; basketball and postseason games show only when played at home.
- **Market prices:** the list is in `web/src/tv/Markets.tsx`, shown through TradingView's free widget (stocks can be delayed). Its logo and credit must stay visible.
- **Hand-entered lines** (such as Stranahan results): the `notes` column of `ticker_cache`.

## Repeating expenses

Tick **Repeat every month** when adding an expense. Run `supabase/migrations/20261218010000_recurring_expenses.sql` once in the Supabase SQL editor; the database then checks hourly and adds each bill on its day.

## Trash day

The House announces each pickup on the TV and phones from 4 pm the day before until 7 am. Change the schedule under **More > Trash day** (run `supabase/migrations/20261218020000_pickups.sql` once first; until then the built-in schedule in `web/src/lib/pickup.ts` is used).
