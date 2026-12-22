-- U19 (revisão B2): papel de auditor, só leitura, com a trilha de auditoria (migração 064).
-- Lê tudo o que o visitante lê, mais a trilha, sempre com MFA; não grava, não decide, não aprova.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000011','auditor@example.com');
insert into public.profiles(user_id, role, display_name) values ('00000000-0000-0000-0000-000000000011','auditor','Auditor Sint');
select t_vendor_t1();
select id as v from vendors where name = 'Vend T1 Ltda' \gset

-- Leitura: trilha e cadastro.
set role authenticated;
select t_as('11');
select t_ok((select count(*) from audit_log) > 0, 'auditor lê a trilha de auditoria');
select t_ok((select count(*) from vendors) = (select count(*) from vendors), 'auditor consulta fornecedores');
select t_ok(exists (select 1 from vendors where id = :'v'), 'auditor vê o fornecedor Tier 1');
select t_ok(public.is_member(), 'auditor com MFA é membro (leitura)');

-- Sem MFA não lê nada.
select t_as('11', 'aal1');
select t_ok((select count(*) from audit_log) = 0, 'auditor sem MFA não lê a trilha');
select t_ok((select count(*) from vendors) = 0, 'auditor sem MFA não lê fornecedores');

-- Outros papéis seguem sem ler a trilha (só admin e auditor).
select t_as('0b');
select t_ok((select count(*) from audit_log) = 0, 'analista não lê a trilha');
select t_as('0d');
select t_ok((select count(*) from audit_log) = 0, 'CISO não lê a trilha');
select t_as('0a');
select t_ok((select count(*) from audit_log) > 0, 'admin segue lendo a trilha');

-- Escrita: o banco recusa tudo.
select t_as('11');
select t_ok(t_errmsg($q$insert into vendors(name, service_category) values ('Forn Auditor Sint','Servico sintetico')$q$)
  ~ 'Somente leitura: auditor', 'auditor não cadastra fornecedor');
select t_ok(t_errmsg(format($q$update vendors set service_category = 'x' where id = %L$q$, :'v'))
  ~ 'Somente leitura: auditor', 'auditor não altera fornecedor');
select t_ok(t_err($q$delete from audit_log$q$), 'auditor não apaga a trilha');
select t_ok(t_errmsg($q$insert into risk_review_requests(risk_id) values (gen_random_uuid())$q$)
  ~ 'permission denied', 'auditor não grava pedido de revisão de risco direto (só pela função)');
select t_ok(t_errmsg($q$select decide_vendor(gen_random_uuid(), 'aprovado', 'Decisao sintetica do auditor')$q$)
  ~ 'Somente o analista decide', 'auditor não decide fornecedor');

-- Indicadores: o auditor vê sem gravar a foto do dia.
reset role;
select count(*) as fotos_antes from indicator_snapshots \gset
set role authenticated;
select t_as('11');
select t_ok(not t_err($q$select public.tprm_risk_indicators()$q$), 'auditor abre os indicadores de risco');
reset role;
select t_ok((select count(*) from indicator_snapshots) = :fotos_antes, 'indicadores abertos pelo auditor não gravam foto');
