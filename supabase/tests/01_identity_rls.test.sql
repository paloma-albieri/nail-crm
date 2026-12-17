-- Cross-tenant isolation tests for identity and workspace tables (T-TEN-01).
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- ---- fixtures (as superuser) ----
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', '{"ui_locale":"ja-JP","display_name":"Ana"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated');

insert into public.workspaces (id, name, slug, country_code, locale, currency, timezone) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Studio A', 'studio-a', 'JP', 'ja-JP', 'JPY', 'Asia/Tokyo'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Studio B', 'studio-b', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo');
insert into public.workspace_members (workspace_id, user_id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222');
select public.write_audit_log('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'system', null, 'test.event_a', null, null, '{}');
select public.write_audit_log('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'system', null, 'test.event_b', null, null, '{}');

-- ---- trigger: profile bootstrap ----
select is((select ui_locale from public.profiles where user_id = '11111111-1111-1111-1111-111111111111'), 'ja-JP', 'profile created with ui_locale from metadata');
select is((select display_name from public.profiles where user_id = '11111111-1111-1111-1111-111111111111'), 'Ana', 'profile display_name from metadata');
select is((select ui_locale from public.profiles where user_id = '22222222-2222-2222-2222-222222222222'), 'pt-BR', 'second profile created');

-- ---- RLS enabled & forced on every table ----
select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
           where oid in ('public.profiles'::regclass, 'public.workspaces'::regclass, 'public.workspace_members'::regclass,
                         'public.legal_documents'::regclass, 'public.legal_acceptances'::regclass, 'public.audit_logs'::regclass)),
          'RLS enabled and forced on identity tables');

-- ---- act as user A ----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select is((select count(*)::int from public.profiles), 1, 'A sees exactly one profile');
select is((select user_id from public.profiles), '11111111-1111-1111-1111-111111111111'::uuid, 'A sees only own profile');
select is((select count(*)::int from public.workspaces), 1, 'A sees exactly one workspace');
select is((select id from public.workspaces), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'A sees only workspace A');
select is((select count(*)::int from public.workspace_members), 1, 'A sees only memberships of workspace A');
select is((select count(*)::int from public.audit_logs where workspace_id is not null), 1, 'A sees only audit logs of workspace A');
select is((select count(*)::int from public.audit_logs where action = 'test.event_b'), 0, 'A cannot see workspace B audit log');
select ok(public.is_workspace_member('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 'A is member of A');
select ok(not public.is_workspace_member('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 'A is not member of B');

-- updates on other tenant affect zero rows
update public.workspaces set name = 'hacked' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
update public.profiles set display_name = 'hacked' where user_id = '22222222-2222-2222-2222-222222222222';

-- forbidden writes
select throws_ok($$ insert into public.workspaces (name, slug, country_code, locale, currency, timezone)
                    values ('X', 'x-ws', 'JP', 'ja-JP', 'JPY', 'Asia/Tokyo') $$, '42501', null, 'A cannot insert workspaces directly');
select throws_ok($$ insert into public.workspace_members (workspace_id, user_id)
                    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '11111111-1111-1111-1111-111111111111') $$, '42501', null, 'A cannot add herself to workspace B');
select throws_ok($$ update public.profiles set platform_role = 'platform_admin' where user_id = '11111111-1111-1111-1111-111111111111' $$, '42501', null, 'A cannot escalate to platform_admin');
select throws_ok($$ update public.workspaces set currency = 'BRL' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' $$, '42501', null, 'A cannot change workspace currency');
select throws_ok($$ delete from public.workspaces where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' $$, '42501', null, 'A cannot delete workspaces');
select throws_ok($$ insert into public.audit_logs (actor_type, action) values ('user', 'forged.entry') $$, '42501', null, 'A cannot forge audit logs');
select throws_ok($$ select public.write_audit_log(null, 'user', null, 'forged.entry', null, null, '{}') $$, '42501', null, 'A cannot call write_audit_log');

-- allowed write on own data
update public.profiles set display_name = 'Ana M.' where user_id = '11111111-1111-1111-1111-111111111111';
select is((select display_name from public.profiles), 'Ana M.', 'A can update own display_name');
update public.workspaces set name = 'Studio A2' where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select is((select name from public.workspaces), 'Studio A2', 'Owner can rename own workspace');

-- ---- act as user B ----
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select name from public.workspaces), 'Studio B', 'B workspace not modified by A');
select is((select display_name from public.profiles), null, 'B profile not modified by A');
select is((select count(*)::int from public.workspaces where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 0, 'B cannot see workspace A');

-- ---- anon ----
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select count(*)::int from public.legal_documents) >= 0, true, 'anon can read legal documents');
select throws_ok($$ select count(*) from public.workspaces $$, '42501', null, 'anon cannot read workspaces');
select throws_ok($$ select count(*) from public.profiles $$, '42501', null, 'anon cannot read profiles');

-- ---- append-only & validation (superuser) ----
reset role;
select throws_ok($$ update public.audit_logs set action = 'changed' $$, '42501', null, 'audit_logs is append-only');
select throws_ok($$ insert into public.workspaces (name, slug, country_code, locale, currency, timezone)
                    values ('Bad TZ', 'bad-tz', 'JP', 'ja-JP', 'JPY', 'Mars/Olympus') $$, '23514', null, 'invalid timezone rejected');

select * from finish();
rollback;
