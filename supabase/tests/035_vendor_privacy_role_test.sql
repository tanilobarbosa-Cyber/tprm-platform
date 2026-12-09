-- Manual test for migration 035 (papel do fornecedor no tratamento).
-- Throwaway database only, synthetic data only: migrations up to 035, then
--   psql -f supabase/tests/035_vendor_privacy_role_test.sql
-- Each block prints the expected result right below it. Lines marked "expected: ERROR" must fail.
\set ON_ERROR_STOP 0

reset role;
select clock_timestamp() as t0 \gset
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000035a1', 'analista35@example.com'),
  ('00000000-0000-0000-0000-0000000035d1', 'encarregado35@example.com'),
  ('00000000-0000-0000-0000-0000000035c1', 'ciso35@example.com')
on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
  ('00000000-0000-0000-0000-0000000035a1', 'analyst', 'Analista 035 (fictício)'),
  ('00000000-0000-0000-0000-0000000035d1', 'dpo', 'Encarregado 035 (fictício)'),
  ('00000000-0000-0000-0000-0000000035c1', 'ciso', 'CISO 035 (fictício)')
on conflict (user_id) do nothing;
insert into public.vendors (id, name, service_category, is_demo, t_data_type) values
  ('35353535-0000-4000-8000-000000000001', 'Operador Sintético 035', 'SaaS', true, 'pessoal'),
  ('35353535-0000-4000-8000-000000000002', 'Suboperador Sintético 035', 'Nuvem', true, 'pessoal'),
  ('35353535-0000-4000-8000-000000000003', 'Sem Dado Sintético 035', 'Limpeza', true, 'nenhum')
on conflict (id) do nothing;

\echo '=== 1. Encarregado define o papel pela função (sem UPDATE direto na tabela)'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000035d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000035d1"}',false) \g /dev/null
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000001', 'operador', null, null);
update public.vendors set privacy_role = 'controlador' where id = '35353535-0000-4000-8000-000000000001';
\echo 'expected: UPDATE 0 (RLS: o Encarregado não edita a tabela)'
reset role;
select privacy_role, privacy_role_by is not null as tem_autor from public.vendors where id = '35353535-0000-4000-8000-000000000001';
\echo 'expected: operador | t'

\echo '=== 2. Suboperador exige o operador contratante'
set role authenticated;
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000002', 'suboperador', null, null);
\echo 'expected: ERROR informe o operador'
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000002', 'suboperador', '35353535-0000-4000-8000-000000000003', null);
\echo 'expected: ERROR contratante precisa estar cadastrado como operador'
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000002', 'suboperador', '35353535-0000-4000-8000-000000000002', null);
\echo 'expected: ERROR suboperador de si mesmo'
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000002', 'suboperador', '35353535-0000-4000-8000-000000000001', null);
\echo 'expected: (vazio, sem erro)'

\echo '=== 3. Coerência com o tiering'
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000003', 'operador', null, null);
\echo 'expected: ERROR tiering diz "nenhum dado pessoal"'
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000002', 'nao_trata', null, 'Teste de coerência com o tiering');
\echo 'expected: ERROR não pode ser "não trata"'

\echo '=== 4. Mudar o papel exige motivo; operador com suboperador não deixa de ser operador'
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000002', 'operador', null, null);
\echo 'expected: ERROR informe o motivo da mudança'
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000001', 'controlador', null, 'Revisão do contrato sintético');
\echo 'expected: ERROR tem suboperadores ligados a ele'

\echo '=== 5. Outros papéis não definem (ex.: CISO)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000035c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000035c1"}',false) \g /dev/null
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000001', 'controlador', null, 'Tentativa sem permissão');
\echo 'expected: ERROR Somente analista, admin ou Encarregado'
\echo '=== 6. Sem MFA (aal1) o Encarregado também é recusado'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000035d1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000035d1"}',false) \g /dev/null
select public.set_vendor_privacy_role('35353535-0000-4000-8000-000000000001', 'controlador', null, 'Tentativa sem MFA');
\echo 'expected: ERROR Somente analista, admin ou Encarregado'

\echo '=== 7. Analista define pelo UPDATE normal e as regras valem igual'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000035a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000035a1"}',false) \g /dev/null
update public.vendors set privacy_role = 'operador' where id = '35353535-0000-4000-8000-000000000003';
\echo 'expected: ERROR tiering diz "nenhum dado pessoal"'
update public.vendors set privacy_role = 'nao_trata' where id = '35353535-0000-4000-8000-000000000003';
\echo 'expected: UPDATE 1'

\echo '=== 8. Trilha: quem mudou e o quê'
reset role;
select a.actor_role, a.after ->> 'privacy_role' as papel
from public.audit_log a
where a.entity = 'vendors' and a.entity_id in ('35353535-0000-4000-8000-000000000001','35353535-0000-4000-8000-000000000002','35353535-0000-4000-8000-000000000003')
  and a.action = 'UPDATE' and a.after ->> 'privacy_role' is distinct from a.before ->> 'privacy_role'
  and a.at >= :'t0'
order by a.at, a.after ->> 'name';
\echo 'expected: dpo | operador ; dpo | suboperador ; analyst | nao_trata'

\echo '=== Limpeza'
delete from public.vendors where id::text like '35353535-%' and privacy_role_parent_id is not null;
delete from public.vendors where id::text like '35353535-%';
