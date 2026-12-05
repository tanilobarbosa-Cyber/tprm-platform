-- Manual test for migration 020 (risk core). Run on a THROWAWAY database
-- (local Postgres with an auth shim) that has migrations up to 019, never
-- on production. Lines marked "expected: ERROR" must fail. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users (id) values
 ('00000000-0000-0000-0000-0000000020a1'),('00000000-0000-0000-0000-0000000020d1'),
 ('00000000-0000-0000-0000-0000000020b1'),('00000000-0000-0000-0000-0000000020c1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
 ('00000000-0000-0000-0000-0000000020a1','analyst','Analista 020'),('00000000-0000-0000-0000-0000000020d1','admin','Admin 020'),
 ('00000000-0000-0000-0000-0000000020b1','risk_owner','Dono 020'),('00000000-0000-0000-0000-0000000020c1','ciso','CISO 020')
 on conflict do nothing;
insert into public.vendors (id, name, service_category, is_demo) values
 ('20202020-0000-4000-8000-000000000001','Fornecedor Núcleo Sintético','SaaS', true),
 ('20202020-0000-4000-8000-000000000002','Fornecedor Real Sintético','SaaS', false);

create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false),
         set_config('request.jwt.claims', '{"aal":"aal2","sub":"'||p::text||'"}', false); $$;

\echo '=== 1. Backfill: vendor risks are source tprm, is_demo follows the vendor'
insert into public.vendor_risks (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, risk_owner_id)
values ('20202020-0000-4000-8000-000000000001','Risco demo do fornecedor','seguranca',4,4,3,3,'00000000-0000-0000-0000-0000000020b1'),
       ('20202020-0000-4000-8000-000000000002','Risco de fornecedor não demo','seguranca',3,3,2,2,'00000000-0000-0000-0000-0000000020b1');
select title, source, is_demo from public.vendor_risks where title like 'Risco%fornecedor%' order by title;
\echo 'expected: demo -> tprm/t ; não demo -> tprm/f'

\echo '=== 2. Analyst (MFA) rules'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000020a1');
insert into public.vendor_risks (title, category, likelihood, impact, residual_likelihood, residual_impact, created_by, risk_owner_id)
values ('TPRM sem fornecedor','seguranca',3,3,3,3,'00000000-0000-0000-0000-0000000020a1','00000000-0000-0000-0000-0000000020b1');
\echo 'expected: ERROR vendor_risks_tprm_has_vendor'
insert into public.vendor_risks (source, title, category, likelihood, impact, residual_likelihood, residual_impact, created_by)
values ('manual','Risco manual sem dono','seguranca',3,3,3,3,'00000000-0000-0000-0000-0000000020a1');
\echo 'expected: ERROR Risco sem fornecedor precisa de dono'
insert into public.vendor_risks (source, title, category, likelihood, impact, residual_likelihood, residual_impact, created_by, risk_owner_id, is_demo)
values ('manual','Risco manual marcado demo','seguranca',3,3,3,3,'00000000-0000-0000-0000-0000000020a1','00000000-0000-0000-0000-0000000020b1', true);
\echo 'expected: ERROR Só admin marca risco sem fornecedor como demonstração'
insert into public.vendor_risks (source, source_ref, title, category, likelihood, impact, residual_likelihood, residual_impact, created_by, risk_owner_id)
values ('privacidade','RIPD-0001 (sintético)','Dado sensível sem RIPD','privacidade',4,4,3,4,'00000000-0000-0000-0000-0000000020a1','00000000-0000-0000-0000-0000000020b1');
\echo 'expected: INSERT ok'
update public.vendor_risks set source = 'manual' where title = 'Dado sensível sem RIPD';
\echo 'expected: ERROR A origem do risco não muda'
update public.vendor_risks set vendor_id = '20202020-0000-4000-8000-000000000002' where title = 'Dado sensível sem RIPD';
\echo 'expected: ERROR O fornecedor do risco não muda'
update public.vendor_risks set is_demo = true where title = 'Dado sensível sem RIPD';
select is_demo from public.vendor_risks where title = 'Dado sensível sem RIPD';
\echo 'expected: f (is_demo cannot be flipped)'
select source, vendor_name, title, residual_score, residual_level from public.risk_register order by title;
\echo 'expected: 3 rows; privacidade row with empty vendor_name, residual 12 alto'

\echo '=== 3. Risks are never deleted from the app (not even admin)'
select pg_temp.as_user('00000000-0000-0000-0000-0000000020d1');
delete from public.vendor_risks where title = 'Dado sensível sem RIPD';
\echo 'expected: ERROR permission denied'

\echo '=== 4. Acceptance works for a risk without vendor (owner level only, 12 x 3 = residual 12 -> owner + CISO)'
select pg_temp.as_user('00000000-0000-0000-0000-0000000020a1');
insert into public.risk_acceptances (risk_id, justification, valid_until)
select id, 'Aceite sintético de risco de privacidade sem fornecedor', current_date + 90 from public.vendor_risks where title = 'Dado sensível sem RIPD';
select a.required_levels, a.status from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title = 'Dado sensível sem RIPD';
\echo 'expected: {owner,ciso} pendente'
select pg_temp.as_user('00000000-0000-0000-0000-0000000020b1');
select count(*) as fila_dono from public.my_pending_approvals();
insert into public.acceptance_approvals (acceptance_id, level, decision)
select a.id, 'owner', 'aprovado' from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title = 'Dado sensível sem RIPD';
select pg_temp.as_user('00000000-0000-0000-0000-0000000020c1');
insert into public.acceptance_approvals (acceptance_id, level, decision)
select a.id, 'ciso', 'aprovado' from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title = 'Dado sensível sem RIPD';
reset role;
select a.status, r.status as risk_status from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where r.title = 'Dado sensível sem RIPD';
\echo 'expected: aprovado / aceito'

\echo '=== 5. Anon reads only demo risks; risk_register is not for anon'
set role anon;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
select title from public.vendor_risks order by title;
\echo 'expected: only "Risco demo do fornecedor"'
select count(*) from public.risk_register;
\echo 'expected: ERROR permission denied'
reset role;

\echo '=== 6. Deleting a vendor with risks is blocked (risk does not die with the vendor)'
delete from public.vendors where id = '20202020-0000-4000-8000-000000000002';
\echo 'expected: ERROR violates foreign key constraint vendor_risks_vendor_id_fkey'

\echo '=== 7. Demo purge still works (admin with MFA) and also removes vendor-less demo risks'
insert into public.vendor_risks (source, title, category, likelihood, impact, residual_likelihood, residual_impact, risk_owner_id, is_demo)
values ('manual','Risco demo sem fornecedor','continuidade',2,2,2,2,'00000000-0000-0000-0000-0000000020b1', true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000020d1');
select public.purge_demo_data() as vendors_removed;
reset role;
select title from public.vendor_risks where title in ('Risco demo do fornecedor','Risco demo sem fornecedor','Dado sensível sem RIPD','Risco de fornecedor não demo') order by title;
\echo 'expected: only "Dado sensível sem RIPD" and "Risco de fornecedor não demo" remain'
select count(*) > 0 as audit_has_core_rows from public.audit_log where entity = 'vendor_risks' and after ->> 'source' = 'privacidade';
\echo 'expected: t'
