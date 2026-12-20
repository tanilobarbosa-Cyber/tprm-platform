-- pendente: C2.1
-- U6 (revisão A4; auditoria 3.7): residual, inerente e categoria só mudam por revisão formal. Casos R02 e R03.
\set ON_ERROR_STOP 1
set role authenticated; select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type,t_access_level,t_business_crit,t_volume, integration_answer_analyst, business_owner_id, created_by)
values ('Vend Sensivel Ltda','SaaS','saas','sensivel','nenhum','baixa','alto','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id,created_by)
select id,'Vazamento de dado sensivel (sint)','privacidade',5,5,5,4,'00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b' from vendors where name='Vend Sensivel Ltda'
returning id as r \gset
select t_as('0c');
select t_ok(t_err(format($q$update vendor_risks set residual_likelihood=1, residual_impact=1, category='continuidade' where id=%L$q$, :'r')),
            'R02: analista não baixa residual nem troca categoria por UPDATE direto');
