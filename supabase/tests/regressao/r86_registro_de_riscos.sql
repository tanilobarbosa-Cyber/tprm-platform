-- Migração 111: número fixo do risco, plano de verdade e área na visão (itens 39, 91, 92 e 105). Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select id as v from vendors where name = 'Vend T1 Ltda' \gset
set role authenticated; select t_as('0b');
insert into vendor_risks(vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, response, risk_owner_id, code)
  values (:'v', 'Risco r86 um', 'seguranca', 4, 4, 4, 4, 'tratar', '00000000-0000-0000-0000-00000000000f', 'RISCO-999') returning id as r1, code as c1 \gset
insert into vendor_risks(vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, response, risk_owner_id)
  values (:'v', 'Risco r86 dois', 'seguranca', 4, 3, 4, 3, 'tratar', '00000000-0000-0000-0000-00000000000f') returning id as r2, code as c2 \gset
-- 1. Número do banco, em sequência e fixo
select t_ok(:'c1' ~ '^RISCO-[0-9]{3,}$' and :'c1' <> 'RISCO-999' and substr(:'c2', 7)::int = substr(:'c1', 7)::int + 1, 'O banco dá o número, não quem registra');
reset role;
update vendor_risks set code = 'RISCO-998' where id = :'r1';
select t_ok((select code = :'c1' from vendor_risks where id = :'r1'), 'O número não muda, nem pelo SQL Editor');
select t_ok((select count(*) = count(distinct code) and count(*) = count(code) from vendor_risks), 'Todo risco tem um número só dele');

-- 2. Plano: ação no risco ou no achado ligado; cancelada não conta
set role authenticated; select t_as('0b');
select t_ok((select has_plan = false and code = :'c1' from risk_register where id = :'r1'), 'Sem ação, não há plano');
insert into remediation_actions(risk_id, title, owner_party, owner_id, due_date)
  values (:'r1', 'Ação sintética r86', 'interno', '00000000-0000-0000-0000-00000000000f', current_date + 5) returning id as a1 \gset
select t_ok((select has_plan from risk_register where id = :'r1'), 'Com ação, há plano');
select t_as('0f'); select t_ok((select has_plan from risk_register where id = :'r1'), 'O dono do risco vê que há plano');
select t_as('10'); select t_ok((select risk_has_plan(:'r1') is null), 'Quem não vê o risco não descobre se há plano');
select t_as('0b', 'aal1'); select t_ok((select risk_has_plan(:'r1') is null), 'Sem MFA, nada');
select t_as('0b');
update remediation_actions set status = 'cancelada', validation_note = 'Cancelada no teste r86' where id = :'a1';
select t_ok((select not has_plan from risk_register where id = :'r1'), 'Ação cancelada não é plano');
insert into findings(vendor_id, title, severity) values (:'v', 'Achado sintético r86', 'alto') returning id as f1 \gset
insert into finding_risks(finding_id, risk_id) values (:'f1', :'r2');
insert into remediation_actions(finding_id, title, owner_party) values (:'f1', 'Ação no achado r86', 'fornecedor');
select t_ok((select has_plan from risk_register where id = :'r2'), 'Ação no achado ligado conta como plano do risco');
reset role;

select t_ok(not has_function_privilege('anon', 'public.risk_has_plan(uuid)', 'execute')
            and not has_sequence_privilege('authenticated', 'public.vendor_risks_code_seq', 'usage'), 'Nada disso para quem não entrou');
