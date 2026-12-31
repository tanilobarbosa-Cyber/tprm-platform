-- Migração 097: encerramento do risco com prova e alçada (R1) e nota com segunda pessoa (R5). Só dados sintéticos.
\set ON_ERROR_STOP 1
set role authenticated; select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Encerra Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select id as v from vendors where name = 'Vend Encerra Ltda' \gset

-- R1: analista sozinho não encerra um risco 25, e sem prova nem pede
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,created_by)
  values (:'v','Risco 25 sint','seguranca',5,5,5,5,auth.uid()) returning id as r \gset
select t_ok(t_errmsg(format($$select close_vendor_risk(%L, 'Risco deixou de existir no teste')$$, :'r')) like 'Informe a evidência%', 'Sem prova não pede encerramento');
select t_ok(t_errmsg(format($$select close_vendor_risk(%L, 'Risco deixou de existir no teste', 'ok')$$, :'r')) like 'Informe a evidência%', 'Prova curta não vale');
select close_vendor_risk(:'r', 'Risco deixou de existir no teste', 'Certificado sintético nº 123');
select t_ok((select status from vendor_risks where id = :'r') = 'aberto', 'Pedir o encerramento não encerra');
select id as q from risk_closure_requests where risk_id = :'r' and status = 'pendente' \gset
select t_ok((select required_levels = array['owner','committee'] from risk_closure_requests where id = :'q'), 'Risco 25 pede dono e comitê, como o aceite');
select t_ok(t_errmsg(format($$select close_vendor_risk(%L, 'Risco deixou de existir no teste', 'Certificado sintético nº 123')$$, :'r')) like '%já tem pedido de encerramento%', 'Um pedido aberto por risco');
select t_ok(t_errmsg(format($$select review_risk(%L,5,4,null,null,null,'tentando mudar a nota no meio')$$, :'r')) like '%pedido de encerramento esperando%', 'Nota não muda com encerramento pedido');
select t_ok(t_errmsg(format($$insert into risk_acceptances(risk_id, justification, compensating_controls, valid_until) values (%L,'Justificativa sintética longa','Controle compensatório sintético', current_date + 30)$$, :'r')) like '%pedido de encerramento esperando%', 'Aceite não corre junto com o encerramento');
select t_ok(t_err(format($$update risk_closure_requests set status = 'aprovado' where id = %L$$, :'q')), 'Pedido não se aprova por UPDATE');
select t_ok(t_err(format($$insert into risk_closure_approvals(request_id,level,approver_id,decision) values (%L,'owner',auth.uid(),'aprovado')$$, :'q')), 'Assinatura não entra por INSERT');
select t_ok(t_errmsg(format($$select decide_risk_closure(%L,'owner',true)$$, :'q')) like 'Segregação de funções%', 'Quem pediu não assina');
select t_as('0d');
select t_ok(t_errmsg(format($$select decide_risk_closure(%L,'ciso',true)$$, :'q')) like '%não é exigido%', 'CISO não assina no lugar do comitê');
select t_ok(t_errmsg(format($$select decide_risk_closure(%L,'committee',true)$$, :'q')) like '%de outra pessoa%', 'CISO não se passa por comitê');
select t_as('10');
select t_ok((select count(*) from risk_closure_requests) = 0, 'Dono de outra área não vê o pedido');
select t_ok(t_err(format($$select decide_risk_closure(%L,'owner',true)$$, :'q')), 'Dono de outra área não assina');
select t_as('0f','aal1');
select t_ok(t_err(format($$select decide_risk_closure(%L,'owner',true)$$, :'q')), 'Sem segundo fator não assina');
select t_as('0f');
select t_ok((select count(*) from my_pending_risk_closures() where request_id = :'q' and level = 'owner') = 1, 'O pedido espera o dono');
reset role;
select t_ok((select count(*) from notifications where ref_id = :'q' and kind = 'aprovacao_pendente' and read_at is null) = 2, 'Dono e comitê recebem o aviso');
set role authenticated;
select t_ok(decide_risk_closure(:'q','owner',true) = 'pendente', 'Uma assinatura não basta');
select t_ok((select status from vendor_risks where id = :'r') = 'aberto', 'Risco segue aberto com uma assinatura');
select t_ok(t_errmsg(format($$select decide_risk_closure(%L,'owner',true)$$, :'q')) like '%já foi assinado%', 'Ninguém assina duas vezes');
select t_as('0e');
select t_ok(t_errmsg(format($$select decide_risk_closure(%L,'committee',false,'não')$$, :'q')) like '%escreva o motivo%', 'Recusar pede motivo');
select t_ok(decide_risk_closure(:'q','committee',true,'Prova sintética conferida') = 'encerrado', 'Com todas as assinaturas, encerra');
select t_ok((select row(status, closure_evidence, closed_by) = row('encerrado'::text, 'Certificado sintético nº 123'::text, '00000000-0000-0000-0000-00000000000b'::uuid) from vendor_risks where id = :'r'), 'Risco encerrado com a prova e quem pediu');

-- R1: risco encerrado não recebe ação nem aceite
select t_as('0b');
select t_ok(t_errmsg(format($$insert into remediation_actions(risk_id,title,owner_party,owner_id,due_date) values (%L,'Ação tardia','interno','00000000-0000-0000-0000-00000000000f', current_date + 10)$$, :'r')) = 'Risco encerrado não recebe nova ação', 'Risco encerrado não recebe ação');
select t_ok(t_errmsg(format($$insert into risk_acceptances(risk_id, justification, compensating_controls, valid_until) values (%L,'Justificativa sintética longa','Controle compensatório sintético', current_date + 30)$$, :'r')) = 'Risco encerrado não recebe aceite', 'Risco encerrado não recebe aceite');

-- R1: recusa, cancelamento e alçada que sobe no meio
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,created_by)
  values (:'v','Risco 4 sint','seguranca',2,2,2,2,auth.uid()) returning id as r4 \gset
select close_vendor_risk(:'r4', 'Serviço sintético desligado', 'Ata sintética da reunião 7');
select id as q4 from risk_closure_requests where risk_id = :'r4' \gset
select t_as('0f');
select t_ok(decide_risk_closure(:'q4','owner',false,'Falta a prova do desligamento') = 'recusado', 'Dono recusa com motivo');
select t_ok((select status from vendor_risks where id = :'r4') = 'aberto', 'Recusado, o risco segue aberto');
select t_as('0b');
reset role;
select t_ok((select count(*) from notifications where ref_id = :'q4' and title = 'Encerramento de risco recusado') = 1, 'Quem pediu fica sabendo da recusa');
set role authenticated;
select close_vendor_risk(:'r4', 'Serviço sintético desligado', 'Ata sintética da reunião 8');
select id as q5 from risk_closure_requests where risk_id = :'r4' and status = 'pendente' \gset
select t_ok(t_errmsg(format($$select cancel_risk_closure(%L,'x')$$, :'q5')) like '%motivo do cancelamento%', 'Cancelar pede motivo');
select cancel_risk_closure(:'q5', 'Pedido aberto no risco errado');
select close_vendor_risk(:'r4', 'Serviço sintético desligado', 'Ata sintética da reunião 9');
select id as q6 from risk_closure_requests where risk_id = :'r4' and status = 'pendente' \gset
select t_ok((select required_levels = array['owner'] from risk_closure_requests where id = :'q6'), 'Risco baixo: só o dono');
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false) \g /dev/null
update vendors set is_critical = true, critical_justification = 'Fornecedor sintético virou crítico' where id = :'v';
set role authenticated; select t_as('0f');
select t_ok(decide_risk_closure(:'q6','owner',true) = 'pendente', 'Fornecedor virou crítico: o comitê também assina');
select t_as('0e');
select t_ok((select count(*) from my_pending_risk_closures() where request_id = :'q6' and level = 'committee') = 1, 'O pedido passa a esperar o comitê');
select t_ok(decide_risk_closure(:'q6','committee',true) = 'encerrado', 'Comitê completa o encerramento');

select t_as('0b');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,created_by)
  values (:'v','Risco queda sint','seguranca',4,4,4,4,auth.uid()) returning id as rq \gset
-- R5: 16 para 9 cai para dentro do apetite de segurança (9)
select t_ok(review_risk(:'rq',4,3,null,null,null,'controle sintetico parcial implantado') is not null, 'Queda pequena acima do apetite aplica direto');
select t_ok(review_risk(:'rq',3,3,null,null,null,'controle sintetico completo implantado') is null, 'Cair para dentro do apetite espera segunda pessoa');
select t_ok((select residual_score from vendor_risks where id = :'rq') = 12, 'Até lá vale a nota mais alta');
-- R1: com queda aberta, não encerra
select t_ok(t_errmsg(format($$select close_vendor_risk(%L, 'Risco deixou de existir no teste', 'Certificado sintético nº 123')$$, :'rq')) like '%pedido de queda%', 'Com queda aberta não encerra');
select id as d from risk_review_requests where risk_id = :'rq' and status = 'pendente' \gset
select t_as('0d');
reset role;
select t_ok((select link from notifications where ref_id = :'d' and user_id = auth.uid()) = '/painel/riscos/' || :'rq' || '#decidir', 'Aviso da queda abre a ficha do risco');
set role authenticated;
select approve_risk_review(:'d', true, 'evidência sintética conferida');
select t_as('0b');
select t_ok(review_risk(:'rq',2,3,null,null,null,'mais um controle sintetico') is not null, 'Dentro do apetite, queda pequena aplica direto');

-- R5: como o risco nasce
select t_ok(t_errmsg(format($$insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,created_by)
  values (%L,'Nasce sem controle','seguranca',5,5,1,1,auth.uid())$$, :'v')) like 'Descreva o controle%', 'Residual menor pede controle descrito');
select t_ok(t_errmsg(format($$insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,due_date,created_by)
  values (%L,'Prazo passado','seguranca',2,2,2,2,'2020-01-01',auth.uid())$$, :'v')) like '%não pode estar no passado%', 'Prazo não nasce no passado');
select t_ok(t_errmsg(format($$insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,created_by)
  values (%L,'Residual maior','seguranca',2,2,5,5,auth.uid())$$, :'v')) like '%residual_le_inherent%', 'Residual maior que o inerente segue recusado');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,existing_controls,created_by)
  values (:'v','Nasce 25 para 1','seguranca',5,5,1,1,'Cofre de senhas sintético com MFA',auth.uid()) returning id as rb \gset
select t_ok((select row(residual_score::int, residual_baseline::int) = row(25, 25) from vendor_risks where id = :'rb'), 'Nasce com a nota alta');
select t_ok((select row(res_likelihood::int, res_impact::int, status) = row(1, 1, 'pendente'::text) from risk_review_requests where risk_id = :'rb'), 'A nota baixa vira pedido');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,existing_controls,created_by)
  values (:'v','Nasce 20 para 16','seguranca',5,4,4,4,'Monitoramento sintético ativo',auth.uid()) returning id as rc \gset
select t_ok((select residual_score from vendor_risks where id = :'rc') = 16 and not exists (select 1 from risk_review_requests where risk_id = :'rc'), 'Residual ainda acima do apetite entra direto');

-- R5: risco a partir do achado alto
insert into findings(vendor_id,title,description,severity) values (:'v','Achado alto sint','Descrição sintética do achado','alto') returning id as f \gset
select t_ok(t_errmsg(format($$select promote_finding(%L,'seguranca',1,1)$$, :'f')) like 'A nota ficou abaixo%', 'Abaixo da gravidade pede motivo');
select promote_finding(:'f','seguranca',1,1,'Ambiente sintético isolado da rede') as rf \gset
select t_ok((select residual_score from vendor_risks where id = :'rf') = 10, 'Nasce na faixa do achado');
select t_ok((select count(*) from risk_review_requests where risk_id = :'rf' and status = 'pendente' and res_likelihood * res_impact = 1) = 1, 'A nota menor espera segunda pessoa');
insert into findings(vendor_id,title,description,severity) values (:'v','Achado alto sint 2','Descrição sintética do achado','alto') returning id as f2 \gset
select promote_finding(:'f2','seguranca',3,4) as rf2 \gset
select t_ok((select residual_score from vendor_risks where id = :'rf2') = 12 and not exists (select 1 from risk_review_requests where risk_id = :'rf2'), 'Na faixa do achado entra direto');
select t_as('0f');
select t_ok(t_err(format($$select promote_finding(%L,'seguranca',3,4)$$, :'f2')), 'Dono de risco não cria risco a partir do achado');
reset role;
select t_ok((select count(*) from audit_log where entity in ('risk_closure_requests','risk_closure_approvals')) >= 9, 'Pedidos e assinaturas ficam na trilha');
select t_ok(t_errmsg('delete from risk_closure_approvals') like 'Assinatura de encerramento%', 'Assinatura não se apaga');
