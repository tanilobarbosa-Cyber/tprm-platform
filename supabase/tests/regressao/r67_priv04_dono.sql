-- Migração 092: PRIV-04 ("Operadores fora do ROPA") do dono de risco igual à lista do indicador.
-- Só dados sintéticos.
\set ON_ERROR_STOP 1
insert into business_areas(id, name, manager_id) values
 ('67000000-0000-4000-8000-0000000000a1', 'Área do dono r67', '00000000-0000-0000-0000-00000000000f'),
 ('67000000-0000-4000-8000-0000000000a2', 'Outra área r67', null);
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, area_id, privacy_role, created_by) values
 ('Operador r67 Ltda','SaaS','saas','pessoal','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','67000000-0000-4000-8000-0000000000a1','operador','00000000-0000-0000-0000-00000000000b')
returning id as v \gset
insert into processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention, security_measures)
values ('X', 'Operação r67', 'Tratar dados sintéticos da outra área', 'obrigacao_legal',
        '67000000-0000-4000-8000-0000000000a2', '{clientes}', '{identificacao}', '1 ano', 'Acesso por perfil com MFA')
returning id as op \gset

create function t_num() returns numeric language sql as $$ select value from privacy_indicators() where code = 'PRIV-04' $$;
create function t_lista() returns bigint language sql as $$ select count(*) from privacy_indicator_detail('PRIV-04') $$;

set role authenticated; select t_as('0f');
select t_ok(not in_my_areas('67000000-0000-4000-8000-0000000000a2'), 'A operação é de uma área que não é do dono');
select t_ok(t_num() = 1 and t_lista() = 1, 'Sem vínculo, o fornecedor conta como fora do ROPA no número e na lista');
reset role; select t_as('0b');
insert into processing_activity_vendors (activity_id, vendor_id) values (:'op', :'v');
set role authenticated; select t_as('0f');
select t_ok(t_lista() = 0, 'Ligado a operação de outra área, sai da lista');
select t_ok(t_num() = 0, 'E sai também do número (antes da 092, seguia contando 1)');
reset role;
select t_ok((select value from _privacy_indicator_values(false) where code = 'PRIV-04') = 0, 'O número da empresa também é 0');
select t_as('0b');
update processing_activities set status = 'encerrada', close_reason = 'O serviço sintético acabou', data_destination = 'eliminados' where id = :'op';
set role authenticated; select t_as('0f');
select t_ok(t_num() = 1 and t_lista() = 1, 'Operação encerrada não vale: volta para o número e para a lista');
reset role;
select t_ok(not has_function_privilege('authenticated', 'public._privacy_indicator_values(boolean,uuid)', 'execute'),
            'A função interna segue fora da API');
