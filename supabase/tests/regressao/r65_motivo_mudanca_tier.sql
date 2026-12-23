-- UX-17d (migração 090): editar fornecedor. Quando a edição muda o tier, o banco exige um motivo
-- novo, que fica na trilha junto com o tier antigo e o novo. Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Comum Ltda','SaaS','saas','pessoal','dados','media','medio','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
set role authenticated;
select t_as('0b');
select t_ok((select tier from vendors where name = 'Vend Comum Ltda') = 2, 'Ponto de partida: Tier 2');

select t_ok(t_errmsg($$update vendors set t_access_level = 'logico' where name = 'Vend Comum Ltda'$$) like 'Esta mudança altera o tier%',
            'Mudar o tier sem motivo é recusado');
select t_ok(t_errmsg($$update vendors set t_access_level = 'logico', change_reason = 'curto' where name = 'Vend Comum Ltda'$$) like 'Esta mudança altera o tier%',
            'Motivo com menos de 10 caracteres é recusado');
update vendors set t_access_level = 'logico', change_reason = '  Passou a acessar o ERP por VPN  ' where name = 'Vend Comum Ltda';
select t_ok((select tier = 1 and change_reason = 'Passou a acessar o ERP por VPN' from vendors where name = 'Vend Comum Ltda'),
            'Com motivo, o tier muda e o motivo fica gravado sem espaços nas pontas');
select t_ok(t_errmsg($$update vendors set t_access_level = 'dados', change_reason = 'Passou a acessar o ERP por VPN' where name = 'Vend Comum Ltda'$$) like 'Esta mudança altera o tier%',
            'Outra mudança de tier não reaproveita o motivo anterior');
update vendors set service_category = 'Logística sintética' where name = 'Vend Comum Ltda';
select t_ok((select service_category = 'Logística sintética' from vendors where name = 'Vend Comum Ltda'),
            'Edição que não muda o tier não pede motivo');
update vendors set t_business_crit = t_business_crit where name = 'Vend Comum Ltda';
select t_ok(true, 'Resposta de classificação sem mudança de tier não pede motivo');
reset role;

select t_ok((select count(*) = 1 from audit_log a join vendors v on v.id::text = a.entity_id::text
              where a.entity = 'vendors' and v.name = 'Vend Comum Ltda'
                and a.after->>'change_reason' = 'Passou a acessar o ERP por VPN'
                and (a.before->>'tier')::int = 2 and (a.after->>'tier')::int = 1
                and a.actor_id = '00000000-0000-0000-0000-00000000000b'),
            'A trilha guarda o motivo, o tier antigo, o novo e quem mudou');
select t_ok(has_column_privilege('authenticated', 'public.vendors', 'change_reason', 'select'), 'A equipe lê o motivo');
select t_ok(not has_function_privilege('anon', 'private.vendors_tier_reason()', 'execute'), 'A função do gatilho não fica aberta');
