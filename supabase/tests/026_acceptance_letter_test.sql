-- Manual test for migration 026 (acceptance letter). Throwaway database only,
-- with migrations up to 026. Lines marked "expected: ERROR" must fail. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000026a1'),('00000000-0000-0000-0000-0000000026b1'),('00000000-0000-0000-0000-0000000026c1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
 ('00000000-0000-0000-0000-0000000026a1','analyst','Analista 026'),('00000000-0000-0000-0000-0000000026b1','risk_owner','Dono 026'),
 ('00000000-0000-0000-0000-0000000026c1','ciso','CISO 026') on conflict do nothing;
insert into public.vendors (id, name, service_category, is_demo) values ('26262626-0000-4000-8000-000000000001','Fornecedor Carta Sintético','SaaS', true);
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, risk_owner_id, created_by)
values ('26262626-0000-4000-8000-000000000011','26262626-0000-4000-8000-000000000001','Risco da carta','continuidade',4,4,3,4,'00000000-0000-0000-0000-0000000026b1','00000000-0000-0000-0000-0000000026a1');
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false), set_config('request.jwt.claims', '{"aal":"aal2","sub":"'||p::text||'"}', false); $$;

\echo '=== 1. Request needs compensating controls'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000026a1');
insert into public.risk_acceptances (risk_id, justification, valid_until) values ('26262626-0000-4000-8000-000000000011','Justificativa sintética do aceite de continuidade', current_date + 90);
\echo 'expected: ERROR Informe os controles compensatórios'
insert into public.risk_acceptances (risk_id, justification, compensating_controls, valid_until) values ('26262626-0000-4000-8000-000000000011','Justificativa sintética do aceite de continuidade','Contingência manual testada e SLA com multa contratual', current_date + 90);
select required_levels from public.risk_acceptances where risk_id = '26262626-0000-4000-8000-000000000011';
\echo 'expected: {owner,ciso} (residual 12, appetite 12)'

\echo '=== 2. No letter until the last level signs'
select pg_temp.as_user('00000000-0000-0000-0000-0000000026b1');
insert into public.acceptance_approvals (acceptance_id, level, decision) select id, 'owner', 'aprovado' from public.risk_acceptances where risk_id = '26262626-0000-4000-8000-000000000011';
select count(*) as cartas from public.risk_acceptance_letters l join public.risk_acceptances a on a.id = l.acceptance_id where a.risk_id = '26262626-0000-4000-8000-000000000011';
\echo 'expected: 0'
select pg_temp.as_user('00000000-0000-0000-0000-0000000026c1');
insert into public.acceptance_approvals (acceptance_id, level, decision, note) select id, 'ciso', 'aprovado', 'De acordo com as condições' from public.risk_acceptances where risk_id = '26262626-0000-4000-8000-000000000011';
select l.snapshot #>> '{risk,title}' as risco, l.snapshot #>> '{risk,residual,score}' as residual, l.snapshot #>> '{appetite,max_residual}' as apetite,
       l.snapshot #>> '{acceptance,compensating_controls}' as compensatorios, l.snapshot #>> '{acceptance,requested_by}' as pedido_por,
       jsonb_array_length(l.snapshot -> 'signatures') as assinaturas,
       l.sha256 = encode(sha256(convert_to(l.snapshot::text, 'UTF8')), 'hex') as hash_confere
  from public.risk_acceptance_letters l join public.risk_acceptances a on a.id = l.acceptance_id where a.risk_id = '26262626-0000-4000-8000-000000000011';
\echo 'expected: Risco da carta / 12 / 12 / Contingência... / Analista 026 / 2 / t'

\echo '=== 3. Letter is frozen'
reset role;
update public.vendor_risks set title = 'Título mudado depois' where id = '26262626-0000-4000-8000-000000000011';
select snapshot #>> '{risk,title}' from public.risk_acceptance_letters l join public.risk_acceptances a on a.id = l.acceptance_id where a.risk_id = '26262626-0000-4000-8000-000000000011';
\echo 'expected: Risco da carta'
update public.risk_acceptance_letters set sha256 = 'x';
\echo 'expected: ERROR Carta de aceite não pode ser alterada'
delete from public.risk_acceptance_letters;
\echo 'expected: ERROR Carta de aceite não pode ser alterada'
