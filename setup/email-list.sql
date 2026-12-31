-- The email list for "Get new dive spots by email".
-- Paste this whole file into the Supabase SQL editor and run it once, after database.sql.
-- Visitors can add an address but can't read the list. See it in the Table Editor under "subscribers".
create table subscribers (
  email text primary key check (email = lower(email) and char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  created_at timestamptz not null default now()
);
create index on subscribers (created_at);
alter table subscribers enable row level security;
revoke all on subscribers from anon, authenticated;

-- Says the same thing whether or not the address was already there, so nobody can use it to look people up.
create function join_list(address text) returns void language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from subscribers where created_at > now() - interval '1 day') >= 300 then
    raise exception 'The list is full for today. Try again tomorrow.';
  end if;
  insert into subscribers (email) values (lower(trim(address))) on conflict do nothing;
end $$;
revoke all on function join_list(text) from public;
grant execute on function join_list(text) to anon, authenticated;
