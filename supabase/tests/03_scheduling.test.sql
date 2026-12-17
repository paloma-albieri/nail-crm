-- Phase 3: catalog, clients, appointments (T-SCH-02..04, BR-030..BR-039) and cross-tenant isolation (T-TEN-01).
-- The 50-way concurrency test (T-SCH-01) needs real parallel connections: tests/integration/scheduling.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(64);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', '{"ui_locale":"ja-JP"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated');

-- Fixtures shared across role switches. Bookings use next week's Tuesday in Tokyo (deterministic weekday).
create temp table ids (k text primary key, v uuid);
create temp table d as select (date_trunc('week', now() at time zone 'Asia/Tokyo') + interval '8 days')::date as tue;
create function pg_temp.at(t text) returns timestamptz language sql stable as
  $$ select ((select tue from d) + t::time) at time zone 'Asia/Tokyo' $$;
create function pg_temp.id(key text) returns uuid language sql stable as $$ select v from ids where k = key $$;
grant all on ids, d to authenticated;

select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
           where oid in ('public.clients'::regclass, 'public.services'::regclass, 'public.service_addons'::regclass,
                         'public.service_addon_links'::regclass, 'public.calendar_blocks'::regclass,
                         'public.appointments'::regclass, 'public.appointment_items'::regclass,
                         'public.appointment_status_history'::regclass, 'public.domain_events'::regclass)),
          'RLS enabled and forced on Phase 3 tables');

set local role authenticated;

-- ===== B: own workspace + client (for cross-tenant checks later) =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
insert into ids values ('wsB', public.create_workspace('Studio B', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo'));
insert into public.clients (workspace_id, full_name) values (pg_temp.id('wsB'), 'Cliente B');
insert into ids select 'clientB', id from public.clients;
insert into public.services (workspace_id, name, price_minor, duration_minutes) values (pg_temp.id('wsB'), '{"pt-BR":"Mão"}', 5000, 60);
insert into ids select 'svcB', id from public.services;

-- ===== A: workspace, client, catalog, hours =====
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into ids values ('wsA', public.create_workspace('Studio A', 'JP', 'ja-JP', 'JPY', 'Asia/Tokyo'));
insert into public.clients (workspace_id, full_name, phone_e164) values (pg_temp.id('wsA'), 'Yui', '+819012345678');
insert into ids select 'client', id from public.clients;
select throws_ok($$ insert into public.clients (workspace_id, full_name, phone_e164) values (pg_temp.id('wsA'), 'Dup', '+819012345678') $$,
  '23505', null, 'phone unique per workspace');
select throws_ok($$ insert into public.clients (workspace_id, full_name) values (pg_temp.id('wsB'), 'Intruder') $$,
  '42501', null, 'A cannot create clients in B');

insert into public.services (workspace_id, name, price_minor, duration_minutes, buffer_minutes)
  values (pg_temp.id('wsA'), '{"ja-JP":"ワンカラー","pt-BR":"Cor única"}', 5000, 60, 15);
insert into ids select 'svc', id from public.services where workspace_id = pg_temp.id('wsA');
insert into public.service_addons (workspace_id, name, price_minor, duration_minutes) values (pg_temp.id('wsA'), '{"ja-JP":"アート"}', 2000, 30);
insert into ids select 'addon', id from public.service_addons where workspace_id = pg_temp.id('wsA');
insert into public.service_addons (workspace_id, name, price_minor, duration_minutes) values (pg_temp.id('wsA'), '{"ja-JP":"未リンク"}', 100, 10);
insert into ids select 'addonUnlinked', id from public.service_addons where workspace_id = pg_temp.id('wsA') and name->>'ja-JP' = '未リンク';
insert into public.service_addon_links (workspace_id, service_id, addon_id) values (pg_temp.id('wsA'), pg_temp.id('svc'), pg_temp.id('addon'));

select is((select currency::text from public.services where id = pg_temp.id('svc')), 'JPY', 'service currency = workspace currency (BR-021)');
select throws_ok($$ insert into public.services (workspace_id, name, duration_minutes) values (pg_temp.id('wsA'), '{"ja-JP":"x"}', 30) $$,
  '23514', null, 'price required unless manual quote');
select throws_ok($$ insert into public.services (workspace_id, name, price_minor, duration_minutes) values (pg_temp.id('wsA'), '{"en":"x"}', 1, 30) $$,
  '23514', null, 'unsupported name locale rejected');
select throws_ok($$ update public.workspaces set currency = 'BRL' where id = pg_temp.id('wsA') $$,
  'P0001', null, 'currency locked once services exist (BR-011)');
select throws_ok($$ insert into public.service_addon_links (workspace_id, service_id, addon_id) values (pg_temp.id('wsA'), pg_temp.id('svcB'), pg_temp.id('addon')) $$,
  '23503', null, 'cannot link another workspace''s service (composite FK)');

select lives_ok($$ select public.set_availability_rules(pg_temp.id('wsA'), '[{"weekday":2,"start_time":"10:00","end_time":"19:00"}]') $$, 'hours set');

-- ===== booking =====
insert into ids select 'a1', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')],
  array[pg_temp.id('addon')], pg_temp.at('10:00'), 'key-a1-000001')).id;
select is((select status::text from public.appointments where id = pg_temp.id('a1')), 'confirmed', 'professional booking confirmed');
select is((select end_at from public.appointments where id = pg_temp.id('a1')), pg_temp.at('11:30'), 'duration = service + add-on (BR-033)');
select is((select blocked_until from public.appointments where id = pg_temp.id('a1')), pg_temp.at('11:45'), 'buffer blocks after the end');
select is((select total_price_minor from public.appointments where id = pg_temp.id('a1')), 7000::bigint, 'price computed server-side');
select is((select count(*)::int from public.appointment_items where appointment_id = pg_temp.id('a1')), 2, 'items snapshotted (BR-023)');
select is((select count(*)::int from public.appointment_status_history where appointment_id = pg_temp.id('a1')), 1, 'history recorded');

select is((public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}',
  pg_temp.at('15:00'), 'key-a1-000001')).id, pg_temp.id('a1'), 'T-SCH-02: same idempotency key returns the same appointment');

select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('11:30'), 'key-overlap-01') $$,
  '23P01', null, 'BR-030: overlap with buffer rejected by the database');
select lives_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('11:45'), 'key-touch-0001') $$,
  'touching slot allowed');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('18:30'), 'key-late-00001') $$,
  'P0001', null, 'outside working hours rejected');
select lives_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('18:30'), 'key-late-00002', 'confirmed', null, true) $$,
  'professional override books outside hours');
select is((select count(*)::int from public.audit_logs where action = 'appointment.rules_overridden'), 1, 'override audited');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', now() - interval '1 day', 'key-past-00001') $$,
  'P0001', null, 'lead time enforced (BR-036)');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', now() + interval '400 days', 'key-far-000001') $$,
  'P0001', null, 'max lead time enforced (BR-036)');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], array[pg_temp.id('addonUnlinked')], pg_temp.at('16:00'), 'key-addon-0001') $$,
  'P0001', null, 'add-on not linked to the service rejected');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('clientB'), array[pg_temp.id('svc')], '{}', pg_temp.at('16:00'), 'key-clientb-01') $$,
  'P0001', null, 'client of another workspace rejected');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svcB')], '{}', pg_temp.at('16:00'), 'key-svcb-00001') $$,
  'P0001', null, 'service of another workspace rejected');

-- inactive service: blocked unless override (BR-024)
update public.services set is_active = false where id = pg_temp.id('svc');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('16:00'), 'key-inact-0001') $$,
  'P0001', null, 'inactive service needs override');
update public.services set is_active = true where id = pg_temp.id('svc');

-- calendar blocks
select throws_ok($$ select public.create_calendar_block(pg_temp.id('wsA'), 'break', pg_temp.at('10:30'), pg_temp.at('11:00')) $$,
  'P0001', null, 'cannot block a period with appointments');
select lives_ok($$ select public.create_calendar_block(pg_temp.id('wsA'), 'break', pg_temp.at('13:00'), pg_temp.at('14:00'), 'lunch') $$, 'block created');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('12:30'), 'key-block-0001') $$,
  'P0001', null, 'booking over a block rejected');

-- ===== transitions =====
select throws_ok($$ select public.transition_appointment(pg_temp.id('a1'), 'requested', 1) $$, 'P0001', null, 'invalid transition rejected');
select throws_ok($$ select public.transition_appointment(pg_temp.id('a1'), 'completed', 1) $$, 'P0001', null, 'cannot complete before start');
select throws_ok($$ select public.transition_appointment(pg_temp.id('a1'), 'cancelled', 99) $$, 'P0001', null, 'stale version rejected');

-- reschedule into a conflicting slot fails and keeps the original (T-SCH-03)
select throws_ok($$ select public.reschedule_appointment(pg_temp.id('a1'), pg_temp.at('11:00'), 1, 'key-resch-bad1') $$,
  '23P01', null, 'reschedule into a taken slot fails');
select is((select status::text || '/' || version from public.appointments where id = pg_temp.id('a1')), 'confirmed/1', 'T-SCH-03: original intact');

insert into ids select 'a2', (public.reschedule_appointment(pg_temp.id('a1'), pg_temp.at('15:00'), 1, 'key-resch-ok01')).id;
select is((select status::text || '/' || cancel_reason from public.appointments where id = pg_temp.id('a1')), 'cancelled/rescheduled', 'old appointment cancelled as rescheduled');
select is((select rescheduled_from_id from public.appointments where id = pg_temp.id('a2')), pg_temp.id('a1'), 'new appointment points to the old one');
select is((select count(*)::int from public.appointment_items where appointment_id = pg_temp.id('a2')), 2, 'items carried over');

-- T-SCH-04: cancelling frees the slot
select lives_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('10:00'), 'key-free-00001') $$,
  'slot of the rescheduled appointment is free again');
select lives_ok($$ select public.transition_appointment(pg_temp.id('a2'), 'cancelled', 1, 'client asked') $$, 'cancel');
select lives_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('15:00'), 'key-free-00002') $$,
  'T-SCH-04: cancelled appointment frees its slot');

-- T-SCH-04: expired hold frees the slot
insert into ids select 'hold', (public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}',
  pg_temp.at('16:30'), 'key-hold-00001', 'pending_approval')).id;
select ok((select hold_expires_at is not null from public.appointments where id = pg_temp.id('hold')), 'pending approval holds the slot');
reset role;
update public.appointments set hold_expires_at = now() - interval '1 minute' where id = pg_temp.id('hold');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select lives_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('16:30'), 'key-hold-00002') $$,
  'T-SCH-04: expired hold does not block');
select is((select status::text from public.appointments where id = pg_temp.id('hold')), 'expired', 'stale hold moved to expired');
select throws_ok($$ select public.expire_stale_holds() $$, '42501', null, 'cron function is service-role only');

-- direct writes are not allowed
select throws_ok($$ insert into public.appointments (workspace_id, client_id, source, status, start_at, end_at, blocked_until, currency, total_duration_minutes, idempotency_key)
  values (pg_temp.id('wsA'), pg_temp.id('client'), 'professional', 'confirmed', now(), now() + interval '1h', now() + interval '1h', 'JPY', 60, 'direct-insert-1') $$,
  '42501', null, 'no direct insert into appointments');
select throws_ok($$ select count(*) from public.domain_events $$, '42501', null, 'domain_events not readable by users');
reset role;
select ok((select count(*) from public.domain_events where workspace_id = (select v from ids where k = 'wsA')) >= 8, 'events written to the outbox');
set local role authenticated;

-- ===== B: isolation =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.appointments), 0, 'B sees no appointments of A');
select is((select count(*)::int from public.appointment_items), 0, 'B sees no items of A');
select is((select count(*)::int from public.appointment_status_history), 0, 'B sees no history of A');
select is((select count(*)::int from public.clients), 1, 'B sees only her client');
select is((select count(*)::int from public.services), 1, 'B sees only her service');
select is((select count(*)::int from public.service_addons), 0, 'B sees no add-ons of A');
select is((select count(*)::int from public.calendar_blocks), 0, 'B sees no blocks of A');
select throws_ok($$ select public.book_appointment(pg_temp.id('wsA'), pg_temp.id('client'), array[pg_temp.id('svc')], '{}', pg_temp.at('17:00'), 'key-b-in-a-01') $$,
  '42501', null, 'B cannot book in A');
select throws_ok($$ select public.transition_appointment(pg_temp.id('a2'), 'confirmed', 2) $$, 'P0002', null, 'B cannot change A appointments');
select throws_ok($$ select public.reschedule_appointment(pg_temp.id('a2'), pg_temp.at('17:00'), 2, 'key-b-resch-1') $$, 'P0002', null, 'B cannot reschedule A appointments');
select throws_ok($$ select public.create_calendar_block(pg_temp.id('wsA'), 'manual', pg_temp.at('17:00'), pg_temp.at('18:00')) $$, '42501', null, 'B cannot block A calendar');
update public.services set price_minor = 1 where id = pg_temp.id('svc');
update public.clients set full_name = 'hacked' where id = pg_temp.id('client');
delete from public.calendar_blocks;
reset role;
select is((select price_minor from public.services where id = pg_temp.id('svc')), 5000::bigint, 'A service untouched by B');
select is((select full_name from public.clients where id = pg_temp.id('client')), 'Yui', 'A client untouched by B');
select is((select count(*)::int from public.calendar_blocks), 1, 'A block untouched by B');

-- Account deletion purge must be able to remove a workspace with appointments (cascades through deferred FKs).
select lives_ok($$ delete from public.workspaces where id = pg_temp.id('wsA') $$, 'workspace with appointments can be deleted');
select is((select count(*)::int from public.appointments where workspace_id = pg_temp.id('wsA')), 0, 'appointments removed with the workspace');

select * from finish();
rollback;
