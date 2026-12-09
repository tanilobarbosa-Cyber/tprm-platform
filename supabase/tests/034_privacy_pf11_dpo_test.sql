-- Manual test for migration 034 (ISO 27701 2019 -> 2025, NIST PF 1.1 and role "dpo").
-- Throwaway database only, synthetic data only. Order:
--   1) migrations up to 033 + the OLD library load (2019 refs)
--   2) this file:                     psql -f 034_privacy_pf11_dpo_test.sql
--   3) migration 034, then supabase/library/biblioteca.sql (new)
--   4) this file again, part B:      psql -v partB=1 -f 034_privacy_pf11_dpo_test.sql
-- Lines marked "expected: ERROR" must fail.
\set ON_ERROR_STOP 0
\if :{?partB}
\else
\echo '=== A. Before 034: custom control mapped to an OLD 27701 ref (2019)'
reset role;
insert into public.controls (code, domain, title, question, origin)
values ('CU-PRI-034', 'privacidade', 'Controle customizado sintético', 'Pergunta sintética de teste da migração 034?', 'customizado')
on conflict (code) do nothing;
insert into public.control_mappings (control_id, requirement_id)
select c.id, r.id from public.controls c, public.framework_requirements r join public.frameworks f on f.id = r.framework_id
where c.code = 'CU-PRI-034' and f.code = 'ISO27701' and r.ref = 'A.7.2.1'
on conflict do nothing;
select count(*) as mapeamento_antigo from public.control_mappings m join public.controls c on c.id = m.control_id where c.code = 'CU-PRI-034';
\echo 'expected: 1'
\endif
\if :{?partB}
\echo '=== B1. After 034 + new library: only 2025 refs, custom mapping kept'
reset role;
select count(*) filter (where r.ref ~ '^(A\.7\.|B\.8\.)') as refs_2019,
       count(*) filter (where r.ref ~ '^A\.[12]\.') as refs_2025
from public.framework_requirements r join public.frameworks f on f.id = r.framework_id where f.code = 'ISO27701';
\echo 'expected: 0 | 11'
select r.ref from public.control_mappings m join public.controls c on c.id = m.control_id
join public.framework_requirements r on r.id = m.requirement_id where c.code = 'CU-PRI-034';
\echo 'expected: A.1.2.2'
select version, mapping_verified from public.frameworks where code = 'ISO27701';
\echo 'expected: 2025 (A.1 controlador, A.2 operador) | f'

\echo '=== B2. NIST PF 1.1 loaded: every requirement answered by at least one control'
select count(distinct r.id) as requisitos, count(distinct r.id) filter (where m.control_id is null) as sem_controle,
       bool_and(f.mapping_verified) as conferido
from public.framework_requirements r join public.frameworks f on f.id = r.framework_id
left join public.control_mappings m on m.requirement_id = r.id where f.code = 'NISTPF';
\echo 'expected: 18 | 0 | t'

\echo '=== B3. Role dpo: member with MFA reads, is not staff, cannot write vendors'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000034d1','encarregado034@example.com') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values ('00000000-0000-0000-0000-0000000034d1','dpo','Encarregado 034 (fictício)')
on conflict (user_id) do update set role = 'dpo';
\echo 'expected: ERROR (role outside the list)'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000034e1','invalido034@example.com') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values ('00000000-0000-0000-0000-0000000034e1','encarregado','Inválido');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000034d1', false),
       set_config('request.jwt.claims', '{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000034d1"}', false);
select public.is_member() as membro, public.is_staff() as staff, public.is_admin() as admin;
\echo 'expected: t | f | f'
\echo 'expected: ERROR (dpo does not write vendors)'
insert into public.vendors (name, service_category) values ('Tentativa DPO', 'SaaS');
\echo '=== B4. dpo cannot do staff actions (found in the UI on 09/12/2026); nothing is left half done'
reset role;
insert into public.vendors (id, name, service_category, is_demo) values ('34343434-0000-4000-8000-000000000001','Fornecedor DPO Sintético','SaaS', true) on conflict do nothing;
create temp table t034 as select count(*) as n from public.audit_log;
grant select on t034 to authenticated;
set role authenticated;
select set_config('request.jwt.claims', '{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000034d1"}', false);
\echo 'expected: ERROR row-level security (vendor_contacts: "dar acesso")'
insert into public.vendor_contacts (vendor_id, name, email) values ('34343434-0000-4000-8000-000000000001','Contato Sintético','c034@example.com');
\echo 'expected: ERROR row-level security (assessments)'
insert into public.assessments (vendor_id) values ('34343434-0000-4000-8000-000000000001');
\echo 'expected: ERROR Somente analista ou admin pode montar questionário'
select public.create_questionnaire('Q dpo', array[]::uuid[], 2, 'saas', '34343434-0000-4000-8000-000000000001', null);
\echo 'expected: ERROR Somente analista ou admin gera o link do plano de ação'
select public.send_action_link('34343434-0000-4000-8000-000000000001');
\echo 'expected: ERROR Somente analista ou admin pode iniciar a avaliação'
select public.start_vendor_assessment(gen_random_uuid());
\echo 'expected: ERROR row-level security (vendor_risks)'
insert into public.vendor_risks (vendor_id, title, category, likelihood, impact) values ('34343434-0000-4000-8000-000000000001','Risco dpo','privacidade',2,2);
reset role;
select (select count(*) from public.audit_log) - (select n from t034) as linhas_novas_na_trilha,
  (select count(*) from public.vendor_contacts where email = 'c034@example.com') as contatos,
  (select count(*) from public.assessments where vendor_id = '34343434-0000-4000-8000-000000000001') as avaliacoes,
  (select count(*) from public.vendor_risks where title = 'Risco dpo') as riscos;
\echo 'expected: 0 | 0 | 0 | 0 (all refused, nothing half done)'
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000034d1', false);
select set_config('request.jwt.claims', '{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000034d1"}', false);
select public.is_member() as membro_sem_mfa;
\echo 'expected: f'
reset role;
\endif
