-- The welcome email for "Get new dive spots by email", sent through Resend.
-- 1. In Resend, make an API key with "Sending access" only.
-- 2. In Supabase, open Integrations, then Vault, and add a secret named resend_key with that key as its value.
--    Never put the key in this file or anywhere on GitHub.
-- 3. Paste this whole file into the Supabase SQL editor and run it once, after email-list.sql.
-- If the key is missing or Resend is down, people still join the list. They just don't get the email.
create extension if not exists pg_net with schema extensions;

alter table subscribers add column token uuid not null default gen_random_uuid() unique;
alter table subscribers add column welcomed_at timestamptz;
create index on subscribers (welcomed_at);

create function welcome_subscriber() returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  address text := ''; -- a mailing address, needed before sending newsletters
  key text;
  html text := $html$<div style="display:none;max-height:0;overflow:hidden">We’ll write when we add new Florida dive spots.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#bfe3e8" style="background:#bfe3e8">
  <tr><td align="center" style="padding:32px 12px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">
      <tr><td align="center" bgcolor="#06303a" style="background:#06303a;border-radius:10px 10px 0 0;padding:26px 24px">
        <a href="https://divedenfl.com" style="color:#ffffff;font:700 26px Arial,sans-serif;text-decoration:none"><img src="https://divedenfl.com/assets/images/email-logo.png" width="220" height="44" alt="The Dive Den" style="display:block;border:0"></a>
      </td></tr>
      <tr><td bgcolor="#ffffff" style="background:#ffffff;padding:36px 32px 12px;font-family:Arial,Helvetica,sans-serif;color:#06303a">
        <h1 style="margin:0 0 14px;font-size:26px;line-height:1.25;color:#06303a">You’re on the list</h1>
        <p style="margin:0 0 26px;font-size:16px;line-height:1.55">Thanks for signing up. We’ll send an occasional note when we add dive spots to the map, and nothing else.</p>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#a8136b" style="background:#a8136b;border-radius:6px">
          <a href="https://divedenfl.com/" style="display:inline-block;padding:15px 30px;font:700 16px Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none">See the dive map</a>
        </td></tr></table>
        <p style="margin:26px 0 0;font-size:16px;line-height:1.55">See you down there.</p>
      </td></tr>
      <tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 10px 10px;padding:14px 32px 32px;font-family:Arial,Helvetica,sans-serif;color:#46646b">
        <p style="margin:0;padding-top:18px;border-top:1px solid #d5e3e6;font-size:14px;line-height:1.55">Changed your mind, or didn’t sign up? <a href="https://divedenfl.com/#unsubscribe={{TOKEN}}" style="color:#46646b">Unsubscribe</a> anytime.</p>
      </td></tr>
      <tr><td align="center" style="padding:20px 24px;font:14px/1.5 Arial,Helvetica,sans-serif;color:#06303a">
        Florida dive spots, forecasts and dive friends<br><a href="https://divedenfl.com" style="color:#06303a">divedenfl.com</a>{{ADDRESS}}
      </td></tr>
    </table>
  </td></tr>
</table>$html$;
begin
  -- Resend's free plan sends 100 emails a day, and sign-in emails need most of them.
  if (select count(*) from subscribers where welcomed_at > now() - interval '1 day') >= 40 then return new; end if;
  select decrypted_secret into key from vault.decrypted_secrets where name = 'resend_key';
  if key is null then return new; end if;
  html := replace(replace(html, '{{TOKEN}}', new.token::text), '{{ADDRESS}}', case when address = '' then '' else '<br>' || address end);
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || trim(key)),
    body := jsonb_build_object(
      'from', 'The Dive Den <noreply@divedenfl.com>',
      'to', jsonb_build_array(new.email),
      'subject', 'You’re on The Dive Den list',
      'html', html,
      'text', 'You’re on the list. We’ll send an occasional note when we add dive spots to the map, and nothing else. Unsubscribe: https://divedenfl.com/#unsubscribe=' || new.token
    )
  );
  update subscribers set welcomed_at = now() where email = new.email;
  return new;
exception when others then
  return new;
end $fn$;
revoke all on function welcome_subscriber() from public;
-- After, not before: signing up twice must not send a second email.
create trigger welcome_subscriber after insert on subscribers for each row execute function welcome_subscriber();

-- The unsubscribe link. It always answers the same way, so it can't be used to look people up.
create function leave_list(link uuid) returns void language sql security definer set search_path = public as $$
  delete from subscribers where token = link;
$$;
revoke all on function leave_list(uuid) from public;
grant execute on function leave_list(uuid) to anon, authenticated;
