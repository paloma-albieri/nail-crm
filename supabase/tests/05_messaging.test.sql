-- Phase 5: channel connections, conversations, messages, webhook inbox and outbound jobs.
-- Identity resolution, dedupe, service window, manual sends, delivery status, retries/dead-letter, cross-tenant
-- isolation (T-MSG-*, T-INB-01 at DB level). Adapter/normaliser contract tests are in Vitest.
begin;
create extension if not exists pgtap with schema extensions;
set constraints all immediate;
select plan(54);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'a@example.test', '{"ui_locale":"ja-JP"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'b@example.test', '{"ui_locale":"pt-BR"}', 'authenticated', 'authenticated');

create temp table ids (k text primary key, v uuid);
create function pg_temp.id(key text) returns uuid language sql stable as $$ select v from ids where k = key $$;
grant all on ids to authenticated, service_role;

select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
           where oid in ('public.channel_connections'::regclass, 'public.conversations'::regclass,
                         'public.messages'::regclass, 'public.webhook_events'::regclass,
                         'public.outbound_message_jobs'::regclass)),
          'RLS enabled and forced on Phase 5 tables');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
insert into ids values ('wsB', public.create_workspace('Studio B', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo'));
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into ids values ('wsA', public.create_workspace('Studio A', 'BR', 'pt-BR', 'BRL', 'America/Sao_Paulo'));
insert into public.clients (workspace_id, full_name, phone_e164) values (pg_temp.id('wsA'), 'Ana Souza', '+5511912345678');
insert into ids select 'ana', id from public.clients where full_name = 'Ana Souza';

-- Users cannot create connections or read credentials.
select throws_ok($$ insert into public.channel_connections (workspace_id, channel, external_account_id)
                    values (pg_temp.id('wsA'), 'line', 'Ux') $$, '42501', null, 'users cannot insert connections');

-- ===== service role: connections =====
reset role;
set local role service_role;
insert into public.channel_connections (workspace_id, channel, status, external_account_id, credentials_ciphertext, credentials_key_id)
values (pg_temp.id('wsA'), 'whatsapp', 'connected', 'PN-A', '\x01020304', 'k1'),
       (pg_temp.id('wsA'), 'line', 'connected', 'UbotA', '\x0a0b', 'k1'),
       (pg_temp.id('wsB'), 'whatsapp', 'connected', 'PN-B', null, null);
insert into ids select 'waA', id from public.channel_connections where external_account_id = 'PN-A';
insert into ids select 'lineA', id from public.channel_connections where external_account_id = 'UbotA';
insert into ids select 'waB', id from public.channel_connections where external_account_id = 'PN-B';
select throws_ok($$ insert into public.channel_connections (workspace_id, channel, status, external_account_id)
                    values (pg_temp.id('wsB'), 'line', 'connected', 'UbotA') $$, '23505', null,
                 'one provider account belongs to one workspace');
select throws_ok($$ insert into public.channel_connections (workspace_id, channel, status, external_account_id)
                    values (pg_temp.id('wsA'), 'whatsapp', 'connected', 'PN-A2') $$, '23505', null,
                 'one live connection per channel per workspace');

-- ===== inbound ingestion =====
insert into ids values ('m1', public.ingest_inbound_message(pg_temp.id('waA'), '5511912345678', 'Ana WA', 'wamid.1',
                                                             now() - interval '1 minute', 'text', 'Oi, tem horário?'));
select isnt(pg_temp.id('m1'), null, 'inbound message stored');
select is(public.ingest_inbound_message(pg_temp.id('waA'), '5511912345678', 'Ana WA', 'wamid.1', now(), 'text', 'Oi'),
          null, 'duplicate delivery ignored (dedupe by provider message id)');
select is((select count(*)::int from public.messages where provider_message_id = 'wamid.1'), 1, 'exactly one row');
insert into ids select 'waClient', client_id from public.client_identities where external_user_id = '5511912345678';
select isnt(pg_temp.id('waClient'), pg_temp.id('ana'), 'never auto-merged with the client that has the same phone');
select is((select verification_status::text from public.client_identities where external_user_id = '5511912345678'),
          'channel_verified', 'new identity is channel_verified');
select is((select full_name from public.clients where id = pg_temp.id('waClient')), 'Ana WA', 'client named from profile');
insert into ids select 'convWA', id from public.conversations where channel_connection_id = pg_temp.id('waA');
select ok((select service_window_expires_at > now() + interval '23 hours' from public.conversations where id = pg_temp.id('convWA')),
          'WhatsApp window opened for 24 h');
select is((select unread_count from public.conversations where id = pg_temp.id('convWA')), 1, 'unread counted');
select is((select status::text from public.conversations where id = pg_temp.id('convWA')), 'waiting_for_professional', 'status');
select lives_ok($$ select public.ingest_inbound_message(pg_temp.id('waA'), '5511912345678', null, 'wamid.2', now(), 'text', 'Amanhã?') $$,
                'second message');
select is((select count(*)::int from public.conversations where channel_connection_id = pg_temp.id('waA')), 1,
          'same conversation reused');
select is((select unread_count from public.conversations where id = pg_temp.id('convWA')), 2, 'unread incremented');
select ok((select service_window_expires_at is null from public.conversations c
            where c.channel_connection_id = pg_temp.id('lineA')) is not false, 'no LINE conversation yet');
select lives_ok($$ select public.ingest_inbound_message(pg_temp.id('lineA'), 'U-line-1', null, 'L1', now(), 'text', 'こんにちは') $$,
                'LINE message');
insert into ids select 'convLINE', id from public.conversations where channel_connection_id = pg_temp.id('lineA');
select is((select service_window_expires_at from public.conversations where id = pg_temp.id('convLINE')), null,
          'LINE has no service window');
select is((select full_name from public.clients c join public.client_identities i on i.client_id = c.id
            where i.external_user_id = 'U-line-1'), 'Line ne-1', 'unnamed client gets a placeholder name');

-- ===== WhatsApp number = existing phone → duplicate suggestion =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select ok(exists (select 1 from public.find_client_duplicates(pg_temp.id('wsA'))
                   where reason = 'phone' and pg_temp.id('ana') in (client_a, client_b)
                     and pg_temp.id('waClient') in (client_a, client_b)),
          'WhatsApp number matching a client phone is suggested as duplicate');

-- ===== professional (A) reads and sends =====
select is((select count(*)::int from public.conversations), 2, 'A sees own conversations');
select throws_ok($$ select credentials_ciphertext from public.channel_connections $$, '42501', null,
                 'credentials column not readable');
select is((select count(*)::int from public.channel_connections), 2, 'A sees own connections (status only)');
select throws_ok($$ insert into public.messages (workspace_id, conversation_id, channel_connection_id, direction, author_type, body, delivery_status)
                    values (pg_temp.id('wsA'), pg_temp.id('convWA'), pg_temp.id('waA'), 'outbound', 'professional', 'x', 'queued') $$,
                 '42501', null, 'no direct message inserts');
select throws_ok($$ select public.ingest_inbound_message(pg_temp.id('waA'), 'x', null, 'fake', now(), 'text', 'forged') $$,
                 '42501', null, 'users cannot call ingestion');
select throws_ok($$ select * from public.claim_outbound_jobs('w', 10) $$, '42501', null, 'users cannot claim jobs');
select throws_ok($$ select * from public.webhook_events $$, '42501', null, 'webhook inbox not readable');

select lives_ok($$ insert into ids select 'out1', id from public.send_manual_message(pg_temp.id('convWA'), 'Tenho sim, às 15h!', 'key-0000000001') $$,
                'manual reply inside the window');
select is((select delivery_status::text from public.messages where id = pg_temp.id('out1')), 'queued', 'queued');
select is((select id from public.send_manual_message(pg_temp.id('convWA'), 'Tenho sim, às 15h!', 'key-0000000001')),
          pg_temp.id('out1'), 'same idempotency key returns the same message');
select is((select unread_count from public.conversations where id = pg_temp.id('convWA')), 0, 'reply clears unread');
select throws_ok($$ select public.send_manual_message(pg_temp.id('convWA'), '   ', 'key-0000000002') $$, '22023', null,
                 'empty body refused');
select lives_ok($$ select public.mark_conversation_read(pg_temp.id('convLINE')) $$, 'mark read');
select is((select unread_count from public.conversations where id = pg_temp.id('convLINE')), 0, 'read');
select lives_ok($$ select public.set_conversation_status(pg_temp.id('convLINE'), 'resolved') $$, 'resolve');
select throws_ok($$ select public.set_conversation_status(pg_temp.id('convLINE'), 'archived') $$, 'P0001', null,
                 'archive not allowed by users');

-- Window closed → refused by the database too.
reset role;
update public.conversations set service_window_expires_at = now() - interval '1 minute' where id = pg_temp.id('convWA');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select throws_like($$ select public.send_manual_message(pg_temp.id('convWA'), 'Oi?', 'key-0000000003') $$,
                   '%WINDOW_CLOSED%', 'free-form after the 24 h window refused');

-- ===== B isolation =====
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.conversations), 0, 'B sees no conversations of A');
select is((select count(*)::int from public.messages), 0, 'B sees no messages of A');
select is((select count(*)::int from public.channel_connections where workspace_id = pg_temp.id('wsA')), 0, 'B sees no connections of A');
select throws_ok($$ select public.send_manual_message(pg_temp.id('convLINE'), 'hack', 'key-0000000004') $$, 'P0002', null,
                 'B cannot send in A''s conversation');
select throws_ok($$ select public.disconnect_channel(pg_temp.id('waA')) $$, 'P0002', null, 'B cannot disconnect A''s channel');

-- ===== workers (service role) =====
reset role;
set local role service_role;
insert into ids select 'job1', id from public.outbound_message_jobs where message_id = pg_temp.id('out1');
select is((select count(*)::int from public.claim_outbound_jobs('w1', 10)), 1, 'job claimed');
select is((select count(*)::int from public.claim_outbound_jobs('w2', 10)), 0, 'claimed job not claimed twice');
select is(public.fail_outbound_job(pg_temp.id('job1'), 'WA_HTTP_503', true)::text, 'failed', 'retryable failure scheduled');
select ok((select run_after > now() from public.outbound_message_jobs where id = pg_temp.id('job1')), 'backoff applied');
update public.outbound_message_jobs set run_after = now() where id = pg_temp.id('job1');
select is((select count(*)::int from public.claim_outbound_jobs('w1', 10)), 1, 'retried job claimed again');
select lives_ok($$ select public.complete_outbound_job(pg_temp.id('job1'), 'wamid.out1') $$, 'job completed');
select is((select delivery_status::text from public.messages where id = pg_temp.id('out1')), 'sent', 'message sent');
select ok(public.record_delivery_status(pg_temp.id('waA'), 'wamid.out1', 'read'), 'read receipt applied');
select ok(not public.record_delivery_status(pg_temp.id('waA'), 'wamid.out1', 'delivered'), 'status never moves backwards');

-- ===== erasure removes conversations =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select lives_ok($$ select public.erase_client(pg_temp.id('waClient')) $$, 'erase WhatsApp client');
select is((select count(*)::int from public.messages where conversation_id = pg_temp.id('convWA')), 0,
          'messages deleted with the client (T-PRIV-01)');

select * from finish();
rollback;
