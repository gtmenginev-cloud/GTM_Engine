-- LOCAL DEVELOPMENT ONLY. Never run against the hosted project.
-- Creates one synthetic user per role, with demo names (lib/demo/names.ts) (email + password sign-in, enabled only when NEXT_PUBLIC_DEV_LOGIN=true)
-- so roles, RLS and Home routing can be exercised without Google OAuth credentials. See DECISIONS D21.
-- Password for all: devpassword
do $$
declare
  u record;
begin
  if current_setting('server_version_num')::int < 150000 then raise exception 'unexpected server'; end if;
  for u in select * from (values
    ('00000000-0000-4000-8000-000000000001'::uuid, 'dev.manager@indexnine.com',    'Maya Iyer',    array['manager','admin']),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'dev.campaigns@indexnine.com',  'Arjun Mehta',  array['campaigns','admin']),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'dev.content@indexnine.com',    'Sara Pinto',    array['content']),
    ('00000000-0000-4000-8000-000000000004'::uuid, 'dev.seller@indexnine.com',     'Ravi Kumar',     array['seller']),
    ('00000000-0000-4000-8000-000000000005'::uuid, 'dev.seller2@indexnine.com',    'Kabir Shah', array['seller']),
    ('00000000-0000-4000-8000-000000000006'::uuid, 'dev.leadership@indexnine.com', 'Lena Ortiz', array['leadership'])
  ) as t(id, email, name, roles) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('devpassword', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name), now(), now(), '', '', '', '')
    on conflict (id) do nothing;
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now())
    on conflict do nothing;
    insert into public.user_roles (user_id, role) select u.id, r from unnest(u.roles) r on conflict do nothing;
    update public.profiles set is_synthetic = true where user_id = u.id;
  end loop;

  -- Give the two sellers some deals each, and make the campaigns user the owner of the demo campaigns.
  update public.deals d set owner_user_id = case when rn % 2 = 0 then '00000000-0000-4000-8000-000000000004'::uuid else '00000000-0000-4000-8000-000000000005'::uuid end
    from (select id, row_number() over (order by name) rn from public.deals) x where x.id = d.id;
  update public.campaigns set owner_user_id = '00000000-0000-4000-8000-000000000002' where owner_user_id is null;
  update public.offers set owner_user_id = '00000000-0000-4000-8000-000000000001' where owner_user_id is null;
  update public.accounts set owner_user_id = '00000000-0000-4000-8000-000000000004' where lifecycle = 'Current client' and owner_user_id is null;
end $$;
