-- The Dive Den community: buddy board, private messages, reviews.
-- Paste this whole file into the SQL editor of a new Supabase project and run it once.

create table profiles (
  id uuid primary key references auth.users on delete cascade default auth.uid(),
  name text not null check (char_length(trim(name)) between 2 and 40),
  adult boolean not null check (adult),
  created_at timestamptz not null default now()
);

create table trips (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references profiles on delete cascade default auth.uid(),
  spot text not null check (char_length(spot) <= 40),
  day date not null,
  time text not null check (time ~ '^\d\d:\d\d$'),
  level text not null check (level in ('snorkel', 'open', 'advanced')),
  spaces int not null check (spaces between 1 and 20),
  cost int check (cost between 0 and 2000), -- suggested dollars per person, blank if not given
  cost_for text check (cost_for in ('gas', 'rental', 'charter', 'other')),
  note text not null default '' check (char_length(note) <= 300),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index on trips (day);

-- One private thread per trip and interested diver. Only that diver and the host can read it.
create table messages (
  id uuid primary key default gen_random_uuid(),
  trip uuid not null references trips on delete cascade,
  diver uuid not null references profiles on delete cascade,
  author uuid not null references profiles on delete cascade default auth.uid(),
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on messages (trip, diver, created_at);

-- target is "spot:<id>" or "shop:<id>". One review per person per place.
create table reviews (
  id uuid primary key default gen_random_uuid(),
  target text not null check (target ~ '^(spot|shop):[a-z0-9-]{1,40}$'),
  author uuid not null references profiles on delete cascade default auth.uid(),
  stars int not null check (stars between 1 and 5),
  body text not null check (char_length(trim(body)) between 10 and 1000),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (target, author)
);

-- Each diver's private log. Only the diver can read it.
create table dives (
  id uuid primary key default gen_random_uuid(),
  diver uuid not null references profiles on delete cascade default auth.uid(),
  spot text check (char_length(spot) <= 40),
  place text check (char_length(trim(place)) between 1 and 80), -- for spots that aren't on the map
  day date not null check (day >= '1950-01-01'),
  depth int check (depth between 1 and 1000),
  minutes int check (minutes between 1 and 1000),
  buddy text not null default '' check (char_length(buddy) <= 60),
  notes text not null default '' check (char_length(notes) <= 1000),
  stars int check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  check (spot is not null or place is not null)
);
create index on dives (diver, day);

create table reports (
  item uuid not null,
  kind text not null check (kind in ('trip', 'review', 'message')),
  reporter uuid not null references profiles on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (item, reporter)
);

-- A diver says a shop has closed. The site shows a note once two people agree within six months.
create table shop_reports (
  shop text not null check (shop ~ '^[0-9a-f]{12}$'),
  reporter uuid not null references profiles on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (shop, reporter)
);
create function closed_shops() returns setof text language sql stable security definer set search_path = public as
  $$ select shop from shop_reports where created_at > now() - interval '6 months' group by shop having count(*) >= 2 $$;

create function is_host(t uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from trips where id = t and host = auth.uid()) $$;
create function has_thread(t uuid, d uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from messages where trip = t and diver = d) $$;
create function trip_is_open(t uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from trips where id = t and not hidden and day >= current_date - 1) $$;

-- Three different people reporting a trip or review hides it until you look at it.
create function hide_reported() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from reports where item = new.item) >= 3 then
    update trips set hidden = true where id = new.item;
    update reviews set hidden = true where id = new.item;
  end if;
  return new;
end $$;
create trigger hide_reported after insert on reports for each row execute function hide_reported();

-- Simple limits so nobody can flood the site.
create function slow_down() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if tg_table_name = 'trips' then select count(*) into n from trips where host = auth.uid() and created_at > now() - interval '1 day';
    if n >= 5 then raise exception 'You can post 5 trips a day.'; end if;
  elsif tg_table_name = 'messages' then select count(*) into n from messages where author = auth.uid() and created_at > now() - interval '1 hour';
    if n >= 40 then raise exception 'You have sent a lot of messages. Try again in an hour.'; end if;
  elsif tg_table_name = 'dives' then select count(*) into n from dives where diver = auth.uid() and created_at > now() - interval '1 day';
    if n >= 200 then raise exception 'You can log 200 dives a day.'; end if;
  elsif tg_table_name = 'shop_reports' then select count(*) into n from shop_reports where reporter = auth.uid() and created_at > now() - interval '1 day';
    if n >= 10 then raise exception 'You can report 10 places a day.'; end if;
  else select count(*) into n from reviews where author = auth.uid() and created_at > now() - interval '1 day';
    if n >= 10 then raise exception 'You can write 10 reviews a day.'; end if;
  end if;
  return new;
end $$;
create trigger slow_trips before insert on trips for each row execute function slow_down();
create trigger slow_messages before insert on messages for each row execute function slow_down();
create trigger slow_dives before insert on dives for each row execute function slow_down();
create trigger slow_shops before insert on shop_reports for each row execute function slow_down();
create trigger slow_reviews before insert on reviews for each row execute function slow_down();

alter table profiles enable row level security;
alter table trips enable row level security;
alter table messages enable row level security;
alter table reviews enable row level security;
alter table reports enable row level security;
alter table shop_reports enable row level security;
alter table dives enable row level security;

create policy "names are public" on profiles for select using (true);
create policy "make my profile" on profiles for insert to authenticated with check (id = auth.uid());
create policy "change my profile" on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "see open trips" on trips for select using (not hidden or host = auth.uid());
create policy "post my trip" on trips for insert to authenticated with check (host = auth.uid() and not hidden and day >= current_date - 1);
create policy "remove my trip" on trips for delete to authenticated using (host = auth.uid());

create policy "read my threads" on messages for select to authenticated using (diver = auth.uid() or is_host(trip));
create policy "write in my threads" on messages for insert to authenticated with check (
  author = auth.uid() and trip_is_open(trip)
  and ((diver = auth.uid() and not is_host(trip)) or (is_host(trip) and has_thread(trip, diver))));

create policy "read reviews" on reviews for select using (not hidden or author = auth.uid());
create policy "write my review" on reviews for insert to authenticated with check (author = auth.uid() and not hidden);
create policy "remove my review" on reviews for delete to authenticated using (author = auth.uid());

create policy "read my log" on dives for select to authenticated using (diver = auth.uid());
create policy "add to my log" on dives for insert to authenticated with check (diver = auth.uid());
create policy "fix my log" on dives for update to authenticated using (diver = auth.uid()) with check (diver = auth.uid());
create policy "remove from my log" on dives for delete to authenticated using (diver = auth.uid());

create policy "report" on reports for insert to authenticated with check (reporter = auth.uid());
create policy "report a closed shop" on shop_reports for insert to authenticated with check (reporter = auth.uid());

-- Some projects open every new table to visitors by default, so close them all first, then allow only what the site needs.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on profiles, trips, reviews to anon, authenticated;
grant select on messages, dives to authenticated;
grant insert on profiles, trips, messages, reviews, reports, dives to authenticated;
grant insert (shop) on shop_reports to authenticated;
grant execute on function closed_shops() to anon, authenticated;
grant update (spot, place, day, depth, minutes, buddy, notes, stars) on dives to authenticated;
grant update (name) on profiles to authenticated;
grant delete on trips, reviews, dives to authenticated;
