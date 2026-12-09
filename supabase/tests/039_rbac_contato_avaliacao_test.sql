-- Manual test for migration 039 (RBAC: contato da avaliação e e-mail do cadastro, por privilégio
-- de coluna). Throwaway database only, synthetic data only: migrations up to 039, then
--   psql -f supabase/tests/039_rbac_contato_avaliacao_test.sql
-- Each block prints the expected result right below it. Lines marked "expected: ERROR" must fail.
\set ON_ERROR_STOP 0

reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000039a1', 'analista39@example.com'), ('00000000-0000-0000-0000-0000000039d1', 'encarregado39@example.com'),
  ('00000000-0000-0000-0000-0000000039b1', 'dono39@example.com'), ('00000000-0000-0000-0000-0000000039e1', 'visitante39@example.com')
on conflict do nothing;
insert into public.profiles (user_id, role, display_name, access_expires_at) values
  ('00000000-0000-0000-0000-0000000039a1', 'analyst',    'Analista 039 (fictício)', null),
  ('00000000-0000-0000-0000-0000000039d1', 'dpo',        'Encarregado 039 (fictício)', null),
  ('00000000-0000-0000-0000-0000000039b1', 'risk_owner', 'Dono 039 (fictício)', null),
  ('00000000-0000-0000-0000-0000000039e1', 'visitante',  'Visitante 039 (fictício)', now() + interval '1 day')
on conflict (user_id) do update set role = excluded.role, access_expires_at = excluded.access_expires_at, is_active = true;
insert into public.vendors (id, name, service_category, is_demo, contact_email) values
  ('39000000-0000-4000-8000-0000000000f1', 'Contato Sintético 039', 'SaaS', true, 'cadastro39@example.com')
on conflict (id) do nothing;
insert into public.questionnaires (id, name, vendor_id, framework_ids) values ('39000000-0000-4000-8000-0000000000a1', 'Q 039', '39000000-0000-4000-8000-0000000000f1', array[gen_random_uuid()])
on conflict (id) do nothing;
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, is_demo)
values ('39000000-0000-4000-8000-0000000000b1', '39000000-0000-4000-8000-0000000000a1', '39000000-0000-4000-8000-0000000000f1', 'Pessoa 039', 'pessoa39@example.com', current_date + 10, true)
on conflict (id) do nothing;

set role authenticated;
\echo '=== 1. Dono de risco: lê o fornecedor e a avaliação, não lê o contato'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000039b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000039b1"}',false) \g /dev/null
select name, tier from public.vendors where id = '39000000-0000-4000-8000-0000000000f1';
\echo 'expected: 1 linha'
select contact_email from public.vendors where id = '39000000-0000-4000-8000-0000000000f1';
\echo 'expected: ERROR permission denied for table vendors'
select * from public.vendors where id = '39000000-0000-4000-8000-0000000000f1';
\echo 'expected: ERROR permission denied (select * deixa de valer)'
select status, due_date > current_date as ok from public.assessments where id = '39000000-0000-4000-8000-0000000000b1';
\echo 'expected: 1 linha'
select contact_name, contact_email from public.assessments where id = '39000000-0000-4000-8000-0000000000b1';
\echo 'expected: ERROR permission denied for table assessments'
select count(*) as contatos from public.assessment_contacts(array['39000000-0000-4000-8000-0000000000b1']::uuid[]);
\echo 'expected: 0'
select public.vendor_contact_email('39000000-0000-4000-8000-0000000000f1') is null as sem_email;
\echo 'expected: t'
select count(*) >= 0 as registro_de_riscos_ok from public.risk_register;
\echo 'expected: t (a view usa só colunas liberadas)'

\echo '=== 2. Visitante: mesma coisa'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000039e1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000039e1"}',false) \g /dev/null
select count(*) as contatos from public.assessment_contacts(array['39000000-0000-4000-8000-0000000000b1']::uuid[]);
\echo 'expected: 0'
select public.vendor_contact_email('39000000-0000-4000-8000-0000000000f1') is null as sem_email;
\echo 'expected: t'

\echo '=== 3. Encarregado e analista leem pelo caminho certo (função), não pela coluna'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000039d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000039d1"}',false) \g /dev/null
select contact_name, contact_email from public.assessment_contacts(array['39000000-0000-4000-8000-0000000000b1']::uuid[]);
\echo 'expected: Pessoa 039 | pessoa39@example.com'
select public.vendor_contact_email('39000000-0000-4000-8000-0000000000f1') as email;
\echo 'expected: cadastro39@example.com'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000039a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000039a1"}',false) \g /dev/null
select contact_name from public.assessment_contacts(array['39000000-0000-4000-8000-0000000000b1']::uuid[]);
\echo 'expected: Pessoa 039'
select contact_email from public.assessments where id = '39000000-0000-4000-8000-0000000000b1';
\echo 'expected: ERROR permission denied (nem a equipe lê a coluna direto; a tela usa a função)'

\echo '=== 4. Sem MFA ninguém lê o contato'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000039a1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000039a1"}',false) \g /dev/null
select count(*) as contatos from public.assessment_contacts(array['39000000-0000-4000-8000-0000000000b1']::uuid[]);
\echo 'expected: 0'

\echo '=== 5. Gravar não muda: analista cria avaliação com contato (RETURNING id) e edita o e-mail do cadastro'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000039a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000039a1"}',false) \g /dev/null
insert into public.assessments (questionnaire_id, vendor_id, contact_name, contact_email, due_date)
values ('39000000-0000-4000-8000-0000000000a1', '39000000-0000-4000-8000-0000000000f1', 'Outra 039', 'outra39@example.com', current_date + 5) returning (id is not null) as criada;
\echo 'expected: t'
update public.vendors set contact_email = 'novo39@example.com' where id = '39000000-0000-4000-8000-0000000000f1';
\echo 'expected: UPDATE 1'
select public.vendor_contact_email('39000000-0000-4000-8000-0000000000f1') as email;
\echo 'expected: novo39@example.com'

\echo '=== Limpeza (como dono do banco; na homologação nada disso roda)'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
delete from public.notifications where vendor_id = '39000000-0000-4000-8000-0000000000f1';
delete from public.assessments where vendor_id = '39000000-0000-4000-8000-0000000000f1';
delete from public.questionnaires where id = '39000000-0000-4000-8000-0000000000a1';
delete from public.vendors where id = '39000000-0000-4000-8000-0000000000f1';
delete from public.profiles where user_id::text like '00000000-0000-0000-0000-0000000039%';
delete from auth.users where id::text like '00000000-0000-0000-0000-0000000039%';
