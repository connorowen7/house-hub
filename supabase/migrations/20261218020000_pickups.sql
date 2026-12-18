-- Trash day schedule, editable in the app (More > Trash day). Null means the built-in schedule in web/src/lib/pickup.ts.
-- [{name, icon, days: [0-6, Sunday first], week: 1-4 or null for every week}]
-- Safe to run more than once. The existing house policies already cover it: members can change it, the TV can read it.
alter table public.house
  add column if not exists pickups jsonb check (pickups is null or jsonb_typeof(pickups) = 'array');
notify pgrst, 'reload schema';
