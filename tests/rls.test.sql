-- Phase 0 security tests. Run: npm run test:rls (local Supabase only). Each block raises on failure.
-- Everything runs in a transaction that is rolled back.
begin;

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

create or replace function pg_temp.reset_role() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAIL: %', msg; end if;
  raise notice 'PASS: %', msg;
end $$;

-- 1. Seller cannot read cost data --------------------------------------------------
select pg_temp.reset_role();
insert into public.spend_ledger (provider, units, est_usd, detail) values ('firecrawl', 3, 0.05, 'rls test');
select pg_temp.act_as('00000000-0000-4000-8000-000000000004');
select pg_temp.check((select count(*) from public.spend_ledger) = 0, 'seller sees no spend_ledger rows');
select pg_temp.check((select count(*) from public.budgets) = 0, 'seller sees no budgets');
do $$ begin
  perform cost from public.research_answers limit 1;
  raise exception 'FAIL: seller could select research_answers.cost';
exception when insufficient_privilege then raise notice 'PASS: seller cannot select research_answers.cost';
end $$;

-- 2. Seller sees only own deals ----------------------------------------------------
select pg_temp.check(
  (select count(*) from public.deals) > 0
  and (select count(*) from public.deals where owner_user_id <> '00000000-0000-4000-8000-000000000004') = 0,
  'seller sees only own deals');
select pg_temp.check((select count(*) from public.billing_records) = 0, 'seller sees no billing records');
update public.deals set next_step = 'hijack' where owner_user_id = '00000000-0000-4000-8000-000000000005';
select pg_temp.reset_role();
select pg_temp.check((select count(*) from public.deals where next_step = 'hijack') = 0, 'seller cannot update another seller''s deal');

-- 3. Admin sees cost data; manager (non-admin part) sees all deals --------------------
select pg_temp.act_as('00000000-0000-4000-8000-000000000002'); -- campaigns + admin
select pg_temp.check((select count(*) from public.spend_ledger) >= 1, 'admin sees spend_ledger');
select pg_temp.reset_role();
select set_config('test.total_deals', (select count(*)::text from public.deals), true);
select pg_temp.act_as('00000000-0000-4000-8000-000000000006'); -- leadership
select pg_temp.check((select count(*) from public.deals) = current_setting('test.total_deals')::bigint, 'leadership reads all deals');
select pg_temp.check((select count(*) from public.spend_ledger) = 0, 'leadership sees no spend_ledger');

-- 4. Leadership is read-only ---------------------------------------------------------
do $$ begin
  insert into public.accounts (name, domain) values ('x', 'x-leadership.example');
  raise exception 'FAIL: leadership could insert an account';
exception when insufficient_privilege then raise notice 'PASS: leadership cannot write accounts';
end $$;

-- 5. Anonymous sees nothing ------------------------------------------------------------
select pg_temp.reset_role();
select set_config('role', 'anon', true);
do $$ begin
  perform 1 from public.accounts limit 1;
  raise exception 'FAIL: anon could read accounts';
exception when insufficient_privilege then raise notice 'PASS: anon cannot read accounts';
end $$;

-- 6. Kill switch: anyone can turn on, only admin/manager can turn off; every toggle is an event
select pg_temp.act_as('00000000-0000-4000-8000-000000000004'); -- seller
select (public.set_kill_switch(true)).kill_switch;
select pg_temp.check((select kill_switch from public.system_state), 'seller can turn kill switch on');
do $$ begin
  perform public.set_kill_switch(false);
  raise exception 'FAIL: seller turned kill switch off';
exception when insufficient_privilege then raise notice 'PASS: seller cannot turn kill switch off';
end $$;
select pg_temp.act_as('00000000-0000-4000-8000-000000000001'); -- manager
select (public.set_kill_switch(false)).kill_switch;
select pg_temp.reset_role();
select pg_temp.check((select count(*) from public.events where kind in ('kill_switch.on','kill_switch.off') and at >= now() - interval '1 minute') = 2,
  'kill switch toggles written to events');

-- 7. Events are append-only ------------------------------------------------------------
do $$ begin
  update public.events set kind = 'tampered' where true;
  raise exception 'FAIL: events could be updated';
exception when insufficient_privilege then raise notice 'PASS: events cannot be updated';
end $$;
select pg_temp.act_as('00000000-0000-4000-8000-000000000001');
do $$ begin
  insert into public.events (actor, kind) values ('x', 'forged');
  raise exception 'FAIL: browser session inserted an event directly';
exception when insufficient_privilege then raise notice 'PASS: browser sessions cannot insert events directly';
end $$;

-- 8. Domain restriction (D29: the allowed list includes gmail.com, so test a domain outside it) ---
select pg_temp.reset_role();
do $$ begin
  insert into auth.users (instance_id, id, aud, role, email) values
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'someone@not-allowed.example');
  raise exception 'FAIL: user from a domain outside allowed_email_domain was created';
exception when insufficient_privilege then raise notice 'PASS: sign-up from a domain outside allowed_email_domain rejected';
end $$;
insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'new.person@indexnine.com');
select pg_temp.check((select count(*) from public.profiles where email = 'new.person@indexnine.com') = 1, 'indexnine.com sign-up creates a profile');

-- 9. A user with no role sees nothing --------------------------------------------------------
select pg_temp.act_as((select user_id from public.profiles where email = 'new.person@indexnine.com'));
select pg_temp.check((select count(*) from public.accounts) = 0, 'user without a role reads no accounts');

-- 10. Every seeded account is synthetic ------------------------------------------------------
select pg_temp.reset_role();
select pg_temp.check((select count(*) from public.accounts) >= 290 and (select bool_and(is_synthetic) from public.accounts), 'about 300 accounts, all is_synthetic');

rollback;
