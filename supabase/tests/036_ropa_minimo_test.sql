-- Manual test for migration 036 (ROPA mínimo). Throwaway database only, synthetic data only:
-- migrations up to 036, then   psql -f supabase/tests/036_ropa_minimo_test.sql
-- Each block prints the expected result right below it. Lines marked "expected: ERROR" must fail.
\set ON_ERROR_STOP 0

reset role;
select clock_timestamp() as t0 \gset
insert into public.business_areas (id, name) values
  ('36000000-0000-4000-8000-0000000000a1', 'RH sintético 036'),
  ('36000000-0000-4000-8000-0000000000a2', 'Marketing sintético 036')
on conflict (id) do nothing;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000036a1', 'analista36@example.com'),
  ('00000000-0000-0000-0000-0000000036d1', 'encarregado36@example.com'),
  ('00000000-0000-0000-0000-0000000036ad', 'admin36@example.com'),
  ('00000000-0000-0000-0000-0000000036c1', 'ciso36@example.com'),
  ('00000000-0000-0000-0000-0000000036b1', 'dono36@example.com')
on conflict do nothing;
insert into public.profiles (user_id, role, display_name, area_id) values
  ('00000000-0000-0000-0000-0000000036a1', 'analyst', 'Analista 036 (fictício)', null),
  ('00000000-0000-0000-0000-0000000036d1', 'dpo', 'Encarregado 036 (fictício)', null),
  ('00000000-0000-0000-0000-0000000036ad', 'admin', 'Admin 036 (fictício)', null),
  ('00000000-0000-0000-0000-0000000036c1', 'ciso', 'CISO 036 (fictício)', null),
  ('00000000-0000-0000-0000-0000000036b1', 'risk_owner', 'Dono RH 036 (fictício)', '36000000-0000-4000-8000-0000000000a1')
on conflict (user_id) do update set role = excluded.role, area_id = excluded.area_id;
insert into public.vendors (id, name, service_category, is_demo, t_data_type, privacy_role) values
  ('36000000-0000-4000-8000-0000000000f1', 'Folha Sintética 036', 'SaaS', true, 'pessoal', 'operador'),
  ('36000000-0000-4000-8000-0000000000f2', 'Sem Papel Sintético 036', 'SaaS', true, 'pessoal', null)
on conflict (id) do nothing;

\echo '=== 1. Encarregado cria a operação; o código é do banco'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000036d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000036d1"}',false) \g /dev/null
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention, is_demo)
values ('X', 'Folha de pagamento', 'Pagar salários e recolher encargos dos colaboradores', 'obrigacao_legal',
        '36000000-0000-4000-8000-0000000000a1', '{colaboradores}', '{identificacao,financeiro}', '5 anos após o desligamento', true)
returning code like 'ROPA-%' as codigo_do_banco;
\echo 'expected: t'

\echo '=== 2. Regras da LGPD'
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, has_sensitive, retention)
values ('X', 'Saúde ocupacional', 'Controle de exames admissionais e periódicos', 'legitimo_interesse',
        '36000000-0000-4000-8000-0000000000a1', '{colaboradores}', '{saude}', true, '20 anos');
\echo 'expected: ERROR dado sensível não admite legítimo interesse'
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, has_sensitive, retention)
values ('X', 'Biometria na portaria', 'Controle de acesso físico por digital nas portarias', 'legitimo_interesse',
        '36000000-0000-4000-8000-0000000000a1', '{colaboradores}', '{identificacao,biometria}', false, '1 ano');
\echo 'expected: ERROR dado sensível (has_sensitive vem das categorias, não do formulário)'
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention)
values ('X', 'Categoria inventada', 'Categoria que não existe na lista do sistema', 'consentimento',
        '36000000-0000-4000-8000-0000000000a2', '{clientes}', '{cor_favorita}', '2 anos');
\echo 'expected: ERROR categoria de dado fora da lista'
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention)
values ('X', 'Plano de saúde', 'Gestão do plano de saúde oferecido aos colaboradores', 'execucao_contrato',
        '36000000-0000-4000-8000-0000000000a1', '{colaboradores}', '{saude}', '5 anos');
\echo 'expected: ERROR dado sensível não admite ... execução de contrato'
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention, international_transfer)
values ('X', 'Campanhas', 'Envio de campanhas para clientes que aceitaram', 'consentimento',
        '36000000-0000-4000-8000-0000000000a2', '{clientes}', '{contato}', '2 anos', true);
\echo 'expected: ERROR informe os países da transferência internacional'
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention)
values ('X', 'Sem titular', 'Operação sem titular informado para teste', 'consentimento',
        '36000000-0000-4000-8000-0000000000a2', '{}', '{contato}', '2 anos');
\echo 'expected: ERROR pelo menos um tipo de titular'
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention, international_transfer, transfer_countries, is_demo)
values ('X', 'Campanhas de marketing', 'Envio de campanhas para clientes que aceitaram', 'consentimento',
        '36000000-0000-4000-8000-0000000000a2', '{clientes}', '{contato}', '2 anos', true, 'Estados Unidos', true);
\echo 'expected: INSERT 0 1'

\echo '=== 3. Fornecedor só entra com papel classificado (035)'
insert into public.processing_activity_vendors (activity_id, vendor_id)
select id, '36000000-0000-4000-8000-0000000000f2' from public.processing_activities where name = 'Folha de pagamento';
\echo 'expected: ERROR classifique o papel do fornecedor'
insert into public.processing_activity_vendors (activity_id, vendor_id, shared_data)
select id, '36000000-0000-4000-8000-0000000000f1', 'Nome, CPF e salário' from public.processing_activities where name = 'Folha de pagamento';
\echo 'expected: INSERT 0 1'

\echo '=== 4. Admin lê, mas não edita'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000036ad',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000036ad"}',false) \g /dev/null
select count(*) as admin_le from public.processing_activities where name in ('Folha de pagamento', 'Campanhas de marketing');
\echo 'expected: 2'
update public.processing_activities set retention = 'alterado pelo admin' where name = 'Folha de pagamento';
\echo 'expected: UPDATE 0'

\echo '=== 5. CISO não lê; dono de risco lê só a própria área'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000036c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000036c1"}',false) \g /dev/null
select count(*) as ciso_le from public.processing_activities;
\echo 'expected: 0'
select count(*) as ciso_le_vinculos from public.processing_activity_vendors;
\echo 'expected: 0'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000036b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000036b1"}',false) \g /dev/null
select string_agg(name, ', ') as dono_rh_le from public.processing_activities where name in ('Folha de pagamento', 'Campanhas de marketing');
\echo 'expected: Folha de pagamento'
insert into public.processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention)
values ('X', 'Tentativa do dono', 'Dono de risco tentando criar operação', 'consentimento',
        '36000000-0000-4000-8000-0000000000a1', '{clientes}', '{contato}', '1 ano');
\echo 'expected: ERROR row-level security'

\echo '=== 6. Sem MFA (aal1) o Encarregado não lê nem edita'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000036d1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000036d1"}',false) \g /dev/null
select count(*) as sem_mfa_le from public.processing_activities;
\echo 'expected: 0'

\echo '=== 7. Ninguém apaga a operação; analista encerra pelo status'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000036a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000036a1"}',false) \g /dev/null
delete from public.processing_activities where name = 'Campanhas de marketing';
\echo 'expected: ERROR permission denied (sem DELETE)'
update public.processing_activities set status = 'encerrada', code = 'ROPA-999' where name = 'Campanhas de marketing' returning code <> 'ROPA-999' as codigo_imutavel;
\echo 'expected: t'

\echo '=== 8. Trilha'
reset role;
select entity, action, actor_role from public.audit_log
where entity in ('processing_activities', 'processing_activity_vendors') and at >= :'t0'
order by at;
\echo 'expected: processing_activities INSERT dpo (2x); processing_activity_vendors INSERT dpo; processing_activities UPDATE analyst'

\echo '=== Limpeza (como dono do banco; na homologação nada disso roda)'
delete from public.processing_activities where is_demo and name in ('Folha de pagamento', 'Campanhas de marketing');
delete from public.vendors where id::text like '36000000-%';
delete from public.business_areas where id::text like '36000000-%';
