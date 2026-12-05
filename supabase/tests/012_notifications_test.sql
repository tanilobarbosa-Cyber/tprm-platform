-- Manual test for migration 012. Run on a THROWAWAY database AFTER the 008-011 tests. Synthetic data only.
\set ON_ERROR_STOP 0
-- Runs after the 008-011 tests on the same throwaway database.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000f4','novo@example.com', now());
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
insert into public.vendor_contacts (vendor_id, name, email) values ('11111111-1111-1111-1111-111111111111','Contato Novo','novo@example.com');
\echo '--- analyst A creates vendor-visible action due in 2 days -> vendor gets acao_nova'
insert into public.remediation_actions (risk_id, title, due_date) select id, 'Rotacionar chaves', current_date + 2 from public.vendor_risks limit 1;
\echo '--- vendor F4 logs in: bell shows acao_nova + prazo reminder'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f4',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
select public.vendor_session()->>'vendor';
select (n->>'unread')::int as unread, jsonb_path_query_array(n, '$.items[*].title') as titles from (select public.my_notifications() n) x;
\echo '--- opening again does not duplicate the reminder'
select (public.my_notifications()->>'unread')::int as unread_again;
\echo '--- vendor sends evidence -> analyst A gets evidencia_recebida'
select public.vendor_action_submit((select (a->>'id')::uuid from jsonb_array_elements(public.vendor_dashboard()->'actions') a where a->>'title'='Rotacionar chaves'), 'Chaves rotacionadas, relatório sintético');
select public.mark_notifications_read() as marked;
select (public.my_notifications()->>'unread')::int as unread_after_read;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
select jsonb_path_query_array(public.my_notifications(), '$.items[*].title') as analyst_titles;
\echo '--- analyst B returns it -> vendor gets acao_devolvida'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
update public.remediation_actions set status='em_andamento', validation_note='Falta o relatório anexo' where title='Rotacionar chaves';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f4',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
select jsonb_path_query_array(public.my_notifications(), '$.items[0].title') as newest;
\echo '--- staff without MFA sees nothing; direct table read denied'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
select public.my_notifications() is null as no_mfa_no_bell;
select count(*) from public.notifications;
reset role;
