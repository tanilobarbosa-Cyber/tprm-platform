-- Manual test for migration 049 (leitura de evidência com o escopo do dono de risco).
-- Throwaway database only, synthetic data only: migrations up to 049, then
--   psql -f supabase/tests/049_evidencia_escopo_test.sql
-- Each block prints the expected result right below it.
-- Rodando com as migrações só até a 048, os blocos 2 e 5 mostram o problema
-- (dono de risco de outra área lê tudo: t em vez de f).
\set ON_ERROR_STOP 0

reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
-- Base descartável: no Supabase o papel authenticated já tem estes privilégios em storage.objects.
grant select, insert on storage.objects to authenticated;
alter table storage.objects add column if not exists owner_id text;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000049a1', 'analista49@example.com'),
  ('00000000-0000-0000-0000-0000000049b1', 'dono-rh49@example.com'),
  ('00000000-0000-0000-0000-0000000049b2', 'dono-compras49@example.com'),
  ('00000000-0000-0000-0000-0000000049c1', 'ciso49@example.com'),
  ('00000000-0000-0000-0000-0000000049f1', 'contato-folha49@example.com'),
  ('00000000-0000-0000-0000-0000000049f2', 'contato-compras49@example.com')
on conflict do nothing;
insert into public.business_areas (id, name) values
  ('49000000-0000-4000-8000-0000000000a1', 'RH sintético 049'), ('49000000-0000-4000-8000-0000000000a2', 'Compras sintético 049')
on conflict (id) do nothing;
insert into public.profiles (user_id, role, display_name, area_id) values
  ('00000000-0000-0000-0000-0000000049a1', 'analyst',    'Analista 049 (fictício)', null),
  ('00000000-0000-0000-0000-0000000049b1', 'risk_owner', 'Dono RH 049 (fictício)', '49000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000049b2', 'risk_owner', 'Dono Compras 049 (fictício)', '49000000-0000-4000-8000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000049c1', 'ciso',       'CISO 049 (fictício)', null)
on conflict (user_id) do update set role = excluded.role, area_id = excluded.area_id, is_active = true;
-- V1: área RH. V2: área Compras.
insert into public.vendors (id, name, service_category, is_demo, area_id) values
  ('49000000-0000-4000-8000-0000000000f1', 'Folha Sintética 049', 'SaaS', true, '49000000-0000-4000-8000-0000000000a1'),
  ('49000000-0000-4000-8000-0000000000f2', 'Compras Sintética 049', 'SaaS', true, '49000000-0000-4000-8000-0000000000a2')
on conflict (id) do nothing;
insert into public.vendor_contacts (vendor_id, name, email) values
  ('49000000-0000-4000-8000-0000000000f1', 'Contato Folha 049', 'contato-folha49@example.com'),
  ('49000000-0000-4000-8000-0000000000f2', 'Contato Compras 049', 'contato-compras49@example.com')
on conflict do nothing;
-- O vínculo com o login é gravado depois, como no primeiro acesso ao portal (vendor_session).
begin; -- 063: marca de operação vale só na transação e só o dono grava
select private.op_set('app.vendor_link', 'on') \g /dev/null
update public.vendor_contacts set user_id = '00000000-0000-0000-0000-0000000049f1' where email = 'contato-folha49@example.com';
update public.vendor_contacts set user_id = '00000000-0000-0000-0000-0000000049f2' where email = 'contato-compras49@example.com';
select private.op_set('app.vendor_link', 'off') \g /dev/null
commit;
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, risk_owner_id, is_demo) values
  ('49000000-0000-4000-8000-0000000000e1', '49000000-0000-4000-8000-0000000000f1', 'Risco folha 049', 'seguranca', 3, 3, 3, 3, '00000000-0000-0000-0000-0000000049b1', true),
  ('49000000-0000-4000-8000-0000000000e2', '49000000-0000-4000-8000-0000000000f2', 'Risco compras 049', 'seguranca', 3, 3, 3, 3, '00000000-0000-0000-0000-0000000049b2', true)
on conflict (id) do nothing;
-- Ações: A1 da Folha (visível ao fornecedor); A2 de Compras (visível); A3 de Compras com dono interno = Dono RH;
-- A4 da Folha, interna (owner_party 'interno' = não aparece ao fornecedor, regra da 010).
insert into public.remediation_actions (id, vendor_id, risk_id, title, owner_party, owner_id, due_date, visible_to_vendor) values
  ('49000000-0000-4000-8000-0000000000c1', '49000000-0000-4000-8000-0000000000f1', '49000000-0000-4000-8000-0000000000e1', 'Ação folha 049', 'fornecedor', null, current_date + 30, true),
  ('49000000-0000-4000-8000-0000000000c2', '49000000-0000-4000-8000-0000000000f2', '49000000-0000-4000-8000-0000000000e2', 'Ação compras 049', 'fornecedor', null, current_date + 30, true),
  ('49000000-0000-4000-8000-0000000000c3', '49000000-0000-4000-8000-0000000000f2', '49000000-0000-4000-8000-0000000000e2', 'Ação compras com dono RH 049', 'interno', '00000000-0000-0000-0000-0000000049b1', current_date + 30, false),
  ('49000000-0000-4000-8000-0000000000c4', '49000000-0000-4000-8000-0000000000f1', '49000000-0000-4000-8000-0000000000e1', 'Ação folha interna 049', 'interno', null, current_date + 30, false)
on conflict (id) do nothing;
insert into public.questionnaires (id, name, vendor_id, framework_ids) values ('49000000-0000-4000-8000-0000000000d1', 'Q 049', null, array[gen_random_uuid()])
on conflict (id) do nothing;
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, is_demo) values
  ('49000000-0000-4000-8000-0000000000b1', '49000000-0000-4000-8000-0000000000d1', '49000000-0000-4000-8000-0000000000f1', 'Pessoa 049', 'p49@example.com', current_date + 10, true),
  ('49000000-0000-4000-8000-0000000000b2', '49000000-0000-4000-8000-0000000000d1', '49000000-0000-4000-8000-0000000000f2', 'Pessoa 049', 'p49@example.com', current_date + 10, true)
on conflict (id) do nothing;

-- Caminhos sintéticos no formato real do bucket "evidencias".
\set p_a1 '49000000-0000-4000-8000-0000000000c1/11111111-aaaa-4aaa-8aaa-000000000491.pdf'
\set p_a2 '49000000-0000-4000-8000-0000000000c2/11111111-aaaa-4aaa-8aaa-000000000492.pdf'
\set p_a3 '49000000-0000-4000-8000-0000000000c3/11111111-aaaa-4aaa-8aaa-000000000493.pdf'
\set p_a4 '49000000-0000-4000-8000-0000000000c4/11111111-aaaa-4aaa-8aaa-000000000494.pdf'
\set p_q1 'q/49000000-0000-4000-8000-0000000000b1/1/11111111-aaaa-4aaa-8aaa-000000000495.pdf'
\set p_q2 'q/49000000-0000-4000-8000-0000000000b2/1/11111111-aaaa-4aaa-8aaa-000000000496.pdf'
insert into storage.buckets (id, name) values ('evidencias', 'evidencias') on conflict do nothing;
insert into storage.objects (bucket_id, name, owner_id, metadata) values
  ('evidencias', :'p_a1', '00000000-0000-0000-0000-0000000049f1', '{"mimetype":"application/pdf","size":10}'),
  ('evidencias', :'p_a2', '00000000-0000-0000-0000-0000000049f2', '{"mimetype":"application/pdf","size":10}'),
  ('evidencias', :'p_a3', '00000000-0000-0000-0000-0000000049a1', '{"mimetype":"application/pdf","size":10}'),
  ('evidencias', :'p_a4', '00000000-0000-0000-0000-0000000049a1', '{"mimetype":"application/pdf","size":10}'),
  ('evidencias', :'p_q1', '00000000-0000-0000-0000-0000000049f1', '{"mimetype":"application/pdf","size":10}'),
  ('evidencias', :'p_q2', '00000000-0000-0000-0000-0000000049f2', '{"mimetype":"application/pdf","size":10}');

set role authenticated;

\echo '=== 1. Analista vê tudo (equipe que vê todos os fornecedores)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000049a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000049a1"}',false) \g /dev/null
select public.can_read_evidence(:'p_a1') a1, public.can_read_evidence(:'p_a2') a2, public.can_read_evidence(:'p_q1') q1, public.can_read_evidence(:'p_q2') q2,
       (select count(*) from storage.objects where name like '%00000000049%') as objetos;
\echo 'expected: t | t | t | t | 6'

\echo '=== 2. Dono de risco do RH: só a Folha, mais a ação de Compras em que ele é o dono'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000049b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000049b1"}',false) \g /dev/null
select public.can_read_evidence(:'p_a1') a1_folha, public.can_read_evidence(:'p_q1') q1_folha,
       public.can_read_evidence(:'p_a2') a2_compras, public.can_read_evidence(:'p_q2') q2_compras,
       public.can_read_evidence(:'p_a3') a3_dono;
\echo 'expected: t | t | f | f | t   (antes da 049: t | t | t | t | t)'
select name from storage.objects where name like '%00000000049%' order by name;
\echo 'expected: 4 linhas: c1, c3, c4 e q/...b1 (sem c2 e sem q/...b2)'

\echo '=== 3. Dono de risco de Compras: só Compras'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000049b2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000049b2"}',false) \g /dev/null
select public.can_read_evidence(:'p_a1') a1_folha, public.can_read_evidence(:'p_q1') q1_folha,
       public.can_read_evidence(:'p_a2') a2_compras, public.can_read_evidence(:'p_q2') q2_compras, public.can_read_evidence(:'p_a3') a3_compras;
\echo 'expected: f | f | t | t | t'

\echo '=== 4. CISO vê tudo'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000049c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000049c1"}',false) \g /dev/null
select (select count(*) from storage.objects where name like '%00000000049%') as objetos;
\echo 'expected: 6'

\echo '=== 5. Sem MFA (aal1), o dono de risco não lê nada'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000049b1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000049b1"}',false) \g /dev/null
select public.can_read_evidence(:'p_a1') a1, public.can_read_evidence(:'p_q1') q1, (select count(*) from storage.objects where name like '%00000000049%') as objetos;
\echo 'expected: f | f | 0'

\echo '=== 6. Contato da Folha: só a Folha, e só ação já visível ao fornecedor'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000049f1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000049f1"}',false) \g /dev/null
select public.can_read_evidence(:'p_a1') a1, public.can_read_evidence(:'p_q1') q1, public.can_read_evidence(:'p_a4') a4_oculta,
       public.can_read_evidence(:'p_a2') a2_outro, public.can_read_evidence(:'p_q2') q2_outro;
\echo 'expected: t | t | f | f | f'

\echo '=== 7. Caminho fora do padrão e ação inexistente'
select public.can_read_evidence('../etc/passwd') fora, public.can_read_evidence('49000000-0000-4000-8000-0000000000ff/11111111-aaaa-4aaa-8aaa-000000000499.pdf') inexistente;
\echo 'expected: f | f'

\echo '=== 8. anon não executa a função'
reset role;
set role anon;
select public.can_read_evidence(:'p_a1');
\echo 'expected: ERROR permission denied for function can_read_evidence'
reset role;
