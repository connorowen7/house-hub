-- Chores can have a due day, repeat every few weeks or months, and take turns between any housemates.
-- Safe to run more than once. Existing chores keep working as they do now.
alter table public.chore
  add column if not exists turns     uuid[],   -- housemates who take turns, in order; null: always assignee_id
  add column if not exists due_day   integer,  -- 0-6, Sunday first; 7: last day of the month; null: any time in the week/month
  add column if not exists due_week  integer check (due_week between 1 and 4), -- monthly: the 1st-4th due_day of the month
  add column if not exists every     integer not null default 1 check (every between 1 and 12), -- every N weeks/months
  add column if not exists starts_on date;     -- the first turn's week/month; nothing is due before this date
alter table public.chore drop constraint if exists chore_due_day_check;
alter table public.chore add constraint chore_due_day_check
  check (due_day between 0 and 6 or (due_day = 7 and frequency = 'monthly'));
notify pgrst, 'reload schema';
