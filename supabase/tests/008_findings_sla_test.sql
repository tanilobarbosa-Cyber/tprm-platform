-- Manual test for migration 008 (findings + SLA). Run on a THROWAWAY database
-- 030: vendor inserted with the integration answer (no open question at "concluir").
-- (local Postgres with an auth shim), never on production. Synthetic data only.
\set ON_ERROR_STOP 0
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c');
insert into public.profiles (user_id, role, display_name) values
 ('00000000-0000-0000-0000-00000000000a','analyst','Ana Teste'),('00000000-0000-0000-0000-00000000000b','analyst','Beto Teste'),('00000000-0000-0000-0000-00000000000c','risk_owner','Dono Teste');
insert into public.vendors (id, name, service_category, t_data_type, t_access_level, t_business_crit, t_volume, is_demo, contact_email, integration_answer_analyst)
 values ('11111111-1111-1111-1111-111111111111','Fornecedor Sintético SA','SaaS','sensivel','logico','alta','alto', true, 'contato@example.com', 'sim');
select name, tier from public.vendors;
insert into public.controls (id, code, domain, title, question, weight) values
 ('22222222-2222-2222-2222-222222222221','TP-AC-01','acesso','MFA para admins','Exige MFA para acessos administrativos?',5),
 ('22222222-2222-2222-2222-222222222222','TP-DA-01','dados','Criptografia em repouso','Dados ficam criptografados em repouso?',3),
 ('22222222-2222-2222-2222-222222222223','TP-GV-01','governanca','Política','Possui política de segurança aprovada?',2);
insert into public.questionnaires (id, name, vendor_id, tier, framework_ids) values ('33333333-3333-3333-3333-333333333333','Q teste','11111111-1111-1111-1111-111111111111',1, array[gen_random_uuid()]);
insert into public.questionnaire_items values
 ('33333333-3333-3333-3333-333333333333',1,'22222222-2222-2222-2222-222222222221','TP-AC-01','acesso','MFA para admins','Exige MFA?',null,5,'{"ISO27001 A.8.5"}','{}'),
 ('33333333-3333-3333-3333-333333333333',2,'22222222-2222-2222-2222-222222222222','TP-DA-01','dados','Criptografia em repouso','Criptografa?',null,3,'{"ISO27001 A.8.24"}','{}'),
 ('33333333-3333-3333-3333-333333333333',3,'22222222-2222-2222-2222-222222222223','TP-GV-01','governanca','Política','Política?',null,2,'{"ISO27001 A.5.1"}','{}');
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, is_demo)
 values ('44444444-4444-4444-4444-444444444444','33333333-3333-3333-3333-333333333333','11111111-1111-1111-1111-111111111111','Contato','c@example.com', current_date+10,'em_revisao', true);
insert into public.assessment_answers (assessment_id, position, answer, comment) values
 ('44444444-4444-4444-4444-444444444444',1,'nao','Ainda não temos'),('44444444-4444-4444-4444-444444444444',2,'parcial',null),('44444444-4444-4444-4444-444444444444',3,'sim',null);

-- act as analyst A with MFA
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
\echo '--- concluir review (expect 2 findings: TP-AC-01 critico, TP-DA-01 medio)'
select public.review_assessment('44444444-4444-4444-4444-444444444444','concluir');
select control_code, answer, severity, origin, rule_version, due_date - current_date as dias, status from public.findings order by control_code;
\echo '--- direct due_date update (expect permission denied)'
update public.findings set due_date = current_date + 999;
\echo '--- severity change without reason (expect error)'
update public.findings set severity='baixo' where control_code='TP-DA-01';
\echo '--- severity change with reason (expect due recalculated 180)'
update public.findings set severity='baixo', severity_reason='Fornecedor já tem plano aprovado' where control_code='TP-DA-01';
select control_code, severity, due_date - current_date as dias from public.findings where control_code='TP-DA-01';
\echo '--- extend too short reason (expect error)'
select public.extend_finding((select id from public.findings where control_code='TP-AC-01'), current_date+40, 'curto');
\echo '--- extend ok'
select public.extend_finding((select id from public.findings where control_code='TP-AC-01'), current_date+40, 'Fornecedor pediu janela de mudança');
select control_code, due_date - current_date as dias, due_extended from public.findings where control_code='TP-AC-01';
\echo '--- close without note (expect error)'
update public.findings set status='encerrado' where control_code='TP-DA-01';
\echo '--- promote TP-AC-01 to risk'
select public.promote_finding((select id from public.findings where control_code='TP-AC-01'),'seguranca',4,5) is not null as promoted;
select title, inherent_score, residual_score, risk_owner_id is null as no_owner from public.vendor_risks;
select count(*) as links from public.finding_risks;
\echo '--- forge origin on manual insert (expect permission denied)'
insert into public.findings (vendor_id, title, severity, origin) values ('11111111-1111-1111-1111-111111111111','Teste manual','alto','regra');
\echo '--- manual insert ok'
insert into public.findings (vendor_id, title, severity) values ('11111111-1111-1111-1111-111111111111','Achado manual sintético','alto');
select origin, severity, due_date - current_date as dias from public.findings where title='Achado manual sintético';
\echo '--- risk_owner C cannot update findings'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
update public.findings set status='em_tratamento' returning id;
select count(*) as c_sees from public.findings;
\echo 'expected: 0 desde a 040 (dono de risco só vê fornecedores da área dele, de que é dono do negócio ou dono de risco; antes era 3)'
\echo '--- anon: no access'
reset role; set role anon;
select count(*) from public.findings;
reset role;
\echo '--- rerun rule is idempotent (expect 0)'
select public.generate_findings('44444444-4444-4444-4444-444444444444');
select action, entity, actor_role from public.audit_log where entity in ('findings','finding_risks') order by id;
