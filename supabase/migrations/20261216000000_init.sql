-- House Hub: schema, row-level security, realtime and storage.
--
-- Access model
--   * Every device signs in with Supabase *anonymous* auth (enable it under
--     Authentication -> Sign In / Providers -> Anonymous sign-ins).
--   * A phone calls join_house(join_code)        -> house_member role 'member'  (read + write)
--   * The TV calls  register_display(token)       -> house_member role 'display' (read only)
--   * The join code and display token live in house_secret, which only members can read,
--     so someone holding the TV link can't learn the join code.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.house (
  id             uuid primary key default gen_random_uuid(),
  name           text not null default 'Our House',
  city           text,
  lat            double precision,
  lon            double precision,
  timezone       text,
  temp_unit      text not null default 'celsius' check (temp_unit in ('celsius', 'fahrenheit')),
  background_url text,
  created_at     timestamptz not null default now()
);

create table public.house_secret (
  house_id      uuid primary key references public.house(id) on delete cascade,
  join_code     text not null unique,
  display_token text not null unique default encode(gen_random_bytes(18), 'hex')
);

create table public.house_member (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  house_id   uuid not null references public.house(id) on delete cascade,
  role       text not null check (role in ('member', 'display')),
  created_at timestamptz not null default now()
);

create table public.person (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.house(id) on delete cascade,
  name       text not null,
  color      text not null default '#3b82f6',
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.chore (
  id          uuid primary key default gen_random_uuid(),
  house_id    uuid not null references public.house(id) on delete cascade,
  name        text not null,
  frequency   text not null check (frequency in ('weekly', 'monthly')),
  assignee_id uuid references public.person(id) on delete set null,
  notes       text,
  created_at  timestamptz not null default now()
);

-- "Done" = a row exists for the chore's current period ('2026-W51' or '2026-12').
create table public.chore_done (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.house(id) on delete cascade,
  chore_id   uuid not null references public.chore(id) on delete cascade,
  period_key text not null,
  done_by    uuid references public.person(id) on delete set null,
  done_at    timestamptz not null default now(),
  unique (chore_id, period_key)
);

create table public.expense (
  id            uuid primary key default gen_random_uuid(),
  house_id      uuid not null references public.house(id) on delete cascade,
  description   text not null,
  amount_cents  integer not null check (amount_cents > 0),
  paid_by       uuid not null references public.person(id) on delete restrict,
  split_between uuid[] not null check (cardinality(split_between) > 0),
  date          date not null default current_date,
  kind          text not null default 'expense' check (kind in ('expense', 'settle_up')),
  created_at    timestamptz not null default now()
);

create table public.event (
  id             uuid primary key default gen_random_uuid(),
  house_id       uuid not null references public.house(id) on delete cascade,
  title          text not null,
  date           date not null,
  kind           text not null default 'event' check (kind in ('birthday', 'event')),
  repeats_yearly boolean not null default false,
  has_year       boolean not null default true, -- false: birthday entered without a birth year
  notes          text,
  created_at     timestamptz not null default now()
);

create table public.fun_item (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.house(id) on delete cascade,
  title      text not null,
  done       boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.announcement (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.house(id) on delete cascade,
  text       text not null,
  author_id  uuid references public.person(id) on delete set null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.dinner_pick (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.house(id) on delete cascade,
  date       date not null,
  meal       text not null,
  created_at timestamptz not null default now(),
  unique (house_id, date)
);

create table public.dinner_idea (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.house(id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now()
);

-- Written by the helper server (service role). Readers: anyone who can view the house.
create table public.weather_cache (
  house_id   uuid primary key references public.house(id) on delete cascade,
  data       jsonb not null,
  fetched_at timestamptz not null default now()
);

-- Touched daily by the helper server so a free-plan project never pauses.
create table public.keepalive (
  id        text primary key,
  pinged_at timestamptz not null default now()
);

create index on public.person (house_id);
create index on public.chore (house_id);
create index on public.chore_done (house_id, period_key);
create index on public.expense (house_id, date desc);
create index on public.event (house_id);
create index on public.fun_item (house_id);
create index on public.announcement (house_id, created_at desc);
create index on public.dinner_idea (house_id);

-- ---------------------------------------------------------------------------
-- Membership helpers (security definer so policies can call them without recursion)
-- ---------------------------------------------------------------------------

create or replace function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.house_member
    where user_id = auth.uid() and house_id = h and role = 'member'
  );
$$;

create or replace function public.can_view(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.house_member
    where user_id = auth.uid() and house_id = h
  );
$$;

-- Phone: enter the join code once.
create or replace function public.join_house(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  h uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  select house_id into h from public.house_secret where upper(join_code) = upper(trim(p_code));
  if h is null then
    raise exception 'That join code didn''t match a house';
  end if;
  insert into public.house_member (user_id, house_id, role)
  values (auth.uid(), h, 'member')
  on conflict (user_id) do update set house_id = excluded.house_id, role = 'member';
  return h;
end;
$$;

-- TV: the display token from the URL gives read-only access.
create or replace function public.register_display(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  h uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  select house_id into h from public.house_secret where display_token = trim(p_token);
  if h is null then
    raise exception 'Unknown display token';
  end if;
  insert into public.house_member (user_id, house_id, role)
  values (auth.uid(), h, 'display')
  on conflict (user_id) do update
    set role = case when house_member.house_id = excluded.house_id then house_member.role else 'display' end,
        house_id = excluded.house_id;
  return h;
end;
$$;

revoke all on function public.join_house(text) from public, anon;
revoke all on function public.register_display(text) from public, anon;
grant execute on function public.join_house(text) to authenticated;
grant execute on function public.register_display(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.house enable row level security;
create policy house_select on public.house for select using (public.can_view(id));
create policy house_update on public.house for update using (public.is_member(id)) with check (public.is_member(id));

alter table public.house_secret enable row level security;
create policy secret_select on public.house_secret for select using (public.is_member(house_id));
create policy secret_update on public.house_secret for update using (public.is_member(house_id)) with check (public.is_member(house_id));

alter table public.house_member enable row level security;
create policy member_self on public.house_member for select using (user_id = auth.uid());

alter table public.person enable row level security;
alter table public.chore enable row level security;
alter table public.chore_done enable row level security;
alter table public.expense enable row level security;
alter table public.event enable row level security;
alter table public.fun_item enable row level security;
alter table public.announcement enable row level security;
alter table public.dinner_pick enable row level security;
alter table public.dinner_idea enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['person','chore','chore_done','expense','event','fun_item','announcement','dinner_pick','dinner_idea']
  loop
    execute format('create policy %I on public.%I for select using (public.can_view(house_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert with check (public.is_member(house_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update using (public.is_member(house_id)) with check (public.is_member(house_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete using (public.is_member(house_id))', t || '_delete', t);
  end loop;
end $$;

alter table public.weather_cache enable row level security;
create policy weather_select on public.weather_cache for select using (public.can_view(house_id));

alter table public.keepalive enable row level security; -- no policies: service role only

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table
  public.house, public.person, public.chore, public.chore_done, public.expense, public.event,
  public.fun_item, public.announcement, public.dinner_pick, public.dinner_idea, public.weather_cache;

-- ---------------------------------------------------------------------------
-- Storage: TV background photo. Files go under "<house_id>/...".
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('house-photos', 'house-photos', true)
on conflict (id) do nothing;

create policy "house photos: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'house-photos' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "house photos: members update" on storage.objects for update to authenticated
  using (bucket_id = 'house-photos' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "house photos: members delete" on storage.objects for delete to authenticated
  using (bucket_id = 'house-photos' and public.is_member(((storage.foldername(name))[1])::uuid));
