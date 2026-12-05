-- Manual test for migration 022. Throwaway database only. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000022a1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values ('00000000-0000-0000-0000-0000000022a1','analyst','Analista 022') on conflict do nothing;
insert into public.vendors (id, name, service_category, is_demo) values ('22222222-0000-4000-8000-000000000001','Fornecedor 022','SaaS', true);
insert into public.vendor_contacts (vendor_id, name, email) values
 ('22222222-0000-4000-8000-000000000001','Contato Um','um@example.com'),('22222222-0000-4000-8000-000000000001','Contato Dois','dois@example.com');
insert into public.questionnaires (id, name, vendor_id, framework_ids) values ('22222222-0000-4000-8000-0000000000a1','Q 022','22222222-0000-4000-8000-000000000001', array[gen_random_uuid()]);
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, is_demo)
 values ('22222222-0000-4000-8000-0000000000b1','22222222-0000-4000-8000-0000000000a1','22222222-0000-4000-8000-000000000001','Contato Um','um@example.com', current_date+10,'enviado', true);
\echo 'two notifications created by the 012 trigger; mark one e-mailed and read'
update public.notifications set email_status='enviado', emailed_at=now(), read_at=now()
 where ref_id='22222222-0000-4000-8000-0000000000b1' and contact_id=(select id from public.vendor_contacts where email='um@example.com');
set role authenticated;
\echo 'without MFA (error)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000022a1',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
select * from public.assessment_delivery('22222222-0000-4000-8000-0000000000b1');
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
select contact_name, contact_email, email_status, read_at is not null as lido from public.assessment_delivery('22222222-0000-4000-8000-0000000000b1');
\echo 'expected: Contato Dois pendente f ; Contato Um enviado t'
\echo 'anon (error)'
reset role; set role anon;
select * from public.assessment_delivery('22222222-0000-4000-8000-0000000000b1');
