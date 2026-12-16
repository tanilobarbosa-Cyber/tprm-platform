-- Manual test for migration 044 (perfil desligado não passa nas checagens de papel). Throwaway
-- database only, synthetic data only: migrations up to 044, then
--   psql -f supabase/tests/044_papel_nulo_nao_passa_test.sql
-- Each block prints the expected result right below it. Before 044, blocks 1 to 5 passed
-- (the call went through) for a deactivated person with a valid MFA session.
\set ON_ERROR_STOP 0

reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000044c1', 'ciso44@example.com'),
  ('00000000-0000-0000-0000-0000000044c2', 'comite44@example.com'),
  ('00000000-0000-0000-0000-0000000044c3', 'ex-comite44@example.com'),
  ('00000000-0000-0000-0000-0000000044a1', 'ex-admin44@example.com'),
  ('00000000-0000-0000-0000-0000000044a2', 'ex-analista44@example.com'),
  ('00000000-0000-0000-0000-0000000044d1', 'ex-dpo44@example.com'),
  ('00000000-0000-0000-0000-0000000044e1', 'visitante-vencido44@example.com')
on conflict do nothing;
insert into public.profiles (user_id, role, display_name, is_active, access_expires_at) values
  ('00000000-0000-0000-0000-0000000044c1', 'ciso',      'CISO 044 (fictício)',               true,  null),
  ('00000000-0000-0000-0000-0000000044c2', 'committee', 'Comitê 044 (fictício)',             true,  null),
  ('00000000-0000-0000-0000-0000000044c3', 'committee', 'Ex-comitê 044 (fictício)',          false, null),
  ('00000000-0000-0000-0000-0000000044a1', 'admin',     'Ex-admin 044 (fictício)',           false, null),
  ('00000000-0000-0000-0000-0000000044a2', 'analyst',   'Ex-analista 044 (fictício)',        false, null),
  ('00000000-0000-0000-0000-0000000044d1', 'dpo',       'Ex-Encarregado 044 (fictício)',     false, null),
  ('00000000-0000-0000-0000-0000000044e1', 'visitante', 'Visitante vencido 044 (fictício)',  true,  now() - interval '1 day')
on conflict (user_id) do update set role = excluded.role, is_active = excluded.is_active, access_expires_at = excluded.access_expires_at;
insert into public.risk_appetite (id, category, max_residual, statement, rationale, status, proposed_by) values
  ('44000000-0000-4000-8000-000000000001', 'privacidade', 20, 'Apetite frouxo proposto (sintético 044)',
   'Proposta sintética para o teste 044', 'proposto', '00000000-0000-0000-0000-0000000044c1')
on conflict (id) do nothing;

set role authenticated;
\echo '=== 0. Helpers com perfil desligado: false, nunca nulo'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000044a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000044a1"}',false) \g /dev/null
select public.app_role() is null as papel_nulo, public.is_admin() as is_admin, public.is_staff() as is_staff,
       public.is_member() as is_member, public.can_read_ropa_all() as le_ropa, public.sees_all_vendors() as ve_todos;
\echo 'expected: t | f | f | f | f | f'

\echo '=== 1. Ex-comitê com MFA não aprova apetite'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000044c3',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000044c3"}',false) \g /dev/null
select public.decide_risk_appetite('44000000-0000-4000-8000-000000000001', true, 'Aprovado por quem foi desligado');
\echo 'expected: ERROR ... Só o comitê aprova o apetite de risco'

\echo '=== 2. Ex-admin não troca gestor nem apaga a demo'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000044a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000044a1"}',false) \g /dev/null
select public.set_area_manager(gen_random_uuid(), null, 'Troca feita por ex-admin');
\echo 'expected: ERROR ... Somente admin com MFA pode trocar o gestor da área'
select public.purge_demo_data();
\echo 'expected: ERROR ... Somente admin com MFA pode limpar os dados de demonstração'

\echo '=== 3. Ex-analista não encerra risco'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000044a2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000044a2"}',false) \g /dev/null
select public.close_vendor_risk(gen_random_uuid(), 'Encerrado por ex-analista', null);
\echo 'expected: ERROR ... Somente analista ou admin encerra o risco'

\echo '=== 4. Ex-Encarregado não conclui triagem nem define papel do fornecedor'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000044d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000044d1"}',false) \g /dev/null
select public.conclude_ripd_screening(gen_random_uuid(), 'Parecer de quem foi desligado 044', 3, 3);
\echo 'expected: ERROR ... RIPD: só o Encarregado (com MFA) conclui a triagem'
select public.set_vendor_privacy_role(gen_random_uuid(), 'operador', null, 'Mudança feita por ex-Encarregado');
\echo 'expected: ERROR ... Somente analista, admin ou Encarregado definem o papel no tratamento'

\echo '=== 5. Visitante vencido não lê o scorecard'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000044e1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000044e1"}',false) \g /dev/null
select * from public.vendor_scorecard(gen_random_uuid());
\echo 'expected: ERROR ... Somente membros da equipe podem ver o scorecard'

\echo '=== 6. Regressão: comitê ativo continua aprovando'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000044c2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000044c2"}',false) \g /dev/null
select public.decide_risk_appetite('44000000-0000-4000-8000-000000000001', true, 'Aprovado pelo comitê ativo 044');
reset role;
select max_residual, status, decided_by = '00000000-0000-0000-0000-0000000044c2' as pelo_comite_ativo
  from public.risk_appetite where id = '44000000-0000-4000-8000-000000000001';
\echo 'expected: 20 | vigente | t'
