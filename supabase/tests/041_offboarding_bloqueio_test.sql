-- Manual test for migration 041 (offboarding: fornecedor não é encerrado com risco aberto).
-- Throwaway database only, synthetic data only: migrations up to 041, then
--   psql -f supabase/tests/041_offboarding_bloqueio_test.sql
-- Each block prints the expected result right below it. Recusas aparecem como ERROR.
\set ON_ERROR_STOP 0

reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000041a1', 'analista41@example.com'),
  ('00000000-0000-0000-0000-0000000041b1', 'dono41@example.com')
on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
  ('00000000-0000-0000-0000-0000000041a1', 'analyst',    'Analista 041 (fictício)'),
  ('00000000-0000-0000-0000-0000000041b1', 'risk_owner', 'Dono 041 (fictício)')
on conflict (user_id) do update set role = excluded.role, is_active = true;
-- F1: ativo, com um risco em tratamento. F2: planejado, sem risco (desistência antes de contratar).
insert into public.vendors (id, name, service_category, is_demo, status) values
  ('41000000-0000-4000-8000-0000000000f1', 'Call Center Sintético 041', 'SaaS', true, 'ativo'),
  ('41000000-0000-4000-8000-0000000000f2', 'Planejado Sintético 041', 'SaaS', true, 'planejado')
on conflict (id) do nothing;
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, status, risk_owner_id, is_demo) values
  ('41000000-0000-4000-8000-0000000000e1', '41000000-0000-4000-8000-0000000000f1', 'Dados retidos 041', 'privacidade', 4, 4, 4, 4, 'em_tratamento', '00000000-0000-0000-0000-0000000041b1', true)
on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000041a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000041a1"}',false) \g /dev/null

\echo '=== 1. Ativo direto para encerrado'
update public.vendors set status = 'encerrado' where id = '41000000-0000-4000-8000-0000000000f1';
\echo 'expected: ERROR Encerramento do fornecedor: passe antes por "Em offboarding"'

\echo '=== 2. Em offboarding, com risco em tratamento'
update public.vendors set status = 'em_offboarding' where id = '41000000-0000-4000-8000-0000000000f1';
\echo 'expected: UPDATE 1'
update public.vendors set status = 'encerrado' where id = '41000000-0000-4000-8000-0000000000f1';
\echo 'expected: ERROR Fornecedor com risco aberto não pode ser encerrado: trate 1 risco(s)'

\echo '=== 3. Encerrar o risco por fora da função'
update public.vendor_risks set status = 'encerrado' where id = '41000000-0000-4000-8000-0000000000e1';
\echo 'expected: ERROR Para encerrar o risco use "Encerrar risco"'
update public.vendor_risks set closure_reason = 'forjado' where id = '41000000-0000-4000-8000-0000000000e1';
select closure_reason from public.vendor_risks where id = '41000000-0000-4000-8000-0000000000e1';
\echo 'expected: UPDATE 1, mas closure_reason continua vazio (campo só muda pela função)'

\echo '=== 4. Função sem motivo e sem evidência'
select public.close_vendor_risk('41000000-0000-4000-8000-0000000000e1', 'curto');
\echo 'expected: ERROR Informe o motivo do encerramento'
select public.close_vendor_risk('41000000-0000-4000-8000-0000000000e1', 'Contrato terminou e dados foram devolvidos');
\echo 'expected: ERROR Informe a evidência do encerramento (fornecedor em offboarding)'

\echo '=== 5. Dono de risco não encerra risco'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000041b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000041b1"}',false) \g /dev/null
select public.close_vendor_risk('41000000-0000-4000-8000-0000000000e1', 'Contrato terminou e dados foram devolvidos', 'CERT-041 (fictício)');
\echo 'expected: ERROR Somente analista ou admin encerra o risco'

\echo '=== 6. Analista encerra com motivo e evidência, depois encerra o fornecedor'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000041a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000041a1"}',false) \g /dev/null
select public.close_vendor_risk('41000000-0000-4000-8000-0000000000e1', 'Contrato terminou e dados foram devolvidos', 'CERT-041 (fictício)');
select status, closed_by = '00000000-0000-0000-0000-0000000041a1' as quem, closure_evidence, closed_at is not null as quando
  from public.vendor_risks where id = '41000000-0000-4000-8000-0000000000e1';
\echo 'expected: encerrado | t | CERT-041 (fictício) | t'
select public.close_vendor_risk('41000000-0000-4000-8000-0000000000e1', 'Encerrar de novo o mesmo risco', 'x-041');
\echo 'expected: ERROR Este risco não pode ser encerrado'
update public.vendors set status = 'encerrado' where id = '41000000-0000-4000-8000-0000000000f1';
\echo 'expected: UPDATE 1'

\echo '=== 7. Fornecedor que nunca foi ativo e não tem risco: encerra direto'
update public.vendors set status = 'encerrado' where id = '41000000-0000-4000-8000-0000000000f2';
\echo 'expected: UPDATE 1'

\echo '=== 8. Trilha'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
select count(*) filter (where entity = 'vendor_risks' and after->>'status' = 'encerrado' and after->>'closure_reason' is not null) as risco_encerrado,
       count(*) filter (where entity = 'vendors' and after->>'status' = 'encerrado') as fornecedores_encerrados
  from public.audit_log
 where entity_id like '41000000-0000-4000-8000-0000000000%';
\echo 'expected: 1 | 2'

\echo '=== Limpeza (como dono do banco; na homologação nada disso roda)'
delete from public.risk_acceptances where risk_id::text like '41000000-0000-4000-8000-0000000000%';
delete from public.vendor_risks where id::text like '41000000-0000-4000-8000-0000000000%';
delete from public.notifications where vendor_id::text like '41000000-0000-4000-8000-0000000000%';
delete from public.vendors where id::text like '41000000-0000-4000-8000-0000000000%';
delete from public.profiles where user_id::text like '00000000-0000-0000-0000-0000000041%';
delete from auth.users where id::text like '00000000-0000-0000-0000-0000000041%';
