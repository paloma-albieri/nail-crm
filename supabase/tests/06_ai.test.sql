-- Phase 6: AI settings versions, knowledge base, turn jobs, runs, AI writes (reply, booking, cancel, memory),
-- takeover, approvals, usage metering and cross-tenant isolation (T-AI-* at DB level).
begin;
create extension if not exists pgtap with schema extensions;
set constraints all immediate;
select plan(67);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated');

create temp table ids (k text primary key, v uuid);
create function pg_temp.id(key text) returns uuid language sql stable as $$ select v from ids where k = key $$;
grant all on ids to authenticated, service_role;

select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
           where oid in ('public.ai_setting_versions'::regclass, 'public.ai_settings'::regclass,
                         'public.knowledge_entries'::regclass, 'public.ai_runs'::regclass, 'public.ai_actions'::regclass,
                         'public.approval_requests'::regclass, 'public.usage_events'::regclass,
                         'public.ai_turn_jobs'::regclass)),
          'RLS enabled and forced on Phase 6 tables');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
insert into ids values ('wsB', public.create_workspace('Studio B', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo'));
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into ids values ('wsA', public.create_workspace('Studio A', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo'));
select lives_ok($$ select public.set_availability_rules(pg_temp.id('wsA'),
  '[{"weekday":0,"start_time":"06:00","end_time":"22:00"},{"weekday":1,"start_time":"06:00","end_time":"22:00"},
    {"weekday":2,"start_time":"06:00","end_time":"22:00"},{"weekday":3,"start_time":"06:00","end_time":"22:00"},
    {"weekday":4,"start_time":"06:00","end_time":"22:00"},{"weekday":5,"start_time":"06:00","end_time":"22:00"},
    {"weekday":6,"start_time":"06:00","end_time":"22:00"}]') $$, 'hours set');
insert into public.services (workspace_id, name, price_minor, duration_minutes)
values (pg_temp.id('wsA'), '{"pt-BR":"Gel"}', 12000, 60);
insert into ids select 'svc', id from public.services where workspace_id = pg_temp.id('wsA');

-- ===== settings versions =====
select is((select autonomy_mode::text from public.save_ai_settings_draft(pg_temp.id('wsA'), '{"assistantName":"Lia"}')),
          'disabled', 'first draft defaults to disabled');
select is((select assistant_name from public.save_ai_settings_draft(pg_temp.id('wsA'),
             '{"autonomyMode":"autonomous","permissions":{"create_appointment":"allowed"}}')),
          'Lia', 'draft updated in place (fields kept)');
select is((select count(*)::int from public.ai_setting_versions where workspace_id = pg_temp.id('wsA')), 1, 'one draft row');
select throws_ok($$ select public.save_ai_settings_draft(pg_temp.id('wsA'), '{"permissions":{"create_appointment":"always"}}') $$,
                 '23514', null, 'invalid permission value refused');
select throws_ok($$ select public.save_ai_settings_draft(pg_temp.id('wsA'), '{"permissions":{"delete_everything":"allowed"}}') $$,
                 '23514', null, 'unknown action refused');
select throws_ok($$ select public.save_ai_settings_draft(pg_temp.id('wsA'), '{"handoffRules":{"health_topic":"no"}}') $$,
                 '23514', null, 'handoff rules validated');
select is((select version_number from public.publish_ai_settings(pg_temp.id('wsA'))), 1, 'published v1');
insert into ids select 'v1', active_version_id from public.ai_settings where workspace_id = pg_temp.id('wsA');
select throws_ok($$ update public.ai_setting_versions set assistant_name = 'X' $$, '42501', null, 'no direct updates');
select throws_ok($$ select public.publish_ai_settings(pg_temp.id('wsA')) $$, 'P0001', null, 'nothing to publish');
select is((select version_number from public.save_ai_settings_draft(pg_temp.id('wsA'), '{"tonePreset":"elegant"}')), 2,
          'next draft is v2');
select is((select autonomy_mode::text from public.ai_setting_versions where version_number = 2 and workspace_id = pg_temp.id('wsA')),
          'autonomous', 'new draft copies the active version');
select is((select count(*)::int from public.audit_logs where action = 'ai_settings.published'), 1, 'publish audited');

-- ===== knowledge =====
insert into public.knowledge_entries (workspace_id, locale, question, answer)
values (pg_temp.id('wsA'), 'pt-BR', 'Tem estacionamento?', 'Sim, na rua.');
select is((select count(*)::int from public.knowledge_entries), 1, 'A sees own FAQ');

-- ===== tenant B =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select throws_ok($$ select public.save_ai_settings_draft(pg_temp.id('wsA'), '{"autonomyMode":"autonomous"}') $$,
                 '42501', null, 'B cannot change A settings');
select throws_ok($$ select public.publish_ai_settings(pg_temp.id('wsA')) $$, '42501', null, 'B cannot publish A');
select is((select count(*)::int from public.ai_setting_versions), 0, 'B cannot read A versions');
select is((select count(*)::int from public.knowledge_entries), 0, 'B cannot read A FAQ');
select throws_ok($$ insert into public.knowledge_entries (workspace_id, locale, question, answer)
                    values (pg_temp.id('wsA'), 'pt-BR', 'Hack?', 'x') $$, '42501', null, 'B cannot write A FAQ');

-- ===== inbound → AI turn job =====
reset role;
set local role service_role;
insert into public.channel_connections (workspace_id, channel, status, external_account_id)
values (pg_temp.id('wsA'), 'sandbox', 'connected', 'sbx-A');
insert into ids select 'conn', id from public.channel_connections where external_account_id = 'sbx-A';
insert into ids values ('m1', public.ingest_inbound_message(pg_temp.id('conn'), 'u1', 'Bia', 'p1', now(), 'text', 'Oi'));
insert into ids select 'conv', conversation_id from public.messages where id = pg_temp.id('m1');
insert into ids select 'bia', client_id from public.conversations where id = pg_temp.id('conv');
select is((select control_mode::text from public.conversations where id = pg_temp.id('conv')), 'ai',
          'new conversation starts with the AI when enabled');
select is((select count(*)::int from public.ai_turn_jobs where conversation_id = pg_temp.id('conv') and status = 'scheduled'), 1,
          'AI turn scheduled');
select lives_ok($$ select public.ingest_inbound_message(pg_temp.id('conn'), 'u1', null, 'p2', now(), 'text', 'Quero agendar') $$,
                'second message');
select is((select count(*)::int from public.ai_turn_jobs where conversation_id = pg_temp.id('conv')), 1,
          'burst collapses into one job (debounce)');
select is((select count(*)::int from public.claim_ai_turn_jobs('w', 10, 0)), 0, 'not due before the debounce window');
insert into ids select 'job', id from public.claim_ai_turn_jobs('w', 10, 5);
select isnt(pg_temp.id('job'), null, 'inline claim takes the job');

-- ===== run lifecycle =====
insert into ids select 'run', id from public.ai_begin_run(pg_temp.id('job'), 'sandbox', 'sandbox-rules-v1');
select is((select ai_lock_run_id from public.conversations where id = pg_temp.id('conv')), pg_temp.id('run'), 'lock held');
select is((select autonomy_mode::text from public.ai_runs where id = pg_temp.id('run')), 'autonomous', 'mode snapshot');
insert into ids select 'reply', public.ai_post_reply(pg_temp.id('run'), 'Olá! Posso ajudar.');
select is((select author_type::text from public.messages where id = pg_temp.id('reply')), 'ai', 'AI message stored');
select is((select count(*)::int from public.outbound_message_jobs where message_id = pg_temp.id('reply')), 1, 'outbound job queued');
select is(public.ai_post_reply(pg_temp.id('run'), 'Olá! Posso ajudar.'), pg_temp.id('reply'), 'reply idempotent per run');

-- Booking: new client + auto_confirm off → held for approval, with an approval request.
insert into ids select 'appt', id from public.ai_book_appointment(pg_temp.id('run'), array[pg_temp.id('svc')], '{}',
  ((current_date + 1)::timestamp + interval '12 hours') at time zone 'America/Sao_Paulo', false, 'ai-book-key-1');
select is((select status::text from public.appointments where id = pg_temp.id('appt')), 'pending_approval',
          'AI booking for a new client waits for approval');
select is((select source::text from public.appointments where id = pg_temp.id('appt')), 'ai', 'source = ai');
select is((select client_id from public.appointments where id = pg_temp.id('appt')), pg_temp.id('bia'),
          'client comes from the conversation');
select is((select count(*)::int from public.approval_requests where appointment_id = pg_temp.id('appt') and status = 'pending'), 1,
          'approval request created');
select is((select id from public.ai_book_appointment(pg_temp.id('run'), array[pg_temp.id('svc')], '{}',
  ((current_date + 1)::timestamp + interval '12 hours') at time zone 'America/Sao_Paulo', false, 'ai-book-key-1')),
          pg_temp.id('appt'), 'booking idempotent');
select throws_ok($$ select public.ai_book_appointment(pg_temp.id('run'), array[pg_temp.id('svc')], '{}',
  ((current_date + 1)::timestamp + interval '12 hours 30 minutes') at time zone 'America/Sao_Paulo', false, 'ai-book-key-2') $$,
                 '23P01', null, 'double booking blocked by the database');

-- Memory suggestions: pending personalization only.
select isnt(public.ai_suggest_memory(pg_temp.id('run'), 'color_preference', 'Gosta de nude', '', null), null, 'suggestion stored');
select is((select approval_status::text || '/' || visibility::text from public.client_memory
            where client_id = pg_temp.id('bia') and source = 'ai_suggestion'), 'pending/personalization', 'pending personalization');
select throws_ok($$ select public.ai_suggest_memory(pg_temp.id('run'), 'operational_instruction', 'x', '', null) $$,
                 'P0001', null, 'AI cannot suggest operational rules');

-- Finish: usage metered once, lock released.
select lives_ok($$ select public.ai_finish_run(pg_temp.id('run'), 'replied', 100, 20, 2, 50, null, 'h', '{}', pg_temp.id('job'), true) $$,
                'run finished');
select lives_ok($$ select public.ai_finish_run(pg_temp.id('run'), 'replied', 100, 20, 2, 50, null, 'h', '{}', pg_temp.id('job'), true) $$,
                'finish replay');
select is((select count(*)::int from public.usage_events where source_ref = pg_temp.id('run')), 3, 'usage metered once');
select is((select ai_lock_run_id from public.conversations where id = pg_temp.id('conv')), null, 'lock released');
select is((select status::text from public.ai_turn_jobs where id = pg_temp.id('job')), 'succeeded', 'job succeeded');
select throws_ok($$ update public.usage_events set quantity = 0 $$, '42501', null, 'usage events are append-only');
select lives_ok($$ select public.ai_post_reply(pg_temp.id('run'), 'late') $$, 'late post after finish');
select is((select count(*)::int from public.messages where ai_run_id = pg_temp.id('run')), 1,
          'a finished run never adds a second reply');

-- ===== professional controls =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select is((select count(*)::int from public.ai_runs), 1, 'A sees own runs');
select is((select count(*)::int from public.ai_actions), 0, 'actions readable (none recorded by SQL test)');
select throws_ok($$ select * from public.ai_turn_jobs $$, '42501', null, 'job table not readable');
select throws_ok($$ select public.ai_post_reply(pg_temp.id('run'), 'x') $$, '42501', null, 'users cannot post as AI');
select throws_ok($$ select * from public.claim_ai_turn_jobs('w', 1, 0) $$, '42501', null, 'users cannot claim AI jobs');
select throws_ok($$ insert into public.usage_events (workspace_id, metric, quantity, idempotency_key)
                    values (pg_temp.id('wsA'), 'ai_requests', 0, 'forged-usage-1') $$, '42501', null, 'users cannot write usage');

select lives_ok($$ select public.decide_approval_request(
                     (select id from public.approval_requests where appointment_id = pg_temp.id('appt')), true) $$,
                'professional approves the AI booking');
select is((select status::text from public.appointments where id = pg_temp.id('appt')), 'confirmed', 'booking confirmed');
select is((select status::text from public.approval_requests where appointment_id = pg_temp.id('appt')), 'approved', 'request approved');

-- Takeover drops any pending AI turn; a manual message in an AI conversation is a takeover too.
select lives_ok($$ select public.set_conversation_control_mode(pg_temp.id('conv'), 'human') $$, 'take over');
select is((select control_mode::text from public.conversations where id = pg_temp.id('conv')), 'human', 'human mode');
select lives_ok($$ select public.set_conversation_control_mode(pg_temp.id('conv'), 'ai') $$, 'hand back to AI');
select lives_ok($$ select public.send_manual_message(pg_temp.id('conv'), 'Oi Bia, sou eu!', 'manual-key-0001') $$, 'manual reply');
select is((select control_mode::text from public.conversations where id = pg_temp.id('conv')), 'human',
          'manual reply takes the conversation over');

-- ===== B isolation on runtime data =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.ai_runs) + (select count(*)::int from public.approval_requests)
          + (select count(*)::int from public.usage_events), 0, 'B sees no runs, approvals or usage of A');
select throws_ok($$ select public.set_conversation_control_mode(pg_temp.id('conv'), 'human') $$, 'P0002', null,
                 'B cannot take over A conversation');

-- ===== AI disabled =====
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select lives_ok($$ select public.save_ai_settings_draft(pg_temp.id('wsA'), '{"autonomyMode":"disabled"}') $$, 'disable draft');
select lives_ok($$ select public.publish_ai_settings(pg_temp.id('wsA')) $$, 'publish disabled');
select throws_ok($$ select public.set_conversation_control_mode(pg_temp.id('conv'), 'ai') $$, 'P0001', null,
                 'cannot hand back while the AI is disabled');

select * from finish();
rollback;
