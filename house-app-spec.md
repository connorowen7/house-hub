# House Hub — Build Spec

A shared house management app for a house of housemates. It has **two views on the same data**:

1. **TV view** (`/tv`): a hands-off display for a Fire TV Stick. No typing, no clicking needed. It cycles through full-screen "slides" like an announcement board.
2. **Mobile view** (`/`): the phone web app where housemates add and update everything.

Both views read and write the same live database, so a chore ticked on a phone shows on the TV within seconds.

---

## Tech stack (suggested; swap if you prefer)

- **Frontend:** React + Vite + TypeScript, Tailwind CSS. One codebase, two routes (`/` and `/tv`).
- **Backend / realtime DB:** Supabase (Postgres + Realtime + Auth). Firebase is a fine alternative.
- **Hosting:** frontend as a **Render static site** (free, always on). Supabase handles DB, auth, realtime and storage, so the frontend needs no server of its own.
- **Helper server:** a small Node service on the owner's existing paid Render web service (see "Helper server" below).
- **Weather:** Open-Meteo API (free, no API key). Fall back gracefully if it fails.
- **PWA:** make the mobile view installable (manifest + icons) so it can sit on phone home screens.

## Access / auth

Keep it simple. This is a private house app, not a public product.

- One **house** with a shared **join code**. A housemate opens the site, enters the code once, picks their name (or adds themselves), and the device remembers them.
- The TV gets a **read-only display token** in the URL, e.g. `/tv?token=...`, so it never needs to log in.
- Supabase row-level security: only members of the house can read/write its rows. The display token can only read.

---

## Data model

```
house        id, name, join_code, display_token, city, lat, lon, timezone
person       id, house_id, name, color (hex), avatar_url?, created_at
chore        id, house_id, name, frequency ('weekly'|'monthly'), assignee_id?, notes?, created_at
chore_done   id, chore_id, period_key ('2026-W51' or '2026-12'), done_by, done_at
expense      id, house_id, description, amount_cents, paid_by, split_between (person_id[]), date, kind ('expense'|'settle_up')
event        id, house_id, title, date, kind ('birthday'|'event'), repeats_yearly (bool), notes?
fun_item     id, house_id, title, done (bool), created_at
announcement id, house_id, text, author_id, expires_at?, created_at
dinner_pick  id, house_id, date, meal
```

Notes:
- **Chores reset automatically.** "Done" means a `chore_done` row exists for the current period key. Weeks start Monday. No cron job needed.
- **Money is integer cents.** Split evenly between `split_between`; distribute leftover cents to the first people so totals always match.
- **Balances** = what each person paid − their share. "Who owes whom" uses a greedy settle-up (largest debtor pays largest creditor). "Mark paid" records a `settle_up` expense from debtor to creditor.
- Birthdays repeat yearly; if a birth year is given, show "turns N".

---

## Mobile view (`/`): enter and manage

Tabs or a bottom nav: **Home · Chores · Money · Dates · Fun · More**

- **Home:** greeting, my chores this week, what I owe / am owed, next 3 dates, tonight's dinner.
- **Chores:** weekly and monthly lists with progress bars. Tap a circle to tick (colored in the assignee's color). Assignee dropdown per chore. Add / edit / delete. A "Share out chores fairly" button that round-robins chores among housemates at random. Filter: "Mine / Everyone".
- **Money:** balance chips per person, "X owes Y $Z" list with **Mark paid**, add expense (description, amount, paid by, split-between checkboxes defaulting to everyone), recent history with delete.
- **Dates:** birthdays and events sorted by next occurrence ("Today", "Tomorrow", "in 5 days"). Add / delete.
- **Fun:** shared checklist of fun things to do together.
- **More:** housemates (name + color), post an **announcement** for the TV (with optional expiry), dinner suggester ("Suggest dinner" → "Let's make this" saves tonight's pick), house settings (name, city for weather).
- Undo toast after deletes. Works great one-handed on a phone.

## TV view (`/tv`): display only

Full-screen, 16:9, readable from the couch (min body text ~28px, titles 64px+). No scrolling. Auto-rotates slides every **12 seconds** with a gentle fade; a small progress dot row at the bottom. Remote arrow keys (left/right) move between slides; OK pauses. Slides with nothing to show are skipped.

Slides:

1. **Home:** big clock and date, **today's weather** (current temp, icon, high/low, next few hours), **word of the day** (word, part of speech, short definition, example sentence), tonight's dinner if picked.
2. **Announcements:** latest posts from housemates, with author color and time.
3. **Chores this week:** grouped by person in their color, ticks shown; "3 of 5 done" progress bar.
4. **Chores this month:** same layout.
5. **Money:** "who owes whom" in big type. If everyone's square, say so.
6. **Coming up:** birthdays and events in the next 30 days, with countdowns. On someone's birthday, show a full-screen birthday slide first.
7. **Fun list:** unfinished fun activities.

TV details:
- Background: a house photo (uploaded in settings) with a dark overlay for legibility, or a preset gradient.
- Realtime updates: subscribe to changes; no page reloads.
- Reload itself once a night (e.g. 4am) to pick up new deploys and avoid memory creep.
- Prevent screen burn-in: slowly drift the clock position a few pixels.
- Word of the day: ship a built-in list of ~365 interesting words with definitions (JSON), picked by day of year, so it needs no external API.

## TV setup (include in README)

The TV view is just a web page, so any TV with a real web browser works.

- **Fire TV Stick:** open `/tv?token=...` in the **Silk** browser (or a kiosk-style browser app that supports auto-start and full screen). Pin it / set it as the start page; enable full screen.
- **LG smart TV (webOS):** open the same URL in LG's built-in **Web Browser** app and bookmark it.
- **Roku: not supported.** Roku has no general web browser.
- Optional later: wrap `/tv` in a tiny Android TV WebView app so it launches from the Fire TV home row.
- Test the TV view on older TV browsers: avoid very new JS/CSS features without fallbacks, and keep animations light.

---

## Helper server (Node, on the paid Render web service)

A small always-on Node/TypeScript service with scheduled jobs. It holds the Supabase **service role key** in Render environment variables; never ship that key to the browser.

Jobs:
1. **Keep-awake (daily):** run a trivial query (e.g. `select 1` via a `keepalive` table upsert) against **each** Supabase project the owner lists in env vars, so free-plan projects never pause. Built to support more than one project (the owner has a second app).
2. **Weather (hourly):** fetch Open-Meteo for the house's lat/lon and upsert into a `weather_cache` table. The TV reads from Supabase, not from Open-Meteo directly.
3. **Reminders (daily, 9am house timezone), optional v2:** birthday-today, chores due this week, open balances. Deliver via Web Push to housemates who opted in on the mobile PWA.

Also expose `GET /health` returning 200 for Render's health check. Log each job run and failures.

## Deployment

- Two Render services from one repo (monorepo with `/web` and `/helper`), defined in a `render.yaml` blueprint:
  - `web`: static site, build `npm run build`, publish `web/dist`, with a rewrite rule `/* → /index.html` so `/tv` works on refresh.
  - `helper`: web service on the existing paid instance.
- Supabase: migrations in `/supabase/migrations`, seed in `/supabase/seed.sql`.
- Env vars documented in `.env.example` (Supabase URL + anon key for web; URL + service role key for helper).

---

## Starter data (seed for this house)

Housemates: Aaron, Connor, plus the owner (ask for names on first run).

**Monthly chores**
- Air vent across Aaron's room
- Power wash the patio
- Wipe ivory couch (bucket, wet rag, then dry)
- Deep clean oven
- Wipe microwave inside and out
- Clean air fryer (remove parts)
- Descale dishwasher (use a descaler product)
- Organize and wipe cupboards

**Weekly chores**
- Wipe fridge
- Vacuum and hot mop house
- Aaron and Connor's bathroom
- Organize pantry, check expiry dates

**Fun together**
- Bake banana bread
- Buy a living room rug on Marketplace
- Wine glasses
- Clean cars in the driveway #noshirts #hotboycarwash

**Dinner ideas:** a list of ~30 easy house meals (tacos, stir-fry, homemade pizza, chili, curry, burrito bowls, pasta bake, fajitas, ramen night, breakfast for dinner, etc.), editable in settings.

---

## Look and feel

- Friendly and bright: rounded cards, bold readable type (e.g. Fredoka for headings, Nunito for body).
- Each housemate has a color used everywhere (chore ticks, money chips, announcements).
- Light and dark mode on mobile; the TV view is always dark-overlay-on-photo for contrast.
- Big tap targets (44px+), visible focus rings (needed for the Fire TV remote).

## Build order

1. Supabase schema + RLS + seed script.
2. Mobile view: housemates → chores → money → dates → fun → announcements → dinner.
3. TV view with slide rotation, realtime, weather, word of the day.
4. Helper server: keep-awake + weather cache.
5. PWA manifest, README with TV setup, `render.yaml`, deploy.

## Acceptance checks

- Ticking a chore on a phone updates the TV within ~3 seconds.
- Weekly ticks clear on Monday and monthly ticks on the 1st, with no manual action.
- Adding a $30 expense split between 3 people shows each non-payer owing $10.00; "Mark paid" zeroes it.
- TV runs 24 hours without needing a touch; weather failure doesn't break other slides.
- Nothing on the TV requires typing.
