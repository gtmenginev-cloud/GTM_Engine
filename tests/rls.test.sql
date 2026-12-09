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

-- 7b. n8n bridge: incumbent vendor visibility (Q3) and the real-data fence (PHASE_N8N_BRIDGE.md) --------------
select pg_temp.reset_role();
insert into public.accounts (id, name, domain, source, external_ref, country, is_synthetic)
  values ('00000000-0000-4000-8000-0000000000a1', 'Rls Probe Co', 'rls-probe.example', 'n8n', 'rls-probe.example', 'United States', false);
insert into public.people (id, account_id, full_name, email, external_ref)
  values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a1', 'Probe Person', 'probe@rls-probe.example', 'rls-probe-person');
insert into public.research_answers (account_id, campaign_id, question_key, value) values
  ('00000000-0000-4000-8000-0000000000a1', null, 'incumbent_vendor', 'Probe Vendor'),
  ('00000000-0000-4000-8000-0000000000a1', null, 'platform', 'the probe portal');
insert into public.artifacts (id, kind, account_id, person_id, author_kind, external_ref)
  values ('00000000-0000-4000-8000-0000000000a3', 'linkedin_note', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2', 'automation', 'rls-probe-person:li1');
select pg_temp.check((select public.real_data(a) from public.accounts a where id = '00000000-0000-4000-8000-0000000000a1'), 'n8n account is real data');
select pg_temp.check((select public.real_data(p) from public.people p where id = '00000000-0000-4000-8000-0000000000a2'), 'its person is real data');
select pg_temp.check((select public.real_data(x) from public.artifacts x where id = '00000000-0000-4000-8000-0000000000a3'), 'its artifact is real data');
select pg_temp.check((select bool_and(public.real_data(r)) from public.research_answers r where account_id = '00000000-0000-4000-8000-0000000000a1'), 'its research answers are real data');
select pg_temp.check((select not bool_or(public.real_data(a)) from public.accounts a where is_synthetic), 'seeded synthetic accounts are not real data');
select pg_temp.act_as('00000000-0000-4000-8000-000000000002'); -- campaigns + admin
select pg_temp.check((select count(*) from public.research_answers where question_key = 'incumbent_vendor' and account_id = '00000000-0000-4000-8000-0000000000a1') = 1, 'campaigns reads the incumbent vendor');
select pg_temp.act_as('00000000-0000-4000-8000-000000000001'); -- manager + admin
select pg_temp.check((select count(*) from public.research_answers where question_key = 'incumbent_vendor' and account_id = '00000000-0000-4000-8000-0000000000a1') = 1, 'manager reads the incumbent vendor');
select pg_temp.act_as('00000000-0000-4000-8000-000000000003'); -- content
select pg_temp.check((select count(*) from public.research_answers where question_key = 'incumbent_vendor') = 0, 'content cannot read the incumbent vendor');
select pg_temp.check((select count(*) from public.research_answers where account_id = '00000000-0000-4000-8000-0000000000a1') = 1, 'content still reads the other answers of the account');
do $$ begin
  insert into public.research_answers (account_id, campaign_id, question_key, value) values ('00000000-0000-4000-8000-0000000000a1', null, 'incumbent_vendor', 'x');
  raise exception 'FAIL: content wrote an incumbent vendor';
exception when insufficient_privilege then raise notice 'PASS: content cannot write the incumbent vendor';
end $$;
select pg_temp.act_as('00000000-0000-4000-8000-000000000004'); -- seller
select pg_temp.check((select count(*) from public.research_answers where question_key = 'incumbent_vendor') = 0, 'seller cannot read the incumbent vendor');
select pg_temp.act_as('00000000-0000-4000-8000-000000000006'); -- leadership
select pg_temp.check((select count(*) from public.research_answers where question_key = 'incumbent_vendor') = 0, 'leadership cannot read the incumbent vendor');
select pg_temp.reset_role();
delete from public.accounts where id = '00000000-0000-4000-8000-0000000000a1';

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
