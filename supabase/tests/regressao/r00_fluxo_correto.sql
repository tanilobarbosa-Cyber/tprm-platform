-- Testes positivos: o caminho certo continua funcionando (base: casos S00, S11, D02, D04, D07, A01 a A03).
\set ON_ERROR_STOP 1
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, privacy_role, business_owner_id, created_by)
values ('Vend T1 Ltda','SaaS','saas','sensivel','logico','alta','alto','nao','operador','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select t_ok((select tier from vendors where name='Vend T1 Ltda') = 1, 'fornecedor sintético é Tier 1');

-- S00: tudo Sim e comprovado -> aprovado
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a0 \gset
select t_fill(:'a0','sim'); select t_review(:'a0','comprova');
select t_ok((select verdict from t_sc(:'a0')) = 'aprovado', 'S00: tudo Sim comprovado deve sair aprovado');

-- S11: bloqueio TP-INC-02 respondido Não -> vetado
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a1 \gset
select t_fill(:'a1','sim','{"TP-INC-02":"nao"}'); select t_review(:'a1','comprova');
select t_ok((select verdict from t_sc(:'a1')) = 'vetado', 'S11: Não em controle de bloqueio deve vetar');
select t_ok((select blockers->0->>'code' from t_sc(:'a1')) = 'TP-INC-02', 'S11: bloqueio listado é TP-INC-02');

-- D02: sem MFA (aal1) a decisão é recusada
select t_as('0b'); select review_assessment(:'a1','concluir');
set role authenticated;
select t_as('0b','aal1');
select t_ok(t_err(format('select decide_vendor(%L,%L,%L)', :'a1', 'vetado', 'sem mfa no teste sintetico')), 'D02: decidir sem MFA deve ser recusado');

-- D04: exceção (calculado vetado, escolhido aprovado) fica pendente até o CISO aprovar
select t_as('0b');
select decide_vendor(:'a1','aprovado','excecao de teste sintetico') as d4 \gset
select t_ok((select status from vendor_decisions where id=:'d4') <> 'vigente', 'D04: exceção não pode nascer vigente');
select t_as('0d'); select approve_vendor_decision(:'d4', true, 'aprovado pelo ciso sintetico', current_date+300);
select t_ok((select status from vendor_decisions where id=:'d4') = 'vigente', 'D04: exceção aprovada pelo CISO fica vigente');

-- D07: decisão imutável pela API
select t_as('0b');
select t_ok(t_err(format('update vendor_decisions set verdict=%L where id=%L', 'vetado', :'d4')), 'D07: UPDATE direto na decisão deve ser recusado');

-- A01 a A03: trilha append-only
select t_as('0a');
select t_ok(t_err('delete from audit_log where id=(select max(id) from audit_log)'), 'A01: admin não apaga a trilha');
select t_ok(t_err($q$insert into audit_log(actor_id, actor_role, action, entity, entity_id) values ('00000000-0000-0000-0000-00000000000d','ciso','UPDATE','vendor_decisions','forjado')$q$), 'A02: admin não forja linha na trilha');
