-- Wish list and favorite dives.
-- Paste this whole file into the Supabase SQL editor and run it once, after database.sql.
-- Everyone can see how many people saved a spot. Only you can see which spots you saved.
create table saves (
  diver uuid not null references profiles on delete cascade default auth.uid(),
  spot text not null check (spot ~ '^[a-z0-9-]{1,40}$'),
  kind text not null check (kind in ('wish', 'favorite')),
  created_at timestamptz not null default now(),
  primary key (diver, spot, kind)
);
create index on saves (spot);
alter table saves enable row level security;
create policy "read my saves" on saves for select to authenticated using (diver = auth.uid());
create policy "save a spot" on saves for insert to authenticated with check (diver = auth.uid());
create policy "unsave a spot" on saves for delete to authenticated using (diver = auth.uid());
revoke all on saves from anon, authenticated;
grant select, delete on saves to authenticated;
grant insert (spot, kind) on saves to authenticated;

create function slow_saves() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from saves where diver = auth.uid()) >= 500 then
    raise exception 'You can save up to 500 spots.';
  end if;
  return new;
end $$;
create trigger slow_saves before insert on saves for each row execute function slow_saves();

-- Totals only, never who
create function save_counts(place text) returns table (wish bigint, favorite bigint) language sql stable security definer set search_path = public as $$
  select count(*) filter (where kind = 'wish'), count(*) filter (where kind = 'favorite') from saves where spot = place;
$$;
revoke all on function save_counts(text) from public;
grant execute on function save_counts(text) to anon, authenticated;
