-- Allowed sign-in domains become a comma-separated list, and any @gmail.com account may sign in.
-- Before this, the trigger compared against a single domain (indexnine.com), so Google sign-in with a
-- Gmail account failed inside Supabase Auth with "Database error saving new user".
-- Must match ALLOWED_EMAIL_DOMAIN in the app env (same comma-separated format). DECISIONS D29.

create or replace function app.enforce_allowed_domain() returns trigger
language plpgsql security definer set search_path = '' as $$
declare allowed text; email_domain text;
begin
  select allowed_email_domain into allowed from public.system_state limit 1;
  allowed := coalesce(nullif(trim(allowed), ''), 'indexnine.com,gmail.com');
  email_domain := lower(split_part(coalesce(new.email, ''), '@', 2));
  if email_domain = '' or not (email_domain = any (
       select lower(trim(d)) from unnest(string_to_array(allowed, ',')) as d)) then
    raise exception 'Sign-in is limited to % accounts', allowed using errcode = '42501';
  end if;
  return new;
end $$;

alter table public.system_state alter column allowed_email_domain set default 'indexnine.com,gmail.com';
update public.system_state set allowed_email_domain = 'indexnine.com,gmail.com'
  where allowed_email_domain = 'indexnine.com';
