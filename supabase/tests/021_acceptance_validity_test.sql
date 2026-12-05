-- Manual test for migration 021 (acceptance validity). Run on a THROWAWAY
-- database (local Postgres with an auth shim) with migrations up to 021,
-- never on production. Lines marked "expected: ERROR" must fail. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users (id) values
 ('00000000-0000-0000-0000-0000000021a1'),('00000000-0000-0000-0000-0000000021d1'),
 ('00000000-0000-0000-0000-0000000021b1'),('00000000-0000-0000-0000-0000000021b2'),('00000000-0000-0000-0000-0000000021c1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
 ('00000000-0000-0000-0000-0000000021a1','analyst','Analista 021'),('00000000-0000-0000-0000-0000000021d1','admin','Admin 021'),
 ('00000000-0000-0000-0000-0000000021b1','risk_owner','Dono 021'),('00000000-0000-0000-0000-0000000021b2','risk_owner','Gestor 021'),
 ('00000000-0000-0000-0000-0000000021c1','ciso','CISO 021') on conflict do nothing;
insert into public.business_areas (id, name, manager_id) values ('21212121-0000-4000-8000-0000000000a1','Área 021','00000000-0000-0000-0000-0000000021b2');
insert into public.vendors (id, name, service_category, is_demo) values
 ('21212121-0000-4000-8000-000000000001','Fornecedor Validade Sintético','SaaS', true),
 ('21212121-0000-4000-8000-000000000002','Fornecedor Sem Dono Sintético','SaaS', true);
-- risks (created by the analyst, owned by Dono 021)
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, risk_owner_id, created_by) values
 ('21212121-0000-4000-8000-000000000001','21212121-0000-4000-8000-000000000001','R1 aceite vencido','seguranca',3,3,2,2,'00000000-0000-0000-0000-0000000021b1','00000000-0000-0000-0000-0000000021a1'),
 ('21212121-0000-4000-8000-000000000002','21212121-0000-4000-8000-000000000001','R2 pedido vencido','seguranca',3,3,2,2,'00000000-0000-0000-0000-0000000021b1','00000000-0000-0000-0000-0000000021a1'),
 ('21212121-0000-4000-8000-000000000003','21212121-0000-4000-8000-000000000001','R3 residual sobe','seguranca',5,5,2,2,'00000000-0000-0000-0000-0000000021b1','00000000-0000-0000-0000-0000000021a1'),
 ('21212121-0000-4000-8000-000000000004','21212121-0000-4000-8000-000000000001','R4 vira crítico','seguranca',3,3,2,2,'00000000-0000-0000-0000-0000000021b1','00000000-0000-0000-0000-0000000021a1'),
 ('21212121-0000-4000-8000-000000000005','21212121-0000-4000-8000-000000000001','R5 rejeição','seguranca',3,3,2,2,'00000000-0000-0000-0000-0000000021b1','00000000-0000-0000-0000-0000000021a1');
-- seed path (SQL Editor): approved acceptances for R1 (already past validity), R3, R4; pending for R2 (past validity)
insert into public.risk_acceptances (risk_id, justification, valid_until, status, requested_by, required_levels) values
 ('21212121-0000-4000-8000-000000000001','Aceite sintético que já venceu ontem para teste', current_date - 1, 'aprovado','00000000-0000-0000-0000-0000000021a1','{owner}'),
 ('21212121-0000-4000-8000-000000000002','Pedido sintético que ninguém assinou a tempo', current_date - 1, 'pendente','00000000-0000-0000-0000-0000000021a1','{owner}'),
 ('21212121-0000-4000-8000-000000000003','Aceite sintético válido de risco que vai piorar', current_date + 60, 'aprovado','00000000-0000-0000-0000-0000000021a1','{owner}'),
 ('21212121-0000-4000-8000-000000000004','Aceite sintético válido sem nível do comitê', current_date + 60, 'aprovado','00000000-0000-0000-0000-0000000021a1','{owner}');
select title, status from public.vendor_risks where title ~ '^R[1-4] ' order by title;
\echo 'expected: R1, R3, R4 aceito; R2 aberto'

create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false),
         set_config('request.jwt.claims', '{"aal":"aal2","sub":"'||p::text||'"}', false); $$;

\echo '=== 1. Pending request past validity: not in the queue and cannot be signed'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000021b1');
select count(*) as na_fila from public.my_pending_approvals() where risk_id = '21212121-0000-4000-8000-000000000002';
\echo 'expected: 0'
insert into public.acceptance_approvals (acceptance_id, level, decision)
select id, 'owner', 'aprovado' from public.risk_acceptances where risk_id = '21212121-0000-4000-8000-000000000002';
\echo 'expected: ERROR Validade do aceite já passou'

\echo '=== 2. Only admin or the scheduler expires'
select pg_temp.as_user('00000000-0000-0000-0000-0000000021a1');
select public.expire_risk_acceptances();
\echo 'expected: ERROR Somente admin ou a rotina diária'
select pg_temp.as_user('00000000-0000-0000-0000-0000000021d1');
select public.expire_risk_acceptances() as vencidos;
\echo 'expected: >= 2'
reset role;
select r.title, r.status, r.response, r.next_review_at = (now() at time zone 'America/Sao_Paulo')::date as revisar_hoje, a.status as aceite, a.closed_reason
from public.vendor_risks r join public.risk_acceptances a on a.risk_id = r.id where r.title ~ '^R[12] ' order by r.title;
\echo 'expected: R1 aberto/tratar/t/vencido "Validade do aceite terminou"; R2 aberto/.../vencido "Pedido não foi assinado..."'

\echo '=== 3. Residual goes down: acceptance stays; goes up: invalidated, risk back to aberto'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000021a1');
update public.vendor_risks set residual_likelihood = 1 where id = '21212121-0000-4000-8000-000000000003';
select r.status, a.status from public.vendor_risks r join public.risk_acceptances a on a.risk_id = r.id where r.id = '21212121-0000-4000-8000-000000000003';
\echo 'expected: aceito / aprovado'
update public.vendor_risks set residual_likelihood = 4, residual_impact = 4 where id = '21212121-0000-4000-8000-000000000003';
select r.status, r.residual_score, r.next_review_at = (now() at time zone 'America/Sao_Paulo')::date as revisar_hoje, a.status, a.closed_reason from public.vendor_risks r join public.risk_acceptances a on a.risk_id = r.id where r.id = '21212121-0000-4000-8000-000000000003';
\echo 'expected: aberto / 16 / invalidado / "Residual subiu de 2 para 16 depois do pedido"'

\echo '=== 4. Vendor becomes critical: owner-only acceptance is void'
reset role;
update public.vendors set is_critical = true, critical_justification = 'Fornecedor sintético passou a crítico' where id = '21212121-0000-4000-8000-000000000001';
select r.status, r.next_review_at = (now() at time zone 'America/Sao_Paulo')::date as revisar_hoje, a.status, a.closed_reason from public.vendor_risks r join public.risk_acceptances a on a.risk_id = r.id where r.id = '21212121-0000-4000-8000-000000000004';
\echo 'expected: aberto / invalidado / "Fornecedor passou a crítico..."'

\echo '=== 5. Rejection needs a reason'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000021a1');
insert into public.risk_acceptances (risk_id, justification, valid_until)
values ('21212121-0000-4000-8000-000000000005','Pedido sintético para testar rejeição', current_date + 30);
select required_levels from public.risk_acceptances where risk_id = '21212121-0000-4000-8000-000000000005';
\echo 'expected: {owner,committee} (vendor is critical now)'
select pg_temp.as_user('00000000-0000-0000-0000-0000000021b1');
insert into public.acceptance_approvals (acceptance_id, level, decision)
select id, 'owner', 'rejeitado' from public.risk_acceptances where risk_id = '21212121-0000-4000-8000-000000000005';
\echo 'expected: ERROR Justificativa obrigatória ... para rejeitar'
insert into public.acceptance_approvals (acceptance_id, level, decision, note)
select id, 'owner', 'rejeitado', 'Controle compensatório não comprovado' from public.risk_acceptances where risk_id = '21212121-0000-4000-8000-000000000005';
reset role;
select status from public.risk_acceptances where risk_id = '21212121-0000-4000-8000-000000000005';
\echo 'expected: rejeitado'

\echo '=== 6. A person who signed or requested cannot be deleted'
delete from auth.users where id = '00000000-0000-0000-0000-0000000021b1';
\echo 'expected: ERROR foreign key (signature / owner)'
delete from auth.users where id = '00000000-0000-0000-0000-0000000021a1';
\echo 'expected: ERROR foreign key (requested_by / created_by)'

\echo '=== 7. First business owner needs a reason unless it is the area manager'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000021a1');
update public.vendors set business_owner_id = '00000000-0000-0000-0000-0000000021b1' where id = '21212121-0000-4000-8000-000000000002';
\echo 'expected: ERROR Justificativa obrigatória ... para definir o dono de negócio'
update public.vendors set business_owner_id = '00000000-0000-0000-0000-0000000021b1', owner_change_reason = 'Dono sintético definido para teste'
 where id = '21212121-0000-4000-8000-000000000002';
select business_owner_id is not null as tem_dono from public.vendors where id = '21212121-0000-4000-8000-000000000002';
\echo 'expected: t'
reset role;
update public.vendors set business_owner_id = null, owner_change_reason = null where id = '21212121-0000-4000-8000-000000000002';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000021a1');
update public.vendors set area_id = '21212121-0000-4000-8000-0000000000a1' where id = '21212121-0000-4000-8000-000000000002';
reset role;
select p.display_name from public.vendors v join public.profiles p on p.user_id = v.business_owner_id where v.id = '21212121-0000-4000-8000-000000000002';
\echo 'expected: Gestor 021 (area manager, automatic, no reason needed)'

\echo '=== 8. Register shows current and last closed acceptance'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000021a1');
select title, status, acceptance_status, last_closed_acceptance_status from public.risk_register where title ~ '^R[1-5] ' order by title;
\echo 'expected: R1..R4 aberto with last_closed vencido/vencido/invalidado/invalidado; R5 aberto, no current acceptance'
reset role;
select count(*) >= 4 as trilha from public.audit_log where entity = 'risk_acceptances' and after ->> 'status' in ('vencido','invalidado');
\echo 'expected: t'
