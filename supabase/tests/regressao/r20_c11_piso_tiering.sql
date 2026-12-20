-- pendente: C1.1
-- U15 (revisão M5; auditoria 2.3): dado sensível em volume alto, ou com acesso lógico, é Tier 1.
\set ON_ERROR_STOP 1
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type,t_access_level,t_business_crit,t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Sensivel Ltda','SaaS','saas','sensivel','nenhum','baixa','alto','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b'),
 ('Vend Priv Ltda','SaaS','saas','sensivel','logico','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select t_ok((select tier from vendors where name='Vend Sensivel Ltda') = 1, 'T01: dado sensível em volume alto deve ser Tier 1');
select t_ok((select tier from vendors where name='Vend Priv Ltda') = 1, 'T01b: dado sensível com acesso lógico deve ser Tier 1');
