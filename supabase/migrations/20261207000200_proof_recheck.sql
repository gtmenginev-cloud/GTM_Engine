-- Proof item edited while drafts cite it -> those drafts return to guard check (GUARDRAILS edge case).
create or replace function app.on_proof_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ids uuid[];
begin
  if (new.status, new.result_text, new.metric, new.naming, new.expires_at, new.anon_descriptor)
     is not distinct from (old.status, old.result_text, old.metric, old.naming, old.expires_at, old.anon_descriptor) then
    return new;
  end if;
  select array_agg(distinct a.id) into ids
    from public.citations c
    join public.artifact_versions v on v.id = c.artifact_version_id
    join public.artifacts a on a.id = v.artifact_id and a.current_version = v.version
   where c.proof_item_id = new.id and a.status in ('draft','pending_approval','approved');
  if ids is not null then
    insert into public.jobs (kind, payload, idempotency_key)
      values ('guards.recheck', jsonb_build_object('artifactIds', to_jsonb(ids), 'proofItemId', new.id), 'recheck:' || new.id || ':' || extract(epoch from now()));
  end if;
  insert into public.events (actor, kind, ref_table, ref_id, data)
    values (coalesce(auth.uid()::text, 'system'), 'proof.changed', 'proof_items', new.id,
            jsonb_build_object('code', new.code, 'status', new.status, 'drafts_rechecked', coalesce(array_length(ids, 1), 0)));
  return new;
end $$;
create trigger proof_changed after update on public.proof_items for each row execute function app.on_proof_changed();
