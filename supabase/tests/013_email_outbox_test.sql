-- Manual test for migration 013. Run on a THROWAWAY database AFTER the 008-012 tests. Synthetic data only.
\set ON_ERROR_STOP 0
-- Runs after the 008-012 tests on the same throwaway database.
insert into public.vendors (id, name, service_category, is_demo, contact_email) values ('88888888-8888-8888-8888-888888888888','Fornecedor Teste Envio','SaaS', false, 'x@fornecedor-teste.com.br');
insert into public.vendor_contacts (vendor_id, name, email) values ('88888888-8888-8888-8888-888888888888','Contato Envio','contato@fornecedor-teste.com.br');
select public.notify_vendor('88888888-8888-8888-8888-888888888888','acao_nova','Nova ação: teste','Prazo 10/12/2026.', gen_random_uuid());
\echo '--- analyst cannot rotate key (expect error); SQL Editor path can'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
select public.rotate_outbox_key();
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false);
select public.rotate_outbox_key() as k \gset
select id as nid from public.notifications where vendor_id='88888888-8888-8888-8888-888888888888' limit 1 \gset
set role anon;
\echo '--- anon with wrong key (error); right key claims only the real recipient'
select * from public.claim_email_outbox(repeat('0',64), 10);
select recipient, subject from public.claim_email_outbox(:'k', 10);
\echo '--- second claim within 10 min returns nothing (locked)'
select count(*) from public.claim_email_outbox(:'k', 10);
select public.mark_email_result(:'k', :'nid', true);
reset role;
select email_status, count(*) from public.notifications group by 1 order by 1;
