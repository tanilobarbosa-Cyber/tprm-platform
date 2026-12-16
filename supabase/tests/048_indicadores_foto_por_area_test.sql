-- Manual test for migration 048 (foto diária por área). Throwaway database only: migrations up to
-- 048, run supabase/tests/045_indicadores_tprm_riscos_test.sql first (it creates the people, the
-- areas A and B and the photos of the day), then
--   psql -f supabase/tests/048_indicadores_foto_por_area_test.sql
\set ON_ERROR_STOP 0

\echo '=== 1. A leitura do dia gravou a foto por área (sem indicador em dias nem informativo)'
reset role;
select a.name, s.code, s.value, s.denominator, s.critical_value
  from public.indicator_area_snapshots s join public.business_areas a on a.id = s.area_id
 where a.name like '%045' and s.code in ('TPRM-01', 'TPRM-02', 'TPRM-08', 'RISK-03', 'RISK-05', 'RISK-10')
 order by s.code, a.name;
\echo 'expected: RISK-03 A 1 · B 0 | RISK-05 A 0 · B 2 | RISK-10 A 0 · B 1 | TPRM-01 A 0/1 · B 0/1 | TPRM-02 A 1/2 · B 1/1 | TPRM-08 A 0 · B 1'
\echo '          (a empresa tem RISK-03 = 2 e RISK-05 = 3: o "Risco esquecido 045" não tem fornecedor nem dono com área, então não entra em área nenhuma)'
select count(*) as em_dias_ou_info from public.indicator_area_snapshots s
  join public.indicator_targets t on t.code = s.code where t.unit = 'dias' or t.direction = 'info';
\echo 'expected: 0'

set role authenticated;
\echo '=== 2. Admin lê todas as áreas'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045a1"}',false) \g /dev/null
select count(distinct s.area_id) as areas_admin from public.indicator_area_snapshots s
  join public.business_areas a on a.id = s.area_id where a.name like '%045';
\echo 'expected: 2'

\echo '=== 3. Gestor da área A (dono de risco) lê só a área A'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045b1"}',false) \g /dev/null
select distinct a.name as area_do_dono from public.indicator_area_snapshots s
  join public.business_areas a on a.id = s.area_id;
\echo 'expected: só Área A sintética 045'
select count(*) as foto_empresa from public.indicator_snapshots;
\echo 'expected: 0 (047 continua valendo)'

\echo '=== 4. Ninguém altera nem apaga a foto por área'
reset role;
update public.indicator_area_snapshots set value = 0 where true;
\echo 'expected: ERROR ... a foto diária não muda nem é apagada (append-only)'
delete from public.indicator_area_snapshots where true;
\echo 'expected: ERROR ... a foto diária não muda nem é apagada (append-only)'

\echo '=== 5. Desligado com MFA e anônimo não leem'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045f1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045f1"}',false) \g /dev/null
select count(*) as desligado from public.indicator_area_snapshots;
\echo 'expected: 0'
reset role;
set role anon;
select count(*) from public.indicator_area_snapshots;
\echo 'expected: ERROR ... permission denied for table indicator_area_snapshots'
reset role;
set role authenticated;
select count(*) from public._risk_area_id('45000000-0000-4000-8000-0000000000c1');
\echo 'expected: ERROR ... permission denied for function _risk_area_id'
reset role;
