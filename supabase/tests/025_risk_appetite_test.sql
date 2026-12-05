-- Manual test for migration 025 (risk appetite). Run on a THROWAWAY database
-- (local Postgres with an auth shim) with migrations up to 025, never on
-- production. Lines marked "expected: ERROR" must fail. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users (id) values
 ('00000000-0000-0000-0000-0000000025a1'),('00000000-0000-0000-0000-0000000025d1'),('00000000-0000-0000-0000-0000000025b1'),
 ('00000000-0000-0000-0000-0000000025c1'),('00000000-0000-0000-0000-0000000025e1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
 ('00000000-0000-0000-0000-0000000025a1','analyst','Analista 025'),('00000000-0000-0000-0000-0000000025d1','admin','Admin 025'),
 ('00000000-0000-0000-0000-0000000025b1','risk_owner','Dono 025'),('00000000-0000-0000-0000-0000000025c1','ciso','CISO 025'),
 ('00000000-0000-0000-0000-0000000025e1','committee','Comitê 025') on conflict do nothing;
insert into public.vendors (id, name, service_category, is_demo) values ('25252525-0000-4000-8000-000000000001','Fornecedor Apetite Sintético','SaaS', true);

create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false),
         set_config('request.jwt.claims', '{"aal":"aal2","sub":"'||p::text||'"}', false); $$;

\echo '=== 1. Initial synthetic appetite'
select category, max_residual, status from public.risk_appetite order by category;
\echo 'expected: 5 categories vigente (concentracao 12, continuidade 12, privacidade 6, regulatorio 6, seguranca 9)'

\echo '=== 2. Out-of-scope categories refuse NEW risks'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000025a1');
insert into public.vendor_risks (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, created_by, risk_owner_id)
values ('25252525-0000-4000-8000-000000000001','Risco financeiro sintético','financeiro',3,3,3,3,'00000000-0000-0000-0000-0000000025a1','00000000-0000-0000-0000-0000000025b1');
\echo 'expected: ERROR Categoria fora do escopo'
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, created_by, risk_owner_id) values
 ('25252525-0000-4000-8000-000000000001','25252525-0000-4000-8000-000000000001','A1 segurança residual 8','seguranca',4,4,2,4,'00000000-0000-0000-0000-0000000025a1','00000000-0000-0000-0000-0000000025b1'),
 ('25252525-0000-4000-8000-000000000002','25252525-0000-4000-8000-000000000001','A2 privacidade residual 8','privacidade',4,4,2,4,'00000000-0000-0000-0000-0000000025a1','00000000-0000-0000-0000-0000000025b1');
\echo 'expected: INSERT ok'

\echo '=== 3. Acceptance: within appetite = owner only; above appetite = owner + committee, max 3 months'
insert into public.risk_acceptances (risk_id, justification, valid_until) values
 ('25252525-0000-4000-8000-000000000001','Aceite sintético dentro do apetite de segurança', current_date + 300);
insert into public.risk_acceptances (risk_id, justification, valid_until) values
 ('25252525-0000-4000-8000-000000000002','Aceite sintético acima do apetite de privacidade', current_date + 300);
\echo 'expected: ERROR Validade ... no máximo 3 meses'
insert into public.risk_acceptances (risk_id, justification, valid_until) values
 ('25252525-0000-4000-8000-000000000002','Aceite sintético acima do apetite de privacidade', current_date + 60);
select r.title, a.required_levels, a.above_appetite from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id
 where r.vendor_id = '25252525-0000-4000-8000-000000000001' order by r.title;
\echo 'expected: A1 {owner} f ; A2 {owner,committee} t'
select title, appetite, above_appetite from public.risk_register where vendor_id = '25252525-0000-4000-8000-000000000001' order by title;
\echo 'expected: A1 9 f ; A2 6 t'

\echo '=== 4. Approve A1 (owner) so it becomes accepted'
select pg_temp.as_user('00000000-0000-0000-0000-0000000025b1');
insert into public.acceptance_approvals (acceptance_id, level, decision)
select id, 'owner', 'aprovado' from public.risk_acceptances where risk_id = '25252525-0000-4000-8000-000000000001';
reset role;
select status from public.vendor_risks where id = '25252525-0000-4000-8000-000000000001';
\echo 'expected: aceito'

\echo '=== 5. Who may propose and decide'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000025a1');
select public.propose_risk_appetite('seguranca', 6::smallint, 'Declaração sintética de apetite para teste', 'Analista não pode propor apetite');
\echo 'expected: ERROR Só o CISO propõe'
select pg_temp.as_user('00000000-0000-0000-0000-0000000025d1');
select public.propose_risk_appetite('seguranca', 6::smallint, 'Declaração sintética de apetite para teste', 'Admin técnico não propõe apetite');
\echo 'expected: ERROR Só o CISO propõe (admin é papel técnico)'
select pg_temp.as_user('00000000-0000-0000-0000-0000000025c1');
select public.propose_risk_appetite('seguranca', 6::smallint, 'Declaração sintética de apetite para teste', 'Reduzir apetite de segurança após incidentes sintéticos') is not null as proposto;
select public.propose_risk_appetite('seguranca', 5::smallint, 'Declaração sintética de apetite para teste', 'Segunda proposta para a mesma categoria');
\echo 'expected: ERROR Já existe proposta pendente'
select public.decide_risk_appetite((select id from public.risk_appetite where status = 'proposto'), true, 'CISO tentando aprovar');
\echo 'expected: ERROR Só o comitê aprova'
update public.risk_appetite set max_residual = 3 where status = 'vigente' and category = 'seguranca';
\echo 'expected: ERROR permission denied'
select pg_temp.as_user('00000000-0000-0000-0000-0000000025e1');
select public.decide_risk_appetite((select id from public.risk_appetite where status = 'proposto'), true, 'curto');
\echo 'expected: ERROR Justificativa obrigatória'
select public.decide_risk_appetite((select id from public.risk_appetite where status = 'proposto'), true, 'Comitê aprova apetite menor para segurança');
reset role;
select max_residual, status, superseded_at is not null as encerrado, next_review_at > current_date as revisao_futura from public.risk_appetite where category = 'seguranca' order by proposed_at;
\echo 'expected: 9 substituido t t ; 6 vigente f t'

\echo '=== 6. Lower appetite voids the owner-only acceptance of A1 (residual 8 > 6)'
select r.status, a.status, a.closed_reason from public.vendor_risks r join public.risk_acceptances a on a.risk_id = r.id
 where r.id = '25252525-0000-4000-8000-000000000001';
\echo 'expected: aberto / invalidado / "Apetite de seguranca mudou para 6: aceite exige o comitê"'

\echo '=== 7. Proposer never decides; appetite is never deleted'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000025c1');
select public.propose_risk_appetite('regulatorio', 9::smallint, 'Declaração sintética de apetite para teste', 'CISO propõe para teste de segregação') is not null as proposto;
reset role;
update public.profiles set role = 'committee' where user_id = '00000000-0000-0000-0000-0000000025c1';
set role authenticated;
select public.decide_risk_appetite((select id from public.risk_appetite where status = 'proposto'), true, 'Mesmo usuário tentando aprovar a própria proposta');
\echo 'expected: ERROR Segregação de funções: quem propôs o apetite não aprova'
reset role;
delete from public.risk_appetite where category = 'regulatorio';
\echo 'expected: ERROR Apetite de risco não é apagado'
select count(*) >= 3 as trilha from public.audit_log where entity = 'risk_appetite';
\echo 'expected: t'
