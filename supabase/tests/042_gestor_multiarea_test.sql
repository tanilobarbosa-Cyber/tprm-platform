-- Manual test for migration 042 (gestor com várias áreas). Throwaway database only, synthetic
-- data only: migrations up to 042, then
--   psql -f supabase/tests/042_gestor_multiarea_test.sql
-- Each block prints the expected result right below it.
\set ON_ERROR_STOP 0

reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000042b1', 'gestor-rh42@example.com'),
  ('00000000-0000-0000-0000-0000000042b2', 'colega-rh42@example.com'),
  ('00000000-0000-0000-0000-0000000042b3', 'compras42@example.com'),
  ('00000000-0000-0000-0000-0000000042a1', 'admin42@example.com'),
  ('00000000-0000-0000-0000-0000000042a2', 'analista42@example.com')
on conflict do nothing;
insert into public.business_areas (id, name) values
  ('42000000-0000-4000-8000-0000000000a1', 'RH sintético 042'),
  ('42000000-0000-4000-8000-0000000000a2', 'Marketing sintético 042'),
  ('42000000-0000-4000-8000-0000000000a3', 'Compras sintético 042')
on conflict (id) do nothing;
-- Gestor e colega lotados no RH; só o gestor gere RH e Marketing.
insert into public.profiles (user_id, role, display_name, area_id) values
  ('00000000-0000-0000-0000-0000000042b1', 'risk_owner', 'Gestor RH 042 (fictício)', '42000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000042b2', 'risk_owner', 'Colega RH 042 (fictício)', '42000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000042b3', 'risk_owner', 'Compras 042 (fictício)', '42000000-0000-4000-8000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000042a1', 'admin',      'Admin 042 (fictício)', null),
  ('00000000-0000-0000-0000-0000000042a2', 'analyst',    'Analista 042 (fictício)', null)
on conflict (user_id) do update set role = excluded.role, area_id = excluded.area_id, is_active = true;
-- Fornecedores criados antes de a área ter gestor: o dono do negócio fica nulo (o cadastro
-- herda o gestor da área como dono), então a visão vem só da área.
insert into public.vendors (id, name, service_category, is_demo, area_id) values
  ('42000000-0000-4000-8000-0000000000f1', 'Folha Sintética 042', 'SaaS', true, '42000000-0000-4000-8000-0000000000a1'),
  ('42000000-0000-4000-8000-0000000000f2', 'Agência Sintética 042', 'SaaS', true, '42000000-0000-4000-8000-0000000000a2'),
  ('42000000-0000-4000-8000-0000000000f3', 'Compras Sintética 042', 'SaaS', true, '42000000-0000-4000-8000-0000000000a3')
on conflict (id) do nothing;
select count(*) as sem_dono from public.vendors where id::text like '42000000-0000-4000-8000-0000000000f%' and business_owner_id is null;
\echo 'expected: 3'
update public.business_areas set manager_id = '00000000-0000-0000-0000-0000000042b1'
 where id in ('42000000-0000-4000-8000-0000000000a1', '42000000-0000-4000-8000-0000000000a2');
update public.business_areas set manager_id = '00000000-0000-0000-0000-0000000042b3'
 where id = '42000000-0000-4000-8000-0000000000a3';
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention, is_demo)
values ('X', 'Campanhas 042', 'Enviar campanhas a clientes que consentiram', 'consentimento',
        '42000000-0000-4000-8000-0000000000a2', '{clientes}', '{identificacao}', '2 anos', true);

set role authenticated;
\echo '=== 1. Gestor do RH e do Marketing (lotado no RH)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000042b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000042b1"}',false) \g /dev/null
select (select count(*) from public.vendors where id::text like '42000000-0000-4000-8000-0000000000f%') as fornecedores,
       (select count(*) from public.processing_activities where name = 'Campanhas 042') as ropa_marketing,
       public.can_fill_ripd('42000000-0000-4000-8000-0000000000a2') as preenche_ripd_marketing;
\echo 'expected: 2 (RH e Marketing) | 1 | t'

\echo '=== 2. Colega lotado no RH, sem gerir nada'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000042b2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000042b2"}',false) \g /dev/null
select (select count(*) from public.vendors where id::text like '42000000-0000-4000-8000-0000000000f%') as fornecedores,
       (select count(*) from public.vendors where id = '42000000-0000-4000-8000-0000000000f1') as ve_folha,
       (select count(*) from public.processing_activities where name = 'Campanhas 042') as ropa_marketing,
       public.can_fill_ripd('42000000-0000-4000-8000-0000000000a2') as preenche_ripd_marketing;
\echo 'expected: 1 | 1 (os dois do RH veem o RH) | 0 | f'

\echo '=== 3. Compras não vê RH nem Marketing'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000042b3',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000042b3"}',false) \g /dev/null
select count(*) as fornecedores from public.vendors where id::text like '42000000-0000-4000-8000-0000000000f%';
\echo 'expected: 1 (só Compras)'

\echo '=== 4. Troca de gestor: só admin, só pela função, com motivo'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000042a2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000042a2"}',false) \g /dev/null
update public.business_areas set manager_id = '00000000-0000-0000-0000-0000000042b3' where id = '42000000-0000-4000-8000-0000000000a2';
\echo 'expected: UPDATE 0 (analista não altera área; RLS só admin)'
select public.set_area_manager('42000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-0000000042b3', 'Reorganização sintética 042');
\echo 'expected: ERROR Somente admin com MFA pode trocar o gestor da área'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000042a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000042a1"}',false) \g /dev/null
update public.business_areas set manager_id = '00000000-0000-0000-0000-0000000042b3' where id = '42000000-0000-4000-8000-0000000000a2';
\echo 'expected: ERROR Troca de gestor da área: use "Áreas e pessoas", com motivo'
select public.set_area_manager('42000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-0000000042b3', 'curto');
\echo 'expected: ERROR Informe o motivo da troca de gestor'
update public.business_areas set manager_change_reason = 'forjado' where id = '42000000-0000-4000-8000-0000000000a2';
\echo 'expected: UPDATE 1, mas o motivo não muda (só muda junto com o gestor; conferido abaixo)'
select public.set_area_manager('42000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-0000000042b3', 'Reorganização sintética 042');
select manager_change_reason, manager_changed_at is not null as quando from public.business_areas where id = '42000000-0000-4000-8000-0000000000a2';
\echo 'expected: Reorganização sintética 042 | t'

\echo '=== 5. Marketing passou para o gestor de Compras: o acesso muda na hora'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000042b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000042b1"}',false) \g /dev/null
select count(*) as gestor_rh from public.vendors where id::text like '42000000-0000-4000-8000-0000000000f%';
\echo 'expected: 1 (só RH; se ele fosse dono do negócio do fornecedor de Marketing, continuaria vendo por isso)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000042b3',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000042b3"}',false) \g /dev/null
select count(*) as gestor_compras from public.vendors where id::text like '42000000-0000-4000-8000-0000000000f%';
\echo 'expected: 2 (Compras e Marketing)'

\echo '=== 6. Sem MFA (aal1) o gestor não vê nada'
select set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000042b3"}',false) \g /dev/null
select count(*) as sem_mfa from public.vendors where id::text like '42000000-0000-4000-8000-0000000000f%';
\echo 'expected: 0'

\echo '=== 7. Trilha da troca de gestor e desligamento'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
select count(*) as trilha_com_motivo from public.audit_log
 where entity = 'business_areas' and entity_id = '42000000-0000-4000-8000-0000000000a2'
   and after->>'manager_change_reason' = 'Reorganização sintética 042';
\echo 'expected: 1'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000042a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000042a1"}',false) \g /dev/null
select public.deactivate_member('00000000-0000-0000-0000-0000000042b3') >= 0 as desligou;
select manager_id is null as sem_gestor, manager_change_reason from public.business_areas where id = '42000000-0000-4000-8000-0000000000a2';
\echo 'expected: t | t | Gestor desativado: área sem gestor até o admin definir outro'

\echo '=== Limpeza (como dono do banco; na homologação nada disso roda)'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
delete from public.processing_activities where name = 'Campanhas 042';
delete from public.vendors where id::text like '42000000-0000-4000-8000-0000000000%';
update public.business_areas set manager_id = null where id::text like '42000000-0000-4000-8000-0000000000%';
delete from public.profiles where user_id::text like '00000000-0000-0000-0000-0000000042%';
delete from public.business_areas where id::text like '42000000-0000-4000-8000-0000000000%';
delete from auth.users where id::text like '00000000-0000-0000-0000-0000000042%';
