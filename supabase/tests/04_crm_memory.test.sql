-- Phase 4: identities, consent, client memory (BR-050..055, T-SCH-05, T-MEM-02 at DB level), merge/revert, export
-- and erasure (T-PRIV-01), cross-tenant isolation. Context-builder leakage tests (T-MEM-01) are in Vitest.
begin;
create extension if not exists pgtap with schema extensions;
-- FKs are deferred (so workspace deletion can cascade); check them per statement here.
set constraints all immediate;
select plan(64);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', '{"ui_locale":"ja-JP"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated');

create temp table ids (k text primary key, v uuid);
create temp table d as select (date_trunc('week', now() at time zone 'Asia/Tokyo') + interval '8 days')::date as tue;
create function pg_temp.at(t text) returns timestamptz language sql stable as
  $$ select ((select tue from d) + t::time) at time zone 'Asia/Tokyo' $$;
create function pg_temp.id(key text) returns uuid language sql stable as $$ select v from ids where k = key $$;
grant all on ids, d to authenticated;

select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
           where oid in ('public.client_identities'::regclass, 'public.consent_records'::regclass,
                         'public.client_memory'::regclass, 'public.client_memory_restricted'::regclass,
                         'public.client_merge_events'::regclass, 'public.client_duplicate_dismissals'::regclass)),
          'RLS enabled and forced on Phase 4 tables');

set local role authenticated;

-- ===== B =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
insert into ids values ('wsB', public.create_workspace('Studio B', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo'));
insert into public.clients (workspace_id, full_name) values (pg_temp.id('wsB'), 'Cliente B');
insert into ids select 'clientB', id from public.clients;

-- ===== A =====
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into ids values ('wsA', public.create_workspace('Studio A', 'JP', 'ja-JP', 'JPY', 'Asia/Tokyo'));
insert into public.clients (workspace_id, full_name, email) values (pg_temp.id('wsA'), 'Tanaka Yui', 'yui@example.test');
insert into ids select 'yui', id from public.clients where full_name = 'Tanaka Yui';
insert into public.clients (workspace_id, full_name) values (pg_temp.id('wsA'), 'Tanaka Yui ');
insert into ids select 'yui2', id from public.clients where full_name = 'Tanaka Yui ';
insert into public.clients (workspace_id, full_name) values (pg_temp.id('wsA'), 'Sato Mika');
insert into ids select 'mika', id from public.clients where full_name = 'Sato Mika';
insert into public.services (workspace_id, name, price_minor, duration_minutes) values (pg_temp.id('wsA'), '{"ja-JP":"ジェル"}', 6000, 60);
insert into ids select 'svc', id from public.services where workspace_id = pg_temp.id('wsA');
insert into public.services (workspace_id, name, price_minor, duration_minutes) values (pg_temp.id('wsA'), '{"ja-JP":"ケア"}', 3000, 30);
insert into ids select 'svc2', id from public.services where workspace_id = pg_temp.id('wsA') and name->>'ja-JP' = 'ケア';
select lives_ok($$ select public.set_availability_rules(pg_temp.id('wsA'), '[{"weekday":2,"start_time":"09:00","end_time":"20:00"}]') $$, 'hours');

-- ===== duplicates (BR-050: suggestions only) =====
select is((select count(*)::int from public.find_client_duplicates(pg_temp.id('wsA'))
            where (client_a, client_b) in ((least(pg_temp.id('yui'), pg_temp.id('yui2')), greatest(pg_temp.id('yui'), pg_temp.id('yui2'))))),
          1, 'similar names suggested as duplicates');
select is((select count(*)::int from public.clients where workspace_id = pg_temp.id('wsA') and deleted_at is null), 3,
          'nothing merged automatically');
insert into public.client_duplicate_dismissals (workspace_id, client_a, client_b)
  values (pg_temp.id('wsA'), least(pg_temp.id('yui'), pg_temp.id('mika')), greatest(pg_temp.id('yui'), pg_temp.id('mika')));
select is((select count(*)::int from public.find_client_duplicates(pg_temp.id('wsA'))
            where pg_temp.id('mika') in (client_a, client_b)), 0, 'dismissed pair hidden');

-- ===== identities =====
select lives_ok($$ insert into public.client_identities (workspace_id, client_id, channel, external_user_id, verification_status)
  values (pg_temp.id('wsA'), pg_temp.id('yui2'), 'line', 'U123', 'professional_verified') $$, 'manual identity linked');
insert into ids select 'ident', id from public.client_identities where external_user_id = 'U123';
select throws_ok($$ insert into public.client_identities (workspace_id, client_id, channel, external_user_id, verification_status)
  values (pg_temp.id('wsA'), pg_temp.id('yui'), 'instagram', 'yui.nails', 'channel_verified') $$,
  '42501', null, 'users cannot mark an identity as channel_verified');
select throws_ok($$ insert into public.client_identities (workspace_id, client_id, channel, external_user_id)
  values (pg_temp.id('wsA'), pg_temp.id('yui'), 'line', 'U123') $$, '23505', null, 'one client per channel account');
select throws_ok($$ insert into public.client_identities (workspace_id, client_id, channel, external_user_id)
  values (pg_temp.id('wsA'), pg_temp.id('clientB'), 'line', 'U999') $$, '23503', null, 'cannot link a client of another workspace');

-- ===== consent =====
select lives_ok($$ select public.record_consent(pg_temp.id('yui'), 'ai_processing', true, 'paper form') $$, 'consent recorded');
select is(public.has_consent(pg_temp.id('wsA'), pg_temp.id('yui'), 'ai_processing'), true, 'current consent granted');
select lives_ok($$ select public.record_consent(pg_temp.id('yui'), 'ai_processing', false) $$, 'consent withdrawn');
select is(public.has_consent(pg_temp.id('wsA'), pg_temp.id('yui'), 'ai_processing'), false, 'latest decision wins');
select is((select count(*)::int from public.consent_records where client_id = pg_temp.id('yui')), 2, 'history kept (append-only)');
select throws_ok($$ insert into public.consent_records (workspace_id, client_id, purpose, granted, source)
  values (pg_temp.id('wsA'), pg_temp.id('yui'), 'sensitive_data', true, 'form') $$, '42501', null, 'no direct inserts');
reset role;
select throws_ok($$ update public.consent_records set granted = true $$, '42501', null, 'consent history cannot be edited');
set local role authenticated;

-- ===== memory =====
select lives_ok($$ select public.save_client_memory(pg_temp.id('yui'), null, 'shape_preference', 'personalization',
  'Almond', 'Prefers almond shape') $$, 'preference saved');
select lives_ok($$ select public.save_client_memory(pg_temp.id('yui'), null, 'administrative_note', 'private',
  'Private', 'Owes 1000 yen') $$, 'private note saved');
select throws_ok($$ select public.save_client_memory(pg_temp.id('yui'), null, 'product_restriction', 'restricted',
  'Allergy', 'Allergic to HEMA') $$, 'P0001', null, 'restricted memory needs sensitive_data consent (D-10)');
select lives_ok($$ select public.record_consent(pg_temp.id('yui'), 'sensitive_data', true) $$, 'sensitive consent');
insert into ids select 'restricted', (public.save_client_memory(pg_temp.id('yui'), null, 'product_restriction', 'restricted',
  'Allergy', 'Allergic to HEMA')).id;
select is((select content from public.client_memory where id = pg_temp.id('restricted')), null,
          'restricted text not in the readable table (T-MEM-02)');
select throws_ok($$ select * from public.client_memory_restricted $$, '42501', null, 'restricted table not readable');
select is(public.reveal_restricted_memory(pg_temp.id('restricted')), 'Allergic to HEMA', 'owner can reveal');
reset role;
select is((select count(*)::int from public.audit_logs where action = 'client_memory.restricted_revealed' and target_id = pg_temp.id('restricted')), 1, 'reveal audited');
set local role authenticated;
select throws_ok($$ select public.save_client_memory(pg_temp.id('yui'), null, 'operational_instruction', 'operational',
  'Bad rule', 'x', '{"schemaVersion":1,"type":"teleport"}') $$, '23514', null, 'unknown operational rule rejected');
select throws_ok($$ insert into public.client_memory (workspace_id, client_id, category, visibility, source, approval_status, title, content)
  values (pg_temp.id('wsA'), pg_temp.id('yui'), 'other', 'personalization', 'professional', 'approved', 't', 'c') $$,
  '42501', null, 'no direct writes to memory');

-- AI suggestions (inserted as the backend would, then reviewed by the professional)
reset role;
select throws_ok($$ insert into public.client_memory (workspace_id, client_id, category, visibility, source, approval_status, title, content)
  values (pg_temp.id('wsA'), pg_temp.id('yui'), 'other', 'private', 'ai_suggestion', 'pending', 't', 'c') $$,
  '23514', null, 'AI cannot create private memory (BR-052)');
select throws_ok($$ insert into public.client_memory (workspace_id, client_id, category, visibility, source, approval_status, title, content)
  values (pg_temp.id('wsA'), pg_temp.id('yui'), 'color_preference', 'personalization', 'ai_suggestion', 'approved', 't', 'c') $$,
  '23514', null, 'AI cannot approve its own suggestion (BR-053)');
insert into public.client_memory (workspace_id, client_id, category, visibility, source, approval_status, title, content, confidence)
  values (pg_temp.id('wsA'), pg_temp.id('yui'), 'color_preference', 'personalization', 'ai_suggestion', 'pending', 'Nude', 'Likes nude', 0.8);
insert into ids select 'suggestion', id from public.client_memory where title = 'Nude';
set local role authenticated;
select is((public.review_client_memory(pg_temp.id('suggestion'), true, null, 'Likes nude tones')).approval_status::text,
          'approved', 'professional approves suggestion');
select is((select content from public.client_memory where id = pg_temp.id('suggestion')), 'Likes nude tones', 'edited on approval');
select throws_ok($$ select public.review_client_memory(pg_temp.id('suggestion'), false) $$, 'P0001', null, 'only pending can be reviewed');

-- ===== operational rules → scheduling (T-SCH-05, BR-054) =====
insert into ids select 'base', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('mika'), array[pg_temp.id('svc')], '{}',
  pg_temp.at('09:00'), 'k-base-0001')).id;
select is((select total_duration_minutes from public.appointments where id = pg_temp.id('base')), 60, 'baseline 60 min');
select lives_ok($$ select public.save_client_memory(pg_temp.id('mika'), null, 'operational_instruction', 'operational',
  'Extra time', 'Needs 20 more minutes for gel', jsonb_build_object('schemaVersion', 1, 'type', 'additional_appointment_duration',
  'minutes', 20, 'appliesTo', jsonb_build_object('serviceIds', jsonb_build_array(pg_temp.id('svc'))))) $$, 'rule saved');
insert into ids select 'ruled', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('mika'), array[pg_temp.id('svc')], '{}',
  pg_temp.at('11:00'), 'k-rule-0001')).id;
select is((select total_duration_minutes from public.appointments where id = pg_temp.id('ruled')), 80, 'T-SCH-05: +20 min applied');
select is((select end_at from public.appointments where id = pg_temp.id('ruled')), pg_temp.at('12:20'), 'slot 20 min longer');
insert into ids select 'other', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('mika'), array[pg_temp.id('svc2')], '{}',
  pg_temp.at('13:00'), 'k-rule-0002')).id;
select is((select total_duration_minutes from public.appointments where id = pg_temp.id('other')), 30, 'rule limited to listed services');
select lives_ok($$ select public.save_client_memory(pg_temp.id('mika'), null, 'operational_instruction', 'operational',
  'Approve first', 'Complex art', '{"schemaVersion":1,"type":"requires_manual_approval"}') $$, 'manual approval rule');
select is((select status::text from public.book_appointment(pg_temp.id('wsA'), pg_temp.id('mika'), array[pg_temp.id('svc2')], '{}',
  pg_temp.at('15:00'), 'k-rule-0003')), 'confirmed', 'professional bookings stay confirmed');
reset role;
select is((select status::text from public._book_appointment(pg_temp.id('wsA'), pg_temp.id('mika'), array[pg_temp.id('svc2')], '{}',
  pg_temp.at('16:00'), 'confirmed', 'ai', 'k-rule-0004', null, false, 'ai', null, null)), 'pending_approval',
  'AI booking forced to pending_approval by the rule');
set local role authenticated;

-- ===== merge / revert (BR-051) =====
insert into ids select 'apptYui2', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('yui2'), array[pg_temp.id('svc2')], '{}',
  pg_temp.at('17:00'), 'k-yui2-0001')).id;
insert into ids select 'merge', (public.merge_clients(pg_temp.id('yui2'), pg_temp.id('yui'))).id;
select is((select client_id from public.appointments where id = pg_temp.id('apptYui2')), pg_temp.id('yui'), 'appointments moved');
select is((select client_id from public.client_identities where id = pg_temp.id('ident')), pg_temp.id('yui'), 'identities moved');
select ok((select deleted_at is not null and merged_into_client_id = pg_temp.id('yui') from public.clients where id = pg_temp.id('yui2')),
          'source soft-deleted and pointing to the target');
select throws_ok($$ select public.merge_clients(pg_temp.id('yui2'), pg_temp.id('yui')) $$, 'P0001', null, 'cannot merge twice');
select lives_ok($$ select public.revert_client_merge(pg_temp.id('merge')) $$, 'merge reverted');
select is((select client_id from public.appointments where id = pg_temp.id('apptYui2')), pg_temp.id('yui2'), 'appointment back');
select is((select client_id from public.client_identities where id = pg_temp.id('ident')), pg_temp.id('yui2'), 'identity back');
select is((select count(*)::int from public.consent_records where client_id = pg_temp.id('yui')), 3, 'target consents untouched');
select throws_ok($$ select public.revert_client_merge(pg_temp.id('merge')) $$, 'P0001', null, 'revert only once');

-- ===== export / erasure (T-PRIV-01) =====
create temp table export as select public.export_client_data(pg_temp.id('yui')) as j;
grant select on export to authenticated;
select is((select jsonb_array_length(j -> 'memory') from export), 4, 'export has every memory (incl. private/restricted)');
select ok((select (j -> 'memory')::text like '%Allergic to HEMA%' and (j -> 'memory')::text like '%Owes 1000 yen%' from export),
          'export includes private and restricted text');
select is((select jsonb_array_length(j -> 'consents') from export), 3, 'export has consent history');
select throws_ok($$ select public.erase_client(pg_temp.id('mika')) $$, 'P0001', null, 'cannot erase a client with upcoming appointments');
select lives_ok($$ select public.erase_client(pg_temp.id('yui')) $$, 'client without appointments erased');
reset role;
select ok((select full_name = '—' and email is null and deleted_at is not null from public.clients where id = pg_temp.id('yui')),
          'client with merge history anonymised, not kept');
select is((select count(*)::int from public.client_memory where client_id = pg_temp.id('yui')), 0, 'memory deleted');
select is((select count(*)::int from public.client_memory_restricted r join public.client_memory m on m.id = r.memory_id
            where m.client_id = pg_temp.id('yui')), 0, 'restricted text deleted');
select is((select count(*)::int from public.consent_records where client_id = pg_temp.id('yui')), 0, 'consents deleted');
set local role authenticated;

-- ===== B isolation =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.client_memory), 0, 'B sees no memory of A');
select is((select count(*)::int from public.client_identities), 0, 'B sees no identities of A');
select is((select count(*)::int from public.consent_records), 0, 'B sees no consents of A');
select is((select count(*)::int from public.find_client_duplicates(pg_temp.id('wsA'))), 0, 'B gets no duplicates of A');
select throws_ok($$ select public.reveal_restricted_memory(pg_temp.id('restricted')) $$, 'P0002', null, 'B cannot reveal A memory');
select throws_ok($$ select public.export_client_data(pg_temp.id('mika')) $$, 'P0002', null, 'B cannot export A clients');
select throws_ok($$ select public.merge_clients(pg_temp.id('mika'), pg_temp.id('yui2')) $$, 'P0002', null, 'B cannot merge A clients');

select * from finish();
rollback;
