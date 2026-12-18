-- Monthly repeating expenses (Wi-Fi, rent, ...). The database adds each one to public.expense when it comes due.
-- Safe to run more than once.

create extension if not exists pg_cron;

create table if not exists public.recurring_expense (
  id            uuid primary key default gen_random_uuid(),
  house_id      uuid not null references public.house(id) on delete cascade,
  description   text not null,
  amount_cents  integer not null check (amount_cents > 0),
  paid_by       uuid not null references public.person(id) on delete restrict,
  split_between uuid[] not null check (cardinality(split_between) > 0),
  day_of_month  integer not null check (day_of_month between 1 and 31), -- short months use their last day
  next_date     date not null,
  created_at    timestamptz not null default now()
);
create index if not exists recurring_expense_house_idx on public.recurring_expense (house_id);

alter table public.recurring_expense enable row level security;
drop policy if exists recurring_expense_select on public.recurring_expense;
drop policy if exists recurring_expense_insert on public.recurring_expense;
drop policy if exists recurring_expense_update on public.recurring_expense;
drop policy if exists recurring_expense_delete on public.recurring_expense;
create policy recurring_expense_select on public.recurring_expense for select using (public.can_view(house_id));
create policy recurring_expense_insert on public.recurring_expense for insert with check (public.is_member(house_id));
create policy recurring_expense_update on public.recurring_expense for update using (public.is_member(house_id)) with check (public.is_member(house_id));
create policy recurring_expense_delete on public.recurring_expense for delete using (public.is_member(house_id));

-- Adds everything that's due (in the house's time zone), including any months missed while the database was paused.
-- Adding the expense and moving next_date on happen in one transaction, so nothing is added twice.
create or replace function public.post_recurring_expenses() returns void
language plpgsql security definer set search_path = public as $$
declare
  r     record;
  due   date;
  first date;
begin
  for r in
    select x.*, (now() at time zone coalesce(h.timezone, 'UTC'))::date as today
    from public.recurring_expense x join public.house h on h.id = x.house_id
    where x.next_date <= (now() at time zone coalesce(h.timezone, 'UTC'))::date
    for update of x skip locked
  loop
    due := r.next_date;
    while due <= r.today loop
      insert into public.expense (house_id, description, amount_cents, paid_by, split_between, date, kind)
      values (r.house_id, r.description, r.amount_cents, r.paid_by, r.split_between, due, 'expense');
      first := (date_trunc('month', due) + interval '1 month')::date;
      due := first + least(r.day_of_month, extract(day from first + interval '1 month' - interval '1 day')::int) - 1;
    end loop;
    update public.recurring_expense set next_date = due where id = r.id;
  end loop;
end;
$$;
revoke all on function public.post_recurring_expenses() from public, anon, authenticated;

-- Hourly, so each house gets its bills soon after its own midnight.
select cron.schedule('house-hub-recurring', '5 * * * *', 'select public.post_recurring_expenses()');
