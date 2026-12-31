-- Migração 096: travas de integridade no banco. Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000098','c98@example.com');
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, is_demo, created_by) values
 ('Real Sint Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f', false,'00000000-0000-0000-0000-00000000000b'),
 ('Demo Sint Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f', true,'00000000-0000-0000-0000-00000000000b');
select id as v from vendors where name = 'Real Sint Ltda' \gset
select id as d from vendors where name = 'Demo Sint Ltda' \gset

-- 1. Origem do risco
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format($$insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,source,source_ref,created_by)
  values (%L,'Risco sint','seguranca',1,1,1,1,'tprm','controle_obrigatorio:X',auth.uid())$$, :'v')) like '%origem do risco%', 'Origem de controle obrigatório só pelo banco');
select t_ok(t_errmsg(format($$insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,source,created_by)
  values (%L,'Risco sint','privacidade',1,1,1,1,'privacidade',auth.uid())$$, :'v')) like '%origem do risco%', 'Origem de privacidade só pelo banco');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,created_by)
  values (:'v','Risco comum sint','seguranca',2,2,2,2,auth.uid()) returning id as r \gset

-- 5. Pedido de aceite nasce limpo
insert into risk_acceptances(risk_id, justification, compensating_controls, valid_until, decision_note, closed_at, closed_reason)
  values (:'r','Justificativa sintética longa','Controle compensatório sintético', current_date + 30, 'aprovado pelo comitê', now(), 'x') returning id as ac \gset
select t_ok((select decision_note is null and closed_at is null and closed_reason is null and status = 'pendente' from risk_acceptances where id = :'ac'), 'Pedido de aceite sem nota de decisão');

-- 2. Marca de demonstração
select t_ok(t_errmsg(format('update vendors set is_demo = true where id = %L', :'v')) like '%marca de demonstração%', 'Fornecedor real não vira demonstração');
select t_ok(t_errmsg(format('update vendors set is_demo = false where id = %L', :'d')) like '%marca de demonstração%', 'Demonstração não vira real');
update vendors set service_category = 'SaaS 2' where id = :'v';
select t_ok((select service_category = 'SaaS 2' from vendors where id = :'v'), 'Edição comum continua');

-- 4. Prova da ação
insert into findings(vendor_id,title,description,severity) values (:'v','Achado sint','Descrição sintética do achado','baixo') returning id as f \gset
insert into remediation_actions(finding_id,title,owner_party,owner_id) values (:'f','Ação sint','interno','00000000-0000-0000-0000-00000000000f') returning id as a \gset
select t_as('0f');
update remediation_actions set status = 'aguardando_validacao', evidence_note = 'evidência original sintética' where id = :'a';
select t_ok(t_errmsg(format($$update remediation_actions set evidence_note = 'evidência trocada pelo dono' where id = %L$$, :'a')) like '%evidência enviada%', 'Dono não troca a prova enviada');
select t_as('0b');
select t_ok(t_errmsg(format($$update remediation_actions set evidence_note = 'trocada por quem valida', status = 'concluida', validation_note = 'ok conferido', validation_checklist = '{"matches":true,"readable":true,"scope":true}' where id = %L$$, :'a')) like '%evidência enviada%', 'Quem valida não troca a prova');
update remediation_actions set status = 'em_andamento', validation_note = 'Devolvida: falta o print do teste' where id = :'a';
select t_as('0f');
update remediation_actions set status = 'aguardando_validacao', evidence_note = 'evidência corrigida e reenviada' where id = :'a';
select t_as('0b');
update remediation_actions set status = 'concluida', validation_note = 'Conferido de ponta a ponta', no_file_reason = 'Conferido na tela do sistema', validation_checklist = '{"matches":true,"readable":true,"scope":true}' where id = :'a';
select t_ok((select status = 'concluida' and evidence_note like '%reenviada' from remediation_actions where id = :'a'), 'Devolver, reenviar e validar continua');
select t_ok(t_errmsg(format($$update remediation_actions set validation_note = 'parecer trocado depois' where id = %L$$, :'a')) like '%parecer%', 'Parecer não muda depois de concluída');
select t_ok(t_errmsg(format($$update remediation_actions set title = 'Título trocado' where id = %L$$, :'a')) like '%não muda mais%', 'Título não muda depois de concluída');
reset role;

-- 6 e 7. Escopo: dono2 não vê Vend T1 (dono é o 0f); contato de outro fornecedor também não
select t_mk('Vend T1 Ltda',1) as q \gset
select t_fill(:'q','sim');
select vendor_id as vt from assessments where id = :'q' \gset
insert into assessment_complements(assessment_id,positions,reason,requested_by,requested_role,due_before,due_after)
  values (:'q', array[1]::smallint[], 'Motivo sintético do pedido', '00000000-0000-0000-0000-00000000000b','analyst',current_date,current_date+10);
set role authenticated; select t_as('10');
select t_ok((select count(*) = 0 from assessment_complements), 'Dono de outra área não lê o complemento');
select t_as('0f');
select t_ok((select count(*) = 1 from assessment_complements), 'Dono do fornecedor lê');
select t_as('0b');
select t_ok((select count(*) = 1 from assessment_complements), 'Analista lê');
select t_ok(t_err(format('select complement_missing_positions(%L)', :'q')), 'Função de apoio não é chamada direto');
reset role;

insert into vendor_decisions(vendor_id,assessment_id,snapshot,computed_verdict,verdict,justification,status,decided_by,valid_until)
  values (:'vt', :'q', '{}', 'aprovado', 'aprovado', 'Justificativa sintética da decisão', 'vigente', '00000000-0000-0000-0000-00000000000d', current_date + 90);
set role authenticated; select t_as('0b');
select t_ok(vendor_has_valid_decision(:'vt'), 'Analista confere a decisão vigente');
select t_as('0f');
select t_ok(vendor_has_valid_decision(:'vt'), 'Dono do fornecedor confere');
select t_as('10');
select t_ok(not vendor_has_valid_decision(:'vt'), 'Dono de outra área não descobre a decisão');
select t_as('98', 'aal1');
select t_ok(not vendor_has_valid_decision(:'vt'), 'Contato de fornecedor não descobre a decisão');
reset role;

-- 2. Admin não apaga fornecedor real
set role authenticated; select t_as('0a');
delete from vendors where id = :'v';
reset role;
select t_ok(exists (select 1 from vendors where id = :'v'), 'Fornecedor real não é apagado pelo admin');

-- 3. Limpar demonstração com questionário, prova, complemento e risco; o real fica inteiro
select t_mk('Demo Sint Ltda',3) as qd \gset
select t_fill(:'qd','sim');
select questionnaire_id as qq from assessments where id = :'qd' \gset
insert into assessment_complements(assessment_id,positions,reason,requested_by,requested_role,due_before,due_after)
  values (:'qd', array[1]::smallint[], 'Motivo sintético do pedido', '00000000-0000-0000-0000-00000000000b','analyst',current_date,current_date+10);
insert into answer_evidence_files(assessment_id,position,vendor_id,object_path,file_name,mime,size_bytes,sha256,uploaded_by)
  values (:'qd',1,:'d','q/sint/1.pdf','prova.pdf','application/pdf',100,repeat('a',64),'00000000-0000-0000-0000-000000000098'),
         (:'q',1,:'vt','q/sint/2.pdf','prova.pdf','application/pdf',100,repeat('b',64),'00000000-0000-0000-0000-000000000098');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact) values (:'d','Risco demo sint','seguranca',2,2,2,2);
select t_ok(t_err(format('delete from answer_evidence_files where vendor_id = %L', :'d')), 'Prova não é apagada fora da limpeza');
set role authenticated; select t_as('0b');
select t_ok(t_err('select purge_demo_data()'), 'Analista não limpa');
select t_as('0a');
select t_ok(purge_demo_data() = 1, 'A limpeza apaga só o fornecedor de demonstração');
reset role;
select t_ok(not exists (select 1 from vendors where is_demo) and not exists (select 1 from vendor_risks where is_demo)
            and not exists (select 1 from questionnaires where id = :'qq'), 'Nada de demonstração sobra');
select t_ok((select count(*) = 1 from answer_evidence_files) and exists (select 1 from findings where id = :'f')
            and exists (select 1 from assessments where id = :'q') and exists (select 1 from vendor_risks where id = :'r'), 'O fornecedor real fica inteiro');
select t_ok(t_err('delete from answer_evidence_files'), 'A prova real segue imutável');

-- 2. Solicitação não nasce demonstração
insert into business_areas(name, manager_id) values ('Área Sint 71','00000000-0000-0000-0000-00000000000f') returning id as ar \gset
set role authenticated; select t_as('0f');
insert into vendor_requests(area_id,vendor_name,service_description,business_need,is_demo)
  values (:'ar','Pedido Sint','Descrição sintética do serviço','Necessidade sintética do negócio', true);
select t_ok((select not is_demo from vendor_requests where vendor_name = 'Pedido Sint'), 'Solicitação não nasce demonstração');
reset role;
