-- Photo album for the TV. The pictures live in the house-photos bucket; this table lists them.
-- Safe to run more than once.

create table if not exists public.photo (
  id         uuid primary key default gen_random_uuid(),
  house_id   uuid not null references public.house(id) on delete cascade,
  path       text not null, -- "<house_id>/album/<uuid>.jpg"
  added_by   uuid references public.person(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists photo_house_idx on public.photo (house_id);

alter table public.photo enable row level security;
drop policy if exists photo_select on public.photo;
drop policy if exists photo_insert on public.photo;
drop policy if exists photo_delete on public.photo;
create policy photo_select on public.photo for select using (public.can_view(house_id));
create policy photo_insert on public.photo for insert with check (public.is_member(house_id));
create policy photo_delete on public.photo for delete using (public.is_member(house_id));

-- How often the TV shows photos: every Nth time around the slides. 0 = never.
alter table public.house add column if not exists photo_every int not null default 2 check (photo_every between 0 and 10);

-- Deleting a file needs permission to see it as well.
drop policy if exists "house photos: members see" on storage.objects;
create policy "house photos: members see" on storage.objects for select to authenticated
  using (bucket_id = 'house-photos' and public.is_member(((storage.foldername(name))[1])::uuid));

notify pgrst, 'reload schema';
