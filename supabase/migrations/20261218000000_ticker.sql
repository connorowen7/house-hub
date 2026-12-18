-- News ticker: local headlines, fetched by the database itself every 30 minutes (no helper server needed).
-- Browsers can't read Google News directly, so a pg_cron job fetches its RSS feed into ticker_cache.
-- Google allows this feed for personal, non-commercial use only.
-- Safe to run more than once.

create extension if not exists http with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.ticker_cache (
  house_id   uuid primary key references public.house(id) on delete cascade,
  news       jsonb not null default '[]',  -- [{title, source}]
  notes      jsonb not null default '[]',  -- [{icon, text}] entered by hand, e.g. high school scores
  fetched_at timestamptz
);

alter table public.ticker_cache enable row level security;
drop policy if exists ticker_select on public.ticker_cache;
create policy ticker_select on public.ticker_cache for select using (public.can_view(house_id));

create or replace function public.refresh_news() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  h     record;
  r     record;
  items jsonb;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '15');
  for h in select id, trim(split_part(city, ',', 1)) as city from public.house where coalesce(trim(city), '') <> '' loop
    begin
      select status, content into r from extensions.http_get(
        'https://news.google.com/rss/search?q=' || extensions.urlencode('"' || h.city || '" when:1d') || '&hl=en-US&gl=US&ceid=US:en'
      );
      if r.status <> 200 then
        raise warning 'refresh_news: % returned %', h.city, r.status;
        continue;
      end if;

      with raw as (
        select m.item[1] as item, m.n
        from regexp_matches(r.content, '<item>(.*?)</item>', 'g') with ordinality as m(item, n)
      ), parsed as (
        select n,
          replace(replace(replace(replace(replace(substring(item from '<title>(.*?)</title>'),
            '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&') as title,
          replace(replace(substring(item from '<source[^>]*?>(.*?)</source>'), '&#39;', ''''), '&amp;', '&') as source
        from raw
      ), cleaned as (
        -- Google appends " - Source" to every title.
        select n, source,
          case when source is not null and right(title, length(source) + 3) = ' - ' || source
            then left(title, length(title) - length(source) - 3) else title end as title
        from parsed
      ), picked as (
        select title, source, min(n) as n from cleaned
        where length(title) between 15 and 160
          -- Keep it pleasant for the living room: skip violent crime.
          and title !~* '\m(shoot|shot|shooting|shootings|gunman|gunfire|stab\w*|murder\w*|homicide|kill\w*|dead|dies|died|death|deadly|fatal\w*|rape\w*|assault\w*|molest\w*|arrest\w*|suspect\w*|victim\w*|traffick\w*)\M'
        group by title, source order by min(n) limit 8
      )
      select jsonb_agg(jsonb_build_object('title', title, 'source', source) order by n) into items from picked;

      if items is not null then
        insert into public.ticker_cache (house_id, news, fetched_at) values (h.id, items, now())
        on conflict (house_id) do update set news = excluded.news, fetched_at = excluded.fetched_at;
      end if;
    exception when others then
      raise warning 'refresh_news: % failed: %', h.city, sqlerrm; -- keep the previous headlines
    end;
  end loop;
end;
$$;
revoke all on function public.refresh_news() from public, anon, authenticated;

select cron.schedule('house-hub-news', '*/30 * * * *', 'select public.refresh_news()');
select public.refresh_news();

-- 1728 House: the Stranahan result has no feed we're allowed to read automatically, so it's entered by hand.
insert into public.ticker_cache (house_id, notes)
select id, '[{"icon":"🐉","text":"Stranahan Mighty Dragons boys basketball lost to Cardinal Gibbons 69-59 (Dec 15), 1-5 this season"}]'::jsonb
from public.house where id = '00000000-0000-0000-0000-000000001728'
on conflict (house_id) do update set notes = excluded.notes;
