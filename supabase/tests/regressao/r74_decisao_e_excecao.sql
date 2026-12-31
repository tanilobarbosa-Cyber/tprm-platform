-- Migração 099: decisão e exceção (R2). Só dados sintéticos.
\set ON_ERROR_STOP 1
-- 1. Tier 1: a decisão do analista só vale com a assinatura do CISO (ou do comitê).
select t_vendor_t1();
reset role;
select id as v from vendors where name = 'Vend T1 Ltda' \gset
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'a','aprovado','aprovado igual ao calculado') as d1 \gset
select t_ok((select status = 'pendente' and not is_exception and approval_reasons = array['tier1'] from vendor_decisions where id = :'d1'), 'Tier 1 igual ao calculado espera assinatura, sem ser exceção');
select t_ok(not vendor_has_valid_decision(:'v'), 'Sem a assinatura, o fornecedor não tem decisão válida');
reset role;
select t_ok((select title like 'Decisão para assinar:%' and body like '%Tier 1%' from notifications where ref_id = :'d1' limit 1), 'O aviso diz que é assinatura, e por quê');
set role authenticated; select t_as('0b');
select t_ok(t_err(format($$select approve_vendor_decision(%L, true, 'analista assinando sozinho')$$, :'d1')), 'Analista não assina');
select t_ok(t_err(format($$update vendor_decisions set approval_reasons = '{}' where id = %L$$, :'d1')), 'O motivo da assinatura não muda por fora');
select t_as('0d');
select t_ok(t_errmsg(format($$select approve_vendor_decision(%L, false, 'não')$$, :'d1')) like 'Justificativa obrigatória%', 'Recusar pede motivo');
select approve_vendor_decision(:'d1', false, 'Falta confirmar o contrato com o jurídico');

-- 2. Pedido de novo: a recusa anterior acompanha o pedido (67).
select t_as('0b');
select decide_vendor(:'a','aprovado','segundo pedido, com o contrato conferido') as d2 \gset
select t_ok((select snapshot -> 'previous_refusals' -> 0 ->> 'note' = 'Falta confirmar o contrato com o jurídico'
                and snapshot -> 'previous_refusals' -> 0 ->> 'role' = 'ciso' from vendor_decisions where id = :'d2'), 'A foto guarda a recusa anterior');
reset role;
select t_ok((select body like '%Já houve 1 recusa%' from notifications where ref_id = :'d2' limit 1), 'O aviso conta a recusa anterior');
set role authenticated; select t_as('0d');
select t_ok(jsonb_array_length(decision_context(:'a') -> 'refusals') = 1, 'Quem aprova vê a recusa anterior na tela');
select approve_vendor_decision(:'d2', true, 'Contrato conferido, assinado pelo CISO');
select t_ok((select status = 'vigente' and approved_role = 'ciso' and exception_valid_until is null
                and valid_until = (now() at time zone 'America/Sao_Paulo')::date + interval '12 months' from vendor_decisions where id = :'d2'), 'Assinatura sem exceção não pede validade; vale até a reavaliação');

-- 3. Virou crítico: a decisão assinada só pelo CISO volta ao comitê.
select t_as('0b');
update vendors set is_critical = true, critical_justification = 'virou crítico no teste sintético' where id = :'v';
select t_ok((select status = 'pendente' and 'critico' = any (approval_reasons) from vendor_decisions where id = :'d2'), 'Decisão do CISO volta ao comitê quando o fornecedor vira crítico');
select t_as('0d');
select t_ok(t_errmsg(format($$select approve_vendor_decision(%L, true, 'ciso no fornecedor crítico')$$, :'d2')) like 'Só o comitê%', 'CISO não assina fornecedor crítico');
select t_as('0e'); select approve_vendor_decision(:'d2', true, 'Comitê assina o fornecedor crítico');
select t_ok((select status = 'vigente' and approved_role = 'committee' from vendor_decisions where id = :'d2'), 'Comitê assina o crítico');

-- 4. Risco acima do limite: aprovar vira exceção com validade (3). Fornecedor Tier 3, não crítico.
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Limite Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select id as w from vendors where name = 'Vend Limite Ltda' \gset
reset role;
select t_mk('Vend Limite Ltda',3,array['ISO27001','LGPD']) as b0 \gset
select t_fill(:'b0','sim'); select t_review(:'b0','comprova');
select t_as('0b'); select review_assessment(:'b0','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'b0','aprovado','tier 3 sem risco acima do limite') as e0 \gset
select t_ok((select status = 'vigente' and approval_reasons = '{}' and approved_by is null from vendor_decisions where id = :'e0'), 'Tier 3 sem risco acima do limite: a decisão do analista basta');
-- achado manual de antes desta avaliação, e risco acima do limite
insert into findings(vendor_id,title,description,severity) values (:'w','Achado antigo sint','Aberto antes da reavaliação','alto') returning id as fa \gset
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id) values (:'w','Risco acima sintético','seguranca',4,4,4,4,'00000000-0000-0000-0000-00000000000f') returning id as r \gset
reset role;
select t_mk('Vend Limite Ltda',3,array['ISO27001','LGPD']) as b \gset
select t_fill(:'b','sim'); select t_review(:'b','comprova');
select t_as('0b'); select review_assessment(:'b','concluir');
set role authenticated; select t_as('0b');
select t_ok((select jsonb_array_length(c -> 'risks_above') = 1 and (c -> 'risks_above' -> 0 ->> 'residual')::int = 16 and (c -> 'risks_above' -> 0 ->> 'limit')::int = 9
                and jsonb_array_length(c -> 'findings') >= 1 and exists (select 1 from jsonb_array_elements(c -> 'findings') f where f ->> 'id' = :'fa' and not (f ->> 'current')::boolean)
               from (select decision_context(:'b') c) x), 'A tela mostra o risco acima do limite e o achado antigo antes de decidir');
select t_ok(t_errmsg(format($$select decide_vendor(%L,'condicional_a','condicional com achado antigo sem ação')$$, :'b')) like 'Plano de remediação obrigatório%', 'O plano obrigatório conta também o achado antigo');
select decide_vendor(:'b','aprovado','aprovar com risco acima do limite') as e1 \gset
select t_ok((select is_exception and status = 'pendente' and approval_reasons = array['risco_acima'] and computed_verdict = verdict from vendor_decisions where id = :'e1'), 'Aprovar com risco acima do limite vira exceção');
select t_ok((select snapshot -> 'risks_above' -> 0 ->> 'id' = :'r' and exists (select 1 from jsonb_array_elements(snapshot -> 'vendor_findings') f where f ->> 'id' = :'fa') from vendor_decisions where id = :'e1'), 'A foto guarda o risco e todos os achados abertos do fornecedor');
select t_as('0d');
select t_ok(t_errmsg(format($$select approve_vendor_decision(%L, true, 'sem validade no teste')$$, :'e1')) like 'Validade da exceção%', 'Exceção segue pedindo validade');
select approve_vendor_decision(:'e1', true, 'Aceito por três meses, com plano', current_date + 90);
select t_ok((select v.next_review_at = d.valid_until and d.valid_until = current_date + 90 from vendor_decisions d join vendors v on v.id = d.vendor_id where d.id = :'e1'), 'A reavaliação cai no fim da exceção, não anos depois (14)');
select t_as('0b');
-- 5. Vetar não espera ninguém, mesmo com risco acima do limite e fornecedor crítico.
update vendors set is_critical = true, critical_justification = 'crítico no teste sintético' where id = :'w';
select t_ok((select status from vendor_decisions where id = :'e1') = 'pendente', 'Exceção do CISO volta ao comitê');
select t_as('0e'); select approve_vendor_decision(:'e1', false, 'Comitê não aceita o risco');
select t_as('0b');
select decide_vendor(:'b','vetado','vetado depois da recusa do comitê') as e2 \gset
select t_ok((select status = 'vigente' and not is_exception and approval_reasons = '{}' from vendor_decisions where id = :'e2'), 'Veto vale na hora');

-- 6. Risco que passou do limite entre o pedido e a assinatura: a assinatura simples não cobre.
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, privacy_role, business_owner_id, created_by) values
 ('Vend Corrida Ltda','SaaS','saas','sensivel','logico','alta','alto','nao','operador','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select id as x from vendors where name = 'Vend Corrida Ltda' \gset
reset role;
select t_mk('Vend Corrida Ltda',1,array['ISO27001','LGPD']) as c \gset
select t_fill(:'c','sim'); select t_review(:'c','comprova');
select t_as('0b'); select review_assessment(:'c','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'c','aprovado','tier 1 sem risco na hora do pedido') as g \gset
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id) values (:'x','Risco novo sintético','seguranca',4,4,4,4,'00000000-0000-0000-0000-00000000000f');
select t_as('0d');
select t_ok(t_errmsg(format($$select approve_vendor_decision(%L, true, 'assinar sem ver o risco novo')$$, :'g')) like 'O quadro mudou%', 'Risco novo acima do limite barra a assinatura simples');
select approve_vendor_decision(:'g', false, 'Refazer o pedido com o risco novo');

-- 7. Respostas que contradizem a ROPA aparecem para quem decide (3).
reset role;
update assessment_answers a set answer = 'na', na_justification = 'Não há transferência (sintético)', gate_answer = 'nao'
  from questionnaire_items i join assessments s on s.questionnaire_id = i.questionnaire_id
 where s.id = :'c' and a.assessment_id = s.id and a.position = i.position and i.code = 'TP-PRI-03';
update vendors set privacy_role = 'operador' where id = :'x';
insert into business_areas(name) values ('Área r74 Sint');
insert into processing_activities(code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention, international_transfer, transfer_country_codes, transfer_mechanism, security_measures)
 select 'ROPA-974', 'Operação sintética', 'Finalidade sintética do teste', 'execucao_contrato', id, array['clientes'], array['contato'], '5 anos', true, '{US}'::text[], 'clausulas_padrao', 'Acesso por perfil com MFA' from business_areas limit 1;
insert into processing_activity_vendors(activity_id, vendor_id) select id, :'x' from processing_activities where name = 'Operação sintética';
set role authenticated; select t_as('0b');
select t_ok((select c -> 'conflicts' -> 0 ->> 'code' = 'transferencia_ropa_sim' from (select decision_context(:'c') c) q), 'Resposta "não há transferência" contra a ROPA vira aviso');
-- 8. Leitura no escopo.
select t_as('10');
select t_ok(decision_context(:'c') is null, 'Dono de outra área não vê o quadro da decisão');
reset role; select t_ok(not has_function_privilege('anon', 'decision_context(uuid)', 'execute'), 'Sem login, nada');
