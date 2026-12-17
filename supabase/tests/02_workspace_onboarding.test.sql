-- Phase 2: workspace creation, business settings, working hours, onboarding and account deletion.
-- Cross-tenant isolation for every new tenant table (T-TEN-01/02), onboarding resume, deletion flow.
begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', '{"ui_locale":"ja-JP"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated');

select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
           where oid in ('public.business_settings'::regclass, 'public.availability_rules'::regclass,
                         'public.onboarding_progress'::regclass, 'public.privacy_requests'::regclass)),
          'RLS enabled and forced on Phase 2 tables');

set local role authenticated;

-- ===== user A creates a workspace =====
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select lives_ok($$ select public.create_workspace('Studio A', 'JP', 'ja-JP', 'JPY', 'Asia/Tokyo', 'Nail art') $$, 'A creates a workspace');
select is((select count(*)::int from public.workspaces), 1, 'A sees her new workspace');
select is((select status::text from public.workspaces), 'onboarding', 'new workspace starts in onboarding');
select is((select role::text from public.workspace_members where user_id = '11111111-1111-1111-1111-111111111111'), 'workspace_owner', 'A is owner');
select is((select description from public.business_settings), 'Nail art', 'business_settings created with description');
select is((select slot_granularity_minutes from public.business_settings), 15, 'business_settings defaults applied');
select is((select current_step::text from public.onboarding_progress), 'regional_settings', 'onboarding resumes at step 3');
select is((select completed_steps::text[] from public.onboarding_progress), array['personal_info', 'business_info'], 'steps 1-2 completed');
select throws_ok($$ select public.create_workspace('Second', 'JP', 'ja-JP', 'JPY', 'Asia/Tokyo') $$, 'P0001', null, 'MVP limit: one workspace per professional');
select throws_ok($$ select public.create_workspace('Bad', 'US', 'ja-JP', 'JPY', 'Asia/Tokyo') $$, null, null, 'invalid country rejected');
select is((select count(*)::int from public.audit_logs where action = 'workspace.created'), 1, 'workspace creation audited');

-- direct writes are not allowed
select throws_ok($$ insert into public.business_settings (workspace_id) values (gen_random_uuid()) $$, '42501', null, 'no direct insert into business_settings');
select throws_ok($$ insert into public.availability_rules (workspace_id, weekday, start_time, end_time)
                    select id, 1, '09:00', '18:00' from public.workspaces $$, '42501', null, 'no direct insert into availability_rules');
select throws_ok($$ update public.onboarding_progress set completed_steps = '{}' $$, '42501', null, 'no direct update of onboarding_progress');
select throws_ok($$ update public.business_settings set version = 99 $$, '42501', null, 'version is not user-writable');

-- business settings update + optimistic version + audit
update public.business_settings set min_lead_minutes = 60, auto_confirm = true;
select is((select version from public.business_settings), 2, 'version bumped on update');
select is((select metadata -> 'changed' from public.audit_logs where action = 'business_settings.updated'),
          '["auto_confirm", "min_lead_minutes"]'::jsonb, 'update audited with changed column names only');
select throws_ok($$ update public.business_settings set slot_granularity_minutes = 7 $$, '23514', null, 'invalid granularity rejected');
select throws_ok($$ update public.business_settings set cancellation_policy = '{"min_notice_hours": 500}' $$, '23514', null, 'invalid cancellation policy rejected');

-- onboarding: cannot skip required steps; working hours need rules
select throws_ok($$ select public.complete_onboarding_step((select id from public.workspaces), 'regional_settings', true) $$, '22023', null, 'required step cannot be skipped');
select throws_ok($$ select public.complete_onboarding_step((select id from public.workspaces), 'working_hours') $$, '23514', null, 'working_hours requires rules');
select is((select (public.complete_onboarding_step((select id from public.workspaces), 'regional_settings')).current_step::text), 'services', 'step 3 completed, next is services');
select is((select (public.complete_onboarding_step((select id from public.workspaces), 'services', true)).current_step::text), 'working_hours', 'services skipped, next is working_hours');

-- working hours
select is(public.set_availability_rules((select id from public.workspaces),
  '[{"weekday":1,"start_time":"09:00","end_time":"12:00"},{"weekday":1,"start_time":"13:00","end_time":"18:00"}]'), 2, 'A sets two intervals on Monday');
select throws_ok($$ select public.set_availability_rules((select id from public.workspaces),
  '[{"weekday":2,"start_time":"09:00","end_time":"12:00"},{"weekday":2,"start_time":"11:00","end_time":"18:00"}]') $$,
  '23P01', null, 'overlapping intervals rejected by the database');
select is((select count(*)::int from public.availability_rules), 2, 'failed replace keeps previous rules (atomic)');
select throws_ok($$ select public.set_availability_rules((select id from public.workspaces),
  '[{"weekday":3,"start_time":"18:00","end_time":"09:00"}]') $$, '23514', null, 'end before start rejected');
select is((select (public.complete_onboarding_step((select id from public.workspaces), 'working_hours')).current_step::text), 'appointment_rules', 'working_hours completed');
select is((select count(*)::int from public.audit_logs where action like 'onboarding.%'), 3, 'onboarding steps audited');

-- ===== user B: isolation =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.workspaces), 0, 'B sees no workspace before creating one');
select is((select count(*)::int from public.business_settings), 0, 'B cannot read A business_settings');
select is((select count(*)::int from public.availability_rules), 0, 'B cannot read A availability_rules');
select is((select count(*)::int from public.onboarding_progress), 0, 'B cannot read A onboarding_progress');
select is((select count(*)::int from public.audit_logs where workspace_id is not null), 0, 'B cannot read A audit logs');
select throws_ok($$ select public.set_availability_rules((select workspace_id from public.workspace_members limit 1), '[]') $$, '42501', null, 'B cannot replace rules (no visible workspace)');
select throws_ok(format($$ select public.set_availability_rules(%L, '[]') $$, (select null::uuid)), '42501', null, 'null workspace rejected');
select lives_ok($$ select public.create_workspace('Studio B', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo') $$, 'B creates her own workspace');
select is((select count(*)::int from public.workspaces), 1, 'B sees only her workspace');
select is((select country_code::text from public.workspaces), 'BR', 'B workspace is hers');

-- B tries A's workspace id explicitly (taken as superuser below)
reset role;
create temp table a_ws as select id from public.workspaces where name = 'Studio A';
grant select on a_ws to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select throws_ok($$ select public.set_availability_rules((select id from a_ws), '[]') $$, '42501', null, 'B cannot replace A working hours');
select throws_ok($$ select public.complete_onboarding_step((select id from a_ws), 'appointment_rules') $$, '42501', null, 'B cannot complete A onboarding steps');
update public.business_settings set auto_confirm = false where workspace_id = (select id from a_ws);
update public.workspaces set name = 'hacked' where id = (select id from a_ws);

-- ===== account deletion (A) =====
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select is((select name from public.workspaces), 'Studio A', 'A workspace untouched by B');
select is((select auto_confirm from public.business_settings), true, 'A settings untouched by B');
select lives_ok($$ select public.request_account_deletion() $$, 'A requests account deletion');
select is((select status::text from public.workspaces), 'pending_deletion', 'workspace is pending_deletion');
select ok((select due_at between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour' from public.privacy_requests), 'grace period is 30 days');
select throws_ok($$ select public.request_account_deletion() $$, '23505', null, 'only one open deletion request');
update public.business_settings set auto_confirm = false;
select is((select auto_confirm from public.business_settings), true, 'workspace is read-only during grace period');
select throws_ok($$ select public.set_availability_rules((select id from public.workspaces), '[]') $$, '42501', null, 'working hours read-only during grace period');
select lives_ok($$ select public.cancel_account_deletion() $$, 'A cancels deletion');
select is((select status::text from public.workspaces), 'onboarding', 'previous status restored');

-- B requests deletion; purge after due date (service role only)
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select lives_ok($$ select public.request_account_deletion() $$, 'B requests account deletion');
select throws_ok($$ select public.purge_due_account_deletions() $$, '42501', null, 'authenticated cannot purge');
reset role;
select is(public.purge_due_account_deletions(), 0, 'nothing purged before due date');
update public.privacy_requests set due_at = now() - interval '1 minute' where user_id = '22222222-2222-2222-2222-222222222222';
select is(public.purge_due_account_deletions(), 1, 'due deletion purged');
select is((select count(*)::int from auth.users where id = '22222222-2222-2222-2222-222222222222'), 0, 'B auth user deleted');
select is((select count(*)::int from public.workspaces where name = 'Studio B'), 0, 'B workspace hard-deleted');
select is((select count(*)::int from public.workspaces where name = 'Studio A'), 1, 'A workspace kept');

select * from finish();
rollback;
