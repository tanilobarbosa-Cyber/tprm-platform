-- Manual test for migration 011. Run on a THROWAWAY database AFTER the 008-010 tests
-- (local Postgres with an auth shim that has auth.users.email_confirmed_at). Synthetic data only.
\set ON_ERROR_STOP 0
-- Runs after the 008-010 tests on the same throwaway database.
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000f1','contato@example.com', now()),
 ('00000000-0000-0000-0000-0000000000f2','outro@example.com', now()),
 ('00000000-0000-0000-0000-0000000000f3','naoconfirmado@example.com', null);
update auth.users set email='ana@example.com' where id='00000000-0000-0000-0000-00000000000a';
insert into public.vendors (id, name, service_category, is_demo, contact_email) values ('99999999-9999-9999-9999-999999999999','Outro Fornecedor Sintético','SaaS', true, 'x@example.com');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
\echo '--- staff adds contacts; real e-mail on demo vendor (error); staff e-mail (error)'
insert into public.vendor_contacts (vendor_id, name, email) values ('11111111-1111-1111-1111-111111111111','Contato Sintético','Contato@Example.com');
insert into public.vendor_contacts (vendor_id, name, email) values ('11111111-1111-1111-1111-111111111111','Real','alguem@gmail.com');
insert into public.vendor_contacts (vendor_id, name, email) values ('11111111-1111-1111-1111-111111111111','Ana','ana@example.com');
insert into public.vendor_contacts (vendor_id, name, email) values ('99999999-9999-9999-9999-999999999999','Outro','outro@example.com');
insert into public.vendor_contacts (vendor_id, name, email) values ('99999999-9999-9999-9999-999999999999','Nao confirmado','naoconfirmado@example.com');
\echo '--- staff user gets no vendor session'
select public.vendor_session();
\echo '--- vendor F1 signs in (aal1): linked, sees own vendor only'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
select public.vendor_session();
select jsonb_array_length(d->'actions') as acoes, jsonb_array_length(d->'questionnaires') as quest, d->>'vendor' as vendor from (select public.vendor_dashboard() d) x;
\echo '--- vendor: no direct table access'
select count(*) from public.remediation_actions;
select count(*) from public.vendor_contacts;
select count(*) from public.findings;
select count(*) from public.vendors;
\echo '--- vendor: cannot open assessment of nothing / submit on concluded action'
select public.vendor_action_submit((select (public.vendor_dashboard()->'actions'->0->>'id')::uuid), 'Nova evidência sintética');
\echo '--- unconfirmed e-mail F3 gets nothing'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f3',false);
select public.vendor_session();
\echo '--- vendor F2 cannot see vendor 1 actions'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',false);
select public.vendor_session()->>'vendor';
select jsonb_array_length(public.vendor_dashboard()->'actions') as acoes_vendor2;
select public.vendor_action_submit((select id from (select '00000000-0000-0000-0000-000000000000'::uuid id) z), 'tentativa cruzada');
\echo '--- staff deactivates F1 contact: access cut'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
insert into public.remediation_actions (finding_id, title, due_date) select id, 'Ação nova para portal', current_date + 10 from public.findings where control_code='TP-DA-01';
update public.findings set status='aberto' where control_code='TP-DA-01';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
\echo '--- F1 submits evidence on new action (ok), audit shows fornecedor_portal'
select public.vendor_action_submit((select (a->>'id')::uuid from jsonb_array_elements(public.vendor_dashboard()->'actions') a where a->>'status'='aberta' limit 1), 'Evidência enviada pelo portal com login');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
select title, status, submitted_via, submitted_by = '00000000-0000-0000-0000-0000000000f1' as by_f1 from public.remediation_actions where title='Ação nova para portal';
update public.vendor_contacts set active=false where email='contato@example.com';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
select public.vendor_dashboard() is null as cut_off;
reset role;
select actor_role, entity, action from public.audit_log where entity in ('remediation_actions','vendor_contacts') order by id desc limit 3;
