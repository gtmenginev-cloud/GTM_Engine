-- KPI events for the funnel (D28). Meetings and qualified outcomes come from the CRM:
--   meeting booked  = a meeting activity on an account that a campaign contacted
--   qualified outcome = a deal created (stage "Qualified meeting", SQL) on such an account
create or replace function app.campaign_for_account(p_account uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select campaign_id from public.campaign_accounts where account_id = p_account and status = 'contacted' order by updated_at desc limit 1
$$;

create or replace function app.on_activity_kpi() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if new.kind = 'meeting' then
    c := app.campaign_for_account(new.account_id);
    if c is not null then
      insert into public.events (actor, kind, ref_table, ref_id, data) values ('system', 'kpi.meeting', 'accounts', new.account_id, jsonb_build_object('campaign_id', c));
      update public.accounts set lifecycle = 'Engaged' where id = new.account_id and lifecycle = 'Target';
    end if;
  end if;
  return new;
end $$;
create trigger activity_kpi after insert on public.activities for each row execute function app.on_activity_kpi();

create or replace function app.on_deal_kpi() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  c := coalesce(new.campaign_id, app.campaign_for_account(new.account_id));
  if c is not null then
    insert into public.events (actor, kind, ref_table, ref_id, data) values ('system', 'kpi.qualified_outcome', 'deals', new.id, jsonb_build_object('campaign_id', c, 'account_id', new.account_id));
    update public.accounts set lifecycle = 'Open opportunity' where id = new.account_id and lifecycle in ('Target','Engaged');
  end if;
  return new;
end $$;
create trigger deal_kpi after insert on public.deals for each row execute function app.on_deal_kpi();
