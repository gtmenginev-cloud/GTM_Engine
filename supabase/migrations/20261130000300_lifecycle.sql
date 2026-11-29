-- Lifecycle rules. DATA_MODEL.md "Lifecycle rules".
-- Rules that need external data (re-enrichment shows new employer) live in worker jobs; the rest are here.

-- Deal Won -> account Current client, client lock, stop enrollments for its people.
-- Deal Lost -> account Lost (back to Target after cooling-off: app.recompute_lifecycles()).
create or replace function app.on_deal_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.stage is distinct from old.stage then
    if new.stage = 'Won' then
      update public.accounts set lifecycle = 'Current client' where id = new.account_id;
      insert into public.account_locks (account_id, lock_type, held_by)
        values (new.account_id, 'client', coalesce(new.owner_user_id::text, 'system'))
        on conflict (account_id) do update set lock_type = 'client', held_by = excluded.held_by, until = null;
      update public.sequence_enrollments se set status = 'stopped'
        from public.people p where p.id = se.person_id and p.account_id = new.account_id and se.status in ('active','queued','paused');
    elsif new.stage = 'Lost' then
      update public.accounts set lifecycle = 'Lost', lost_at = now()
        where id = new.account_id and lifecycle not in ('Current client');
    else
      update public.accounts set lifecycle = 'Open opportunity'
        where id = new.account_id and lifecycle in ('Target','Engaged','Lost');
    end if;
    insert into public.events (actor, kind, ref_table, ref_id, data)
      values (coalesce(auth.uid()::text, 'system'), 'deal.stage_changed', 'deals', new.id,
              jsonb_build_object('from', old.stage, 'to', new.stage, 'account_id', new.account_id));
  end if;
  return new;
end $$;

create trigger deal_stage_lifecycle after update of stage on public.deals
  for each row execute function app.on_deal_stage();

-- Past client = billing stopped: billed before, but nothing in the most recent billing period.
-- Lost -> Target after the cooling-off period. Run by the worker daily (job kind 'lifecycle.recompute').
create or replace function app.recompute_lifecycles(cooling_off_days int default 180)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare latest date; past int := 0; back int := 0;
begin
  select max(period) into latest from public.billing_records;
  if latest is not null then
    with stopped as (
      select a.id from public.accounts a
      where a.lifecycle = 'Current client'
        and exists (select 1 from public.billing_records b where b.account_id = a.id and b.period < latest)
        and not exists (select 1 from public.billing_records b where b.account_id = a.id and b.period = latest)
    )
    update public.accounts a set lifecycle = 'Past client' from stopped where a.id = stopped.id;
    get diagnostics past = row_count;
    update public.account_locks l set lock_type = 'none'
      from public.accounts a where a.id = l.account_id and a.lifecycle = 'Past client' and l.lock_type = 'client';
  end if;
  update public.accounts set lifecycle = 'Target', lost_at = null
    where lifecycle = 'Lost' and lost_at < now() - make_interval(days => cooling_off_days);
  get diagnostics back = row_count;
  insert into public.events (actor, kind, data)
    values ('system', 'lifecycle.recomputed', jsonb_build_object('past_client', past, 'lost_to_target', back));
  return jsonb_build_object('past_client', past, 'lost_to_target', back);
end $$;

-- Reply classification side effects (Interested -> Engaged; unsubscribe/not interested/bounce -> suppression;
-- ooo -> pause until return date). Fires when classification is set.
create or replace function app.on_reply_classified() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if new.classification is null or (tg_op = 'UPDATE' and new.classification is not distinct from old.classification) then
    return new;
  end if;
  select tc.to_email, ar.account_id, ar.person_id into t
    from public.touches tc join public.artifacts ar on ar.id = tc.artifact_id where tc.id = new.touch_id;

  if new.classification = 'interested' then
    update public.accounts set lifecycle = 'Engaged' where id = t.account_id and lifecycle in ('Target','Lost');
  elsif new.classification = 'unsubscribe' then
    insert into public.suppressions (email, reason, until) values (lower(t.to_email), 'unsubscribe', null);
    update public.sequence_enrollments set status = 'stopped' where person_id = t.person_id and status in ('active','queued','paused');
  elsif new.classification = 'not_interested' then
    insert into public.suppressions (email, reason, until) values (lower(t.to_email), 'not_interested', now() + interval '6 months');
    update public.sequence_enrollments set status = 'stopped' where person_id = t.person_id and status in ('active','queued','paused');
  elsif new.classification = 'bounce' then
    insert into public.suppressions (email, reason, until) values (lower(t.to_email), 'bounce', null);
    update public.people set email_status = 'invalid', status = 'bounced' where id = t.person_id;
    update public.touches set status = 'bounced' where id = new.touch_id;
  elsif new.classification = 'ooo' then
    update public.sequence_enrollments set status = 'paused', paused_until = coalesce(new.return_date::timestamptz, now() + interval '7 days')
      where person_id = t.person_id and status = 'active';
  end if;

  insert into public.events (actor, kind, ref_table, ref_id, data)
    values ('system', 'reply.classified', 'replies', new.id,
            jsonb_build_object('classification', new.classification, 'account_id', t.account_id, 'person_id', t.person_id));
  return new;
end $$;

create trigger reply_classified after insert or update of classification on public.replies
  for each row execute function app.on_reply_classified();
