-- Manual test for migration 047. Throwaway database only: migrations up to 047, run the 045 test
-- first (it creates the people and the photos of the day), then
--   psql -f supabase/tests/047_foto_indicadores_sem_dono_risco_test.sql
\set ON_ERROR_STOP 0
set role authenticated;

\echo '=== 1. Admin lê a foto diária'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045a1"}',false) \g /dev/null
select count(*) > 0 as admin_le from public.indicator_snapshots;
\echo 'expected: t'

\echo '=== 2. CISO lê a foto diária'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045c1"}',false) \g /dev/null
select count(*) > 0 as ciso_le from public.indicator_snapshots;
\echo 'expected: t'

\echo '=== 3. Dono de risco não lê (vê só o próprio escopo pelas funções)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045b1"}',false) \g /dev/null
select count(*) as dono_le from public.indicator_snapshots;
\echo 'expected: 0'
select count(*) as dono_ainda_ve_indicadores from public.tprm_risk_indicators();
\echo 'expected: 20 (a função continua funcionando e gravando a foto)'

\echo '=== 4. Admin desligado com MFA não lê'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045f1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045f1"}',false) \g /dev/null
select count(*) as desligado_le from public.indicator_snapshots;
\echo 'expected: 0'
reset role;
