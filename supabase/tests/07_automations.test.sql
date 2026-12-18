-- Phase 7: automation rules, scheduling from appointment events, invalidation, revalidation, sending, opt-out and
-- cross-tenant isolation (docs/AUTOMATION_ENGINE.md §8).
begin;
create extension if not exists pgtap with schema extensions;
set constraints all immediate;
select plan(67);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated');

create temp table ids (k text primary key, v uuid);
create function pg_temp.id(key text) returns uuid language sql stable as $$ select v from ids where k = key $$;
create function pg_temp.day(n integer) returns timestamptz language sql stable as
  $$ select date_trunc('hour', now()) + make_interval(days => n) $$;
create function pg_temp.jobs(appt uuid, st text default 'scheduled') returns text language sql stable as
  $$ select coalesce(string_agg(rule_key::text || '@' || split_part(dedupe_key, ':', 2), ',' order by rule_key, run_at), '')
       from public.notification_jobs where appointment_id = appt and status::text = st $$;
grant all on ids to authenticated, service_role;

select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
           where oid in ('public.automation_rules'::regclass, 'public.message_templates'::regclass,
                         'public.notification_jobs'::regclass, 'public.automation_execution_logs'::regclass)),
          'RLS enabled and forced on Phase 7 tables');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
insert into ids values ('wsB', public.create_workspace('Studio B', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo'));
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into ids values ('wsA', public.create_workspace('Studio A', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo'));

-- ===== seeded rules =====
select is((select count(*)::int from public.automation_rules where workspace_id = pg_temp.id('wsA')), 7,
          'seven rules seeded on workspace creation');
select is((select string_agg(key::text, ',' order by key) from public.automation_rules
            where workspace_id = pg_temp.id('wsA') and enabled),
          'appointment_confirmation,appointment_reminder,appointment_rescheduled,appointment_cancelled',
          'transactional rules on by default; follow-up, maintenance and attendance off');
select is((select timing from public.automation_rules where workspace_id = pg_temp.id('wsA') and key = 'appointment_reminder'),
          '{"offsets_minutes":[1440,120]}'::jsonb, 'reminders default to 24 h and 2 h');
select throws_ok($$ update public.automation_rules set enabled = false $$, '42501', null, 'no direct writes to rules');

insert into public.services (workspace_id, name, price_minor, duration_minutes, maintenance_interval_days)
values (pg_temp.id('wsA'), '{"pt-BR":"Gel"}', 12000, 60, 21);
insert into ids select 'svc', id from public.services where workspace_id = pg_temp.id('wsA');

-- ===== channel + client (sandbox conversation) =====
reset role;
set local role service_role;
insert into public.channel_connections (workspace_id, channel, status, external_account_id)
values (pg_temp.id('wsA'), 'sandbox', 'connected', 'sbx-A');
insert into ids select 'conn', id from public.channel_connections where external_account_id = 'sbx-A';
insert into ids values ('m1', public.ingest_inbound_message(pg_temp.id('conn'), 'u1', 'Bia', 'p1', now(), 'text', 'Oi'));
insert into ids select 'conv', conversation_id from public.messages where id = pg_temp.id('m1');
insert into ids select 'client', client_id from public.conversations where id = pg_temp.id('conv');

-- ===== confirmation schedules confirmation + reminders =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into ids select 'a1', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')],
  '{}', pg_temp.day(3), 'auto-key-0001', 'confirmed', null, true)).id;
select is(pg_temp.jobs(pg_temp.id('a1')),
          'appointment_confirmation@now,appointment_reminder@1440,appointment_reminder@120',
          'confirmed booking schedules confirmation and both reminders');
select is((select run_at from public.notification_jobs where appointment_id = pg_temp.id('a1') and dedupe_key like 'appointment_reminder:120:%'),
          pg_temp.day(3) - interval '2 hours', '2 h reminder runs 2 h before the start');
select is((select not_after - run_at from public.notification_jobs
            where appointment_id = pg_temp.id('a1') and dedupe_key like 'appointment_reminder:120:%'),
          interval '60 minutes', '2 h reminder tolerates at most 60 min of delay');
select is((select count(*)::int from public.notification_jobs), 3, 'members read their jobs');

-- Booked inside the reminder window: no reminder in the past.
insert into ids select 'a2', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')],
  '{}', date_trunc('minute', now()) + interval '90 minutes', 'auto-key-0002', 'confirmed', null, true)).id;
select is(pg_temp.jobs(pg_temp.id('a2')), 'appointment_confirmation@now',
          'booking 90 min ahead: no 24 h or 2 h reminder (never remind in the past)');

-- Pending approval schedules nothing until confirmed.
insert into ids select 'a3', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')],
  '{}', pg_temp.day(5), 'auto-key-0003', 'pending_approval', null, true)).id;
select is(pg_temp.jobs(pg_temp.id('a3')), '', 'pending approval: no messages yet');
select lives_ok($$ select public.transition_appointment(pg_temp.id('a3'), 'confirmed',
                    (select version from public.appointments where id = pg_temp.id('a3'))) $$, 'approved');
select is(pg_temp.jobs(pg_temp.id('a3')),
          'appointment_confirmation@now,appointment_reminder@1440,appointment_reminder@120',
          'confirmation after approval schedules the messages');

-- ===== dedupe =====
reset role;
set local role service_role;
select lives_ok($$ select public._schedule_upcoming((select a from public.appointments a where id = pg_temp.id('a1')),
                                                    enum_range(null::public.automation_key)) $$, 're-run scheduling');
select is((select count(*)::int from public.notification_jobs where appointment_id = pg_temp.id('a1')), 3,
          'dedupe key makes duplicates impossible');

-- ===== reschedule =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into ids select 'a1b', (public.reschedule_appointment(pg_temp.id('a1'), pg_temp.day(4),
  (select version from public.appointments where id = pg_temp.id('a1')), 'auto-resched-01', true)).id;
select is(pg_temp.jobs(pg_temp.id('a1')), '', 'old appointment has no pending jobs');
select is(pg_temp.jobs(pg_temp.id('a1'), 'cancelled'),
          'appointment_confirmation@now,appointment_reminder@1440,appointment_reminder@120',
          'old jobs cancelled on reschedule');
select is(pg_temp.jobs(pg_temp.id('a1b')),
          'appointment_reminder@1440,appointment_reminder@120,appointment_rescheduled@now',
          'new appointment: rescheduled notice and recalculated reminders (no second confirmation)');

-- ===== cancel =====
select lives_ok($$ select public.transition_appointment(pg_temp.id('a3'), 'cancelled',
                    (select version from public.appointments where id = pg_temp.id('a3')), 'client asked') $$, 'cancelled');
select is(pg_temp.jobs(pg_temp.id('a3')), 'appointment_cancelled@now', 'cancel: reminders cancelled, notice scheduled');
select is((select count(*)::int from public.automation_execution_logs
            where notification_job_id in (select id from public.notification_jobs where appointment_id = pg_temp.id('a3'))
              and outcome = 'cancelled'), 3, 'cancellations logged');

-- ===== rule changes =====
select throws_ok($$ select public.update_automation_rule(pg_temp.id('wsA'), 'appointment_reminder', true,
                    '{"offsets_minutes":[10]}', 1) $$, '23514', null, 'offset below 30 min refused');
select throws_ok($$ select public.update_automation_rule(pg_temp.id('wsA'), 'appointment_reminder', true,
                    '{"offsets_minutes":[120,120]}', 1) $$, '23514', null, 'duplicate offsets refused');
select throws_ok($$ select public.update_automation_rule(pg_temp.id('wsA'), 'appointment_reminder', true,
                    '{"offsets_minutes":[60]}', 9) $$, 'P0001', 'VERSION_CONFLICT', 'stale version refused');
select lives_ok($$ select public.update_automation_rule(pg_temp.id('wsA'), 'appointment_reminder', true,
                   '{"offsets_minutes":[60]}', 1) $$, 'reminder timing changed to 1 h');
select is(pg_temp.jobs(pg_temp.id('a1b')), 'appointment_reminder@60,appointment_rescheduled@now',
          'upcoming reminders recalculated with the new timing');
select lives_ok($$ select public.update_automation_rule(pg_temp.id('wsA'), 'appointment_reminder', false, null, 2) $$,
                'reminders disabled');
select is(pg_temp.jobs(pg_temp.id('a1b')), 'appointment_rescheduled@now', 'disabling cancels pending reminders');
select is((select count(*)::int from public.audit_logs where action = 'automation_rule.updated'), 2, 'rule changes audited');
select lives_ok($$ select public.update_automation_rule(pg_temp.id('wsA'), 'post_appointment_followup', true,
                   '{"delay_minutes":1440}', 1) $$, 'follow-up enabled');
select lives_ok($$ select public.update_automation_rule(pg_temp.id('wsA'), 'maintenance_reminder', true, '{}', 1) $$,
                'maintenance enabled');

-- ===== completed → follow-up + maintenance =====
-- Completion needs a started appointment: move a2 into the past (test-only shortcut).
reset role;
update public.appointments set start_at = now() - interval '3 hours', end_at = now() - interval '2 hours',
       blocked_until = now() - interval '2 hours' where id = pg_temp.id('a2');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select lives_ok($$ select public.transition_appointment(pg_temp.id('a2'), 'completed',
                    (select version from public.appointments where id = pg_temp.id('a2'))) $$, 'a2 completed');
select is(pg_temp.jobs(pg_temp.id('a2')), 'post_appointment_followup@after,maintenance_reminder@21',
          'completion schedules follow-up and maintenance (service interval 21 days)');
select is(pg_temp.jobs(pg_temp.id('a2'), 'cancelled'), 'appointment_confirmation@now,appointment_reminder@60',
          'unsent messages of a finished appointment are cancelled');

-- ===== templates =====
select lives_ok($$ select public.save_message_template(pg_temp.id('wsA'), 'appointment_confirmation', 'pt-BR',
                   'Oi {client_name}! {date} às {time}.') $$, 'template saved');
select throws_ok($$ select public.save_message_template(pg_temp.id('wsA'), 'appointment_confirmation', 'pt-BR',
                    'Oi {client_phone}') $$, '23514', null, 'unknown variable refused');
select throws_ok($$ update public.message_templates set provider_status = 'approved' $$, '42501', null,
                 'professional cannot mark a WhatsApp template approved');

-- ===== tenant B =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.notification_jobs), 0, 'B cannot read A jobs');
select is((select count(*)::int from public.automation_execution_logs), 0, 'B cannot read A logs');
select is((select count(*)::int from public.message_templates), 0, 'B cannot read A templates');
select is((select count(*)::int from public.automation_rules where workspace_id = pg_temp.id('wsA')), 0, 'B cannot read A rules');
select throws_ok($$ select public.update_automation_rule(pg_temp.id('wsA'), 'appointment_confirmation', false, null, 1) $$,
                 '42501', null, 'B cannot change A rules');
select throws_ok($$ select public.save_message_template(pg_temp.id('wsA'), 'appointment_confirmation', 'pt-BR', 'x') $$,
                 '42501', null, 'B cannot write A templates');
select throws_ok($$ select public.claim_notification_jobs('w', 10) $$, '42501', null, 'workers are service role only');

-- ===== worker: claim, revalidate, send =====
reset role;
set local role service_role;
select lives_ok($$ update public.message_templates set whatsapp_template_name = 'lembrete_horario', whatsapp_language = 'pt_BR',
                   provider_status = 'approved' where workspace_id = pg_temp.id('wsA') $$,
                'service role records the Meta template status');
create temp table claimed as select * from public.claim_notification_jobs('w1', 50);
select is((select string_agg(rule_key::text, ',' order by rule_key) from claimed),
          'appointment_rescheduled,appointment_cancelled', 'only due jobs are claimed');
select is((select count(*)::int from public.claim_notification_jobs('w2', 50)), 0, 'claimed jobs are locked');

select is((public.automation_job_context((select id from claimed where rule_key = 'appointment_rescheduled')) -> 'client' ->> 'name'),
          'Bia', 'context carries the client name');
select is(jsonb_array_length(public.automation_job_context((select id from claimed where rule_key = 'appointment_rescheduled')) -> 'candidates'),
          1, 'context lists the reachable conversation');
select ok(public.automation_enqueue_message((select id from claimed where rule_key = 'appointment_rescheduled'),
          pg_temp.id('conv'), 'Remarcado!') is not null, 'message queued');
select is((select status::text || '/' || channel::text from public.notification_jobs
            where id = (select id from claimed where rule_key = 'appointment_rescheduled')), 'sent/sandbox', 'job sent');
select is((select author_type::text || ':' || idempotency_key from public.messages where body = 'Remarcado!'),
          'system:notif:' || (select id from claimed where rule_key = 'appointment_rescheduled')::text,
          'system message with notif idempotency key');
select is((select count(*)::int from public.outbound_message_jobs
            where idempotency_key = 'notif:' || (select id from claimed where rule_key = 'appointment_rescheduled')),
          1, 'outbound job created');
select is(public.automation_enqueue_message((select id from claimed where rule_key = 'appointment_rescheduled'),
          pg_temp.id('conv'), 'Remarcado!'), (select id from public.messages where body = 'Remarcado!'),
          'enqueue is idempotent');

-- Consent withdrawn → skipped.
insert into public.consent_records (workspace_id, client_id, purpose, granted, source)
values (pg_temp.id('wsA'), pg_temp.id('client'), 'messaging_transactional', false, 'professional_attested');
select is(public.automation_job_context((select id from claimed where rule_key = 'appointment_cancelled')), null,
          'withdrawn consent: no context');
select is((select skip_reason from public.notification_jobs where id = (select id from claimed where rule_key = 'appointment_cancelled')),
          'consent_withdrawn', 'skipped with reason consent_withdrawn');

-- Maintenance needs marketing opt-in (and transactional consent back).
insert into public.consent_records (workspace_id, client_id, purpose, granted, source)
values (pg_temp.id('wsA'), pg_temp.id('client'), 'messaging_transactional', true, 'professional_attested');
update public.notification_jobs set run_at = now(), not_after = now() + interval '1 day'
 where appointment_id = pg_temp.id('a2') and rule_key = 'maintenance_reminder';
create temp table claimed2 as select * from public.claim_notification_jobs('w1', 50);
select is(public.automation_job_context((select id from claimed2 where rule_key = 'maintenance_reminder')), null,
          'maintenance without marketing consent: skipped');
select is((select skip_reason from public.notification_jobs where appointment_id = pg_temp.id('a2') and rule_key = 'maintenance_reminder'),
          'consent_required', 'reason consent_required');

-- Too late → skipped.
update public.notification_jobs set run_at = now() - interval '3 hours', not_after = now() - interval '1 hour'
 where appointment_id = pg_temp.id('a2') and rule_key = 'post_appointment_followup';
create temp table claimed3 as select * from public.claim_notification_jobs('w1', 50);
select is(public.automation_job_context((select id from claimed3)), null, 'overdue job: no context');
select is((select skip_reason from public.notification_jobs where id = (select id from claimed3)), 'too_late', 'reason too_late');

-- Retry then dead letter.
update public.notification_jobs set status = 'processing', not_after = now() + interval '1 day', attempts = 1
 where id = (select id from claimed3);
select lives_ok($$ select public.automation_fail_job((select id from claimed3), 'SEND_TIMEOUT', true) $$, 'retryable failure');
select is((select status::text from public.notification_jobs where id = (select id from claimed3)), 'failed', 'scheduled for retry');
update public.notification_jobs set status = 'processing', attempts = 3 where id = (select id from claimed3);
select lives_ok($$ select public.automation_fail_job((select id from claimed3), 'SEND_TIMEOUT', true) $$, 'last attempt fails');
select is((select status::text from public.notification_jobs where id = (select id from claimed3)), 'dead_letter',
          'dead letter after max attempts');

-- ===== opt-out keywords =====
select lives_ok($$ select public.ingest_inbound_message(pg_temp.id('conn'), 'u1', null, 'p-stop', now(), 'text', ' PARAR ') $$,
                'client sends PARAR');
select ok((select opted_out_at is not null from public.client_identities i
            join public.conversations c on c.client_identity_id = i.id where c.id = pg_temp.id('conv')),
          'identity opted out');
update public.notification_jobs set status = 'processing' where id = (select id from claimed3);
select throws_ok($$ select public.automation_enqueue_message((select id from claimed3), pg_temp.id('conv'), 'x') $$,
                 'P0001', 'OPTED_OUT', 'nothing is queued to an opted-out identity');

select * from finish();
rollback;
