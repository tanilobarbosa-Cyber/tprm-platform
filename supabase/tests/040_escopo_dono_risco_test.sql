-- Manual test for migration 040 (necessidade de conhecer do dono de risco). Throwaway database
-- only, synthetic data only: migrations up to 040, then
--   psql -f supabase/tests/040_escopo_dono_risco_test.sql
-- Each block prints the expected result right below it.
\set ON_ERROR_STOP 0

reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000040a1', 'analista40@example.com'), ('00000000-0000-0000-0000-0000000040b1', 'dono-rh40@example.com'), ('00000000-0000-0000-0000-0000000040b2', 'dono-compras40@example.com'),
  ('00000000-0000-0000-0000-0000000040c1', 'ciso40@example.com'), ('00000000-0000-0000-0000-0000000040e1', 'visitante40@example.com')
on conflict do nothing;
insert into public.business_areas (id, name) values
  ('40000000-0000-4000-8000-0000000000a1', 'RH sintético 040'), ('40000000-0000-4000-8000-0000000000a2', 'Compras sintético 040')
on conflict (id) do nothing;
insert into public.profiles (user_id, role, display_name, area_id, access_expires_at) values
  ('00000000-0000-0000-0000-0000000040a1', 'analyst',    'Analista 040 (fictício)', null, null),
  ('00000000-0000-0000-0000-0000000040b1', 'risk_owner', 'Dono RH 040 (fictício)', '40000000-0000-4000-8000-0000000000a1', null),
  ('00000000-0000-0000-0000-0000000040b2', 'risk_owner', 'Dono Compras 040 (fictício)', '40000000-0000-4000-8000-0000000000a2', null),
  ('00000000-0000-0000-0000-0000000040c1', 'ciso',       'CISO 040 (fictício)', null, null),
  ('00000000-0000-0000-0000-0000000040e1', 'visitante',  'Visitante 040 (fictício)', null, now() + interval '1 day')
on conflict (user_id) do update set role = excluded.role, area_id = excluded.area_id,
  access_expires_at = excluded.access_expires_at, is_active = true;
-- V1: área RH. V2: área Compras. V3: área Compras, mas com um risco cujo dono é o Dono RH.
insert into public.vendors (id, name, service_category, is_demo, area_id) values
  ('40000000-0000-4000-8000-0000000000f1', 'Folha Sintética 040', 'SaaS', true, '40000000-0000-4000-8000-0000000000a1'),
  ('40000000-0000-4000-8000-0000000000f2', 'Compras Sintética 040', 'SaaS', true, '40000000-0000-4000-8000-0000000000a2'),
  ('40000000-0000-4000-8000-0000000000f3', 'Logística Sintética 040', 'SaaS', true, '40000000-0000-4000-8000-0000000000a2')
on conflict (id) do nothing;
insert into public.questionnaires (id, name, vendor_id, framework_ids) values ('40000000-0000-4000-8000-0000000000d1', 'Q 040', null, array[gen_random_uuid()])
on conflict (id) do nothing;
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, is_demo) values
  ('40000000-0000-4000-8000-0000000000b1', '40000000-0000-4000-8000-0000000000d1', '40000000-0000-4000-8000-0000000000f1', 'Pessoa 040', 'p40@example.com', current_date + 10, true),
  ('40000000-0000-4000-8000-0000000000b2', '40000000-0000-4000-8000-0000000000d1', '40000000-0000-4000-8000-0000000000f2', 'Pessoa 040', 'p40@example.com', current_date + 10, true)
on conflict (id) do nothing;
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, risk_owner_id, is_demo) values
  ('40000000-0000-4000-8000-0000000000e1', '40000000-0000-4000-8000-0000000000f1', 'Risco folha 040', 'seguranca', 3, 3, 3, 3, '00000000-0000-0000-0000-0000000040b1', true),
  ('40000000-0000-4000-8000-0000000000e2', '40000000-0000-4000-8000-0000000000f2', 'Risco compras 040', 'seguranca', 3, 3, 3, 3, '00000000-0000-0000-0000-0000000040b2', true),
  ('40000000-0000-4000-8000-0000000000e3', '40000000-0000-4000-8000-0000000000f3', 'Risco logística 040', 'seguranca', 3, 3, 3, 3, '00000000-0000-0000-0000-0000000040b1', true)
on conflict (id) do nothing;
insert into public.vendor_risks (id, vendor_id, source, title, category, likelihood, impact, residual_likelihood, residual_impact, risk_owner_id, is_demo) values
  ('40000000-0000-4000-8000-0000000000e4', null, 'privacidade', 'Privacidade sem fornecedor 040', 'privacidade', 3, 4, 3, 4, '00000000-0000-0000-0000-0000000040b1', true)
on conflict (id) do nothing;
insert into public.risk_acceptances (risk_id, justification, valid_until) values
  ('40000000-0000-4000-8000-0000000000e2', 'Aceite sintético do risco de compras 040', current_date + 90);

set role authenticated;
\echo '=== 1. Dono de risco do RH'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000040b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000040b1"}',false) \g /dev/null
select (select count(*) from public.vendors where id::text like '40000000-0000-4000-8000-0000000000%') as fornecedores,
       (select count(*) from public.assessments where vendor_id::text like '40000000-0000-4000-8000-0000000000%') as avaliacoes,
       (select count(*) from public.vendor_risks where title like '%040%') as riscos,
       (select count(*) from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title like '%040%') as aceites,
       (select count(*) from public.risk_register where title like '%040%') as registro;
\echo 'expected: fornecedores 2 (folha; logística porque é dono de um risco), avaliacoes 1, riscos 3 (folha, logística, privacidade), aceites 0, registro 3'
select count(*) as compras_visivel from public.vendors where id = '40000000-0000-4000-8000-0000000000f2';
\echo 'expected: 0'
select count(*) as avaliacao_compras from public.assessments where vendor_id = '40000000-0000-4000-8000-0000000000f2';
\echo 'expected: 0'

\echo '=== 2. Dono de risco de Compras'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000040b2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000040b2"}',false) \g /dev/null
select (select count(*) from public.vendors where id::text like '40000000-0000-4000-8000-0000000000%') as fornecedores,
       (select count(*) from public.assessments where vendor_id::text like '40000000-0000-4000-8000-0000000000%') as avaliacoes,
       (select count(*) from public.vendor_risks where title like '%040%') as riscos,
       (select count(*) from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title like '%040%') as aceites,
       (select count(*) from public.risk_register where title like '%040%') as registro;
\echo 'expected: fornecedores 2 (compras e logística, da área dele), avaliacoes 1, riscos 2 (compras e logística), aceites 1, registro 2'

\echo '=== 3. Analista, CISO e visitante continuam vendo a carteira inteira'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000040a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000040a1"}',false) \g /dev/null
select (select count(*) from public.vendors where id::text like '40000000-0000-4000-8000-0000000000%') as fornecedores,
       (select count(*) from public.assessments where vendor_id::text like '40000000-0000-4000-8000-0000000000%') as avaliacoes,
       (select count(*) from public.vendor_risks where title like '%040%') as riscos,
       (select count(*) from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title like '%040%') as aceites,
       (select count(*) from public.risk_register where title like '%040%') as registro;
\echo 'expected: 3, 2, 4, 1, 4'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000040c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000040c1"}',false) \g /dev/null
select (select count(*) from public.vendors where id::text like '40000000-0000-4000-8000-0000000000%') as fornecedores,
       (select count(*) from public.assessments where vendor_id::text like '40000000-0000-4000-8000-0000000000%') as avaliacoes,
       (select count(*) from public.vendor_risks where title like '%040%') as riscos,
       (select count(*) from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title like '%040%') as aceites,
       (select count(*) from public.risk_register where title like '%040%') as registro;
\echo 'expected: 3, 2, 4, 1, 4'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000040e1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000040e1"}',false) \g /dev/null
select (select count(*) from public.vendors where id::text like '40000000-0000-4000-8000-0000000000%') as fornecedores,
       (select count(*) from public.assessments where vendor_id::text like '40000000-0000-4000-8000-0000000000%') as avaliacoes,
       (select count(*) from public.vendor_risks where title like '%040%') as riscos,
       (select count(*) from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title like '%040%') as aceites,
       (select count(*) from public.risk_register where title like '%040%') as registro;
\echo 'expected: 3, 2, 4, 1, 4'

\echo '=== 4. Sem MFA ninguém lê'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000040b1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000040b1"}',false) \g /dev/null
select (select count(*) from public.vendors where id::text like '40000000-0000-4000-8000-0000000000%') as fornecedores,
       (select count(*) from public.assessments where vendor_id::text like '40000000-0000-4000-8000-0000000000%') as avaliacoes,
       (select count(*) from public.vendor_risks where title like '%040%') as riscos,
       (select count(*) from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title like '%040%') as aceites,
       (select count(*) from public.risk_register where title like '%040%') as registro;
\echo 'expected: 0, 0, 0, 0, 0'

\echo '=== 5. Mudou de área, mudou o que vê (Dono RH passa para Compras)'
reset role;
update public.profiles set area_id = '40000000-0000-4000-8000-0000000000a2' where user_id = '00000000-0000-0000-0000-0000000040b1';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000040b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000040b1"}',false) \g /dev/null
select count(*) as fornecedores from public.vendors where id::text like '40000000-0000-4000-8000-0000000000%';
\echo 'expected: 3 (Compras e logística pela área; folha porque é dono do risco da folha)'

\echo '=== Limpeza (como dono do banco; na homologação nada disso roda)'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
delete from public.risk_acceptances where risk_id::text like '40000000-0000-4000-8000-0000000000%';
delete from public.vendor_risks where id::text like '40000000-0000-4000-8000-0000000000%';
delete from public.notifications where vendor_id::text like '40000000-0000-4000-8000-0000000000%';
delete from public.assessments where id::text like '40000000-0000-4000-8000-0000000000%';
delete from public.questionnaires where id::text like '40000000-0000-4000-8000-0000000000%';
delete from public.vendors where id::text like '40000000-0000-4000-8000-0000000000%';
delete from public.profiles where user_id::text like '00000000-0000-0000-0000-0000000040%';
delete from public.business_areas where id::text like '40000000-0000-4000-8000-0000000000%';
delete from auth.users where id::text like '00000000-0000-0000-0000-0000000040%';
