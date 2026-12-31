-- Migração 106: o risco de privacidade nasce com prazo, avisa o dono, recebe ação e aparece no fornecedor
-- ligado à operação e na decisão (itens 23, 24, 29, 35 e 46; R7 e R15). Só dados sintéticos.
\set ON_ERROR_STOP 1
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000081','encarregado81@example.com');
insert into profiles(user_id, role, display_name) values ('00000000-0000-0000-0000-000000000081','dpo','Encarregado Sint');
insert into business_areas(name, manager_id) values ('Área r81','00000000-0000-0000-0000-00000000000f');
select id as ar from business_areas where name = 'Área r81' \gset
select t_vendor_t1();
select id as v from vendors where name = 'Vend T1 Ltda' \gset
set role authenticated; select t_as('0b');
insert into processing_activities(code,name,purpose,legal_basis,area_id,data_subjects,data_categories,retention,security_measures)
  values ('novo','Operação r81','Finalidade sintética da operação','execucao_contrato',:'ar','{colaboradores}','{identificacao}','5 anos','Acesso por perfil com MFA') returning id as op \gset
insert into processing_activity_vendors(activity_id, vendor_id) values (:'op', :'v');
insert into ripd_screenings(code,activity_id,activity_code,activity_name,area_id,g_large_scale,s_new_technology,justification)
  values ('novo',:'op','-','-',:'ar',true,true,'Atinge toda a base sintética e usa tecnologia nova') returning id as t1, updated_at as visto \gset
\set alto '{"g_large_scale":true,"g_significant_effect":false,"s_new_technology":true,"s_public_monitoring":false,"s_automated_decision":false,"s_sensitive_or_vulnerable":false,"justification":"Atinge toda a base sintética e usa tecnologia nova"}'

-- 1. Prazo, controle em branco e aviso (24, 29, 46)
select t_as('81');
select conclude_ripd_screening(:'t1','Parecer sintético do Encarregado',4,5,:'alto',:'visto',repeat('Fazer o RIPD ',13),:'hoje'::date + 10) as c1 \gset
select risk_id as r from ripd_screenings where id = :'t1' \gset
select t_ok((select due_date = :'hoje'::date + 15 from vendor_risks where id = :'r'), 'Risco crítico nasce com 15 dias');
select t_ok((select existing_controls is null from vendor_risks where id = :'r'), 'Sem controle descrito, o campo fica em branco');
reset role;
select t_ok((select count(*) = 1 from notifications where ref_id = :'r' and kind = 'risco_novo' and user_id = '00000000-0000-0000-0000-00000000000f' and link = '/painel/riscos/' || :'r'), 'O dono do risco é avisado');
select t_ok(private.risk_due(12) = :'hoje'::date + 30 and private.risk_due(6) = :'hoje'::date + 90 and private.risk_due(2) = :'hoje'::date + 180, 'R7: 30, 90 e 180 dias nos outros níveis');

-- 2. A condição do parecer vira ação do dono do risco (24, R15)
select id as ac from remediation_actions where screening_id = :'t1' \gset
select t_ok((select vendor_id is null and risk_id = :'r' and owner_id = '00000000-0000-0000-0000-00000000000f' and owner_party = 'interno'
                    and due_date = :'hoje'::date + 10 and not visible_to_vendor and title like 'Condição do RIPD: Fazer o RIPD%' from remediation_actions where id = :'ac'), 'A condição vira ação com dono e prazo');
set role authenticated;
select t_as('10'); select t_ok((select count(*) = 0 from remediation_actions where id = :'ac'), 'Outro dono de risco não vê a ação');
select t_as('0f'); select t_ok((select count(*) = 1 from remediation_actions where id = :'ac'), 'O dono do risco vê a ação');
update remediation_actions set status = 'aguardando_validacao', evidence_note = 'RIPD sintético escrito e guardado' where id = :'ac';
reset role;
select t_ok((select count(*) = 2 from notifications where ref_id = :'ac' and kind = 'evidencia_recebida' and link = '/painel/riscos/' || :'r' || '#plano'), 'Os analistas recebem a evidência, com link para o risco');
select t_ok((select count(*) = 0 from notifications where ref_id = :'ac' and kind = 'evidencia_recebida' and user_id = '00000000-0000-0000-0000-000000000081'), 'O Encarregado não valida, então não recebe');
set role authenticated; select t_as('0b');
update remediation_actions set status = 'em_andamento', validation_note = 'Falta a data do RIPD sintético' where id = :'ac';
reset role;
select t_ok((select count(*) = 1 from notifications where ref_id = :'ac' and kind = 'acao_devolvida' and user_id = '00000000-0000-0000-0000-00000000000f'), 'A devolução avisa quem enviou');
set role authenticated; select t_as('0f');
update remediation_actions set status = 'aguardando_validacao', evidence_note = 'RIPD sintético com data e assinatura' where id = :'ac';
select t_as('0b');
update remediation_actions set status = 'concluida', validation_note = 'RIPD sintético conferido por inteiro', no_file_reason = 'O RIPD está na plataforma', validation_checklist = '{"matches":true,"readable":true,"scope":true}' where id = :'ac';
select t_ok((select status = 'concluida' and validated_by = auth.uid() from remediation_actions where id = :'ac'), 'O analista valida');

-- 3. Ação criada pela equipe em risco sem fornecedor
insert into remediation_actions(risk_id, title, owner_party) values (:'r', 'Ação sintética do analista', 'interno') returning id as a2 \gset
select t_ok((select owner_id = '00000000-0000-0000-0000-00000000000f' and due_date = :'hoje'::date + 15 and screening_id is null from remediation_actions where id = :'a2'), 'Sem dono e sem prazo, valem os do risco');
select t_ok(t_err(format($$insert into remediation_actions(risk_id, title, owner_party, screening_id) values (%L, 'Ação ligada por fora', 'interno', %L)$$, :'r', :'t1')), 'Só a conclusão da triagem liga a ação ao parecer');
select t_ok(t_errmsg(format($$insert into remediation_actions(risk_id, title, owner_party) values (%L, 'Ação para fornecedor', 'fornecedor')$$, :'r')) like 'Risco sem fornecedor recebe só ação interna%', 'Risco sem fornecedor não recebe ação de fornecedor');
select t_ok(t_err(format($$update remediation_actions set visible_to_vendor = true where id = %L$$, :'a2')), 'Ação sem fornecedor não vai para o portal');
select t_ok(t_errmsg($$insert into remediation_actions(risk_id, title, owner_party) values (gen_random_uuid(), 'Ação sem risco', 'interno')$$) like 'Ação precisa de um achado ou risco existente%', 'Risco inexistente é recusado');

-- 4. Segunda triagem: usa o risco aberto e a condição nova vira outra ação
insert into ripd_screenings(code,activity_id,activity_code,activity_name,area_id,g_large_scale,s_new_technology,justification)
  values ('novo',:'op','-','-',:'ar',true,true,'Segunda triagem sintética da mesma operação') returning id as t2, updated_at as visto2 \gset
select t_as('81');
select conclude_ripd_screening(:'t2','Outro parecer sintético do Encarregado',null,null,:'alto',:'visto2','Rever o prazo de guarda',:'hoje'::date + 20) as c2 \gset
reset role;
select t_ok((:'c2'::jsonb->>'linked')::boolean and (select count(*) = 1 from remediation_actions where screening_id = :'t2' and risk_id = :'r'), 'Condição nova no mesmo risco vira ação');
select t_ok((select count(*) = 2 from notifications where ref_id = :'r' and kind = 'risco_novo'), 'E o dono é avisado de novo');

-- 5. O risco aparece no fornecedor, sem o nome da operação (23)
set role authenticated; select t_as('0b');
select t_ok((select jsonb_array_length(x) = 1 and x->0->>'id' = :'r' and (x->0->>'above')::boolean and (x->0->>'residual')::int = 20
                    and x->0->>'activity' like 'ROPA-%' and x::text not like '%Operação r81%' from vendor_privacy_risks(:'v') x), 'O risco da operação aparece no fornecedor');
select t_as('10'); select t_ok(vendor_privacy_risks(:'v') = '[]', 'Quem não vê o fornecedor não vê o risco');
reset role;

-- 6. Decisão: o papel vem antes, e o risco avisa sem mudar a alçada (23, 35)
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
reset role; select set_config('request.jwt.claims','',false), set_config('request.jwt.claim.sub','',false);
update vendors set privacy_role = null, privacy_role_note = 'Preparo do teste sintético' where id = :'v';
set role authenticated; select t_as('0b');
select t_ok((decision_context(:'a')->>'role_missing')::boolean, 'O quadro avisa que falta o papel');
select t_ok(t_errmsg(format($$select decide_vendor(%L,'aprovado','Justificativa sintética da decisão')$$, :'a')) like 'Papel no tratamento não definido%', 'Sem o papel no tratamento não aprova');
select set_vendor_privacy_role(:'v','operador');
select t_ok(jsonb_array_length(decision_context(:'a')->'privacy_risks') = 1, 'O quadro mostra o risco de privacidade');
select decide_vendor(:'a','aprovado','Justificativa sintética da decisão') as d \gset
select t_ok((select not is_exception and not ('risco_acima' = any(approval_reasons)) and snapshot->'privacy_risks'->0->>'id' = :'r' from vendor_decisions where id = :'d'), 'Fica na foto da decisão e não vira exceção');

-- 7. Condição de aceite em risco sem fornecedor também vira ação (103 + 106)
insert into vendor_risks(title, category, likelihood, impact, residual_likelihood, residual_impact, source, risk_owner_id, created_by)
  values ('Risco sintético sem fornecedor','seguranca',2,3,2,3,'manual','00000000-0000-0000-0000-00000000000f', auth.uid()) returning id as s \gset
insert into risk_acceptances(risk_id, justification, compensating_controls, valid_until) values (:'s','Aceite sintético, com motivo escrito','Monitoramento manual sintético',:'hoje'::date + 60) returning id as ace \gset
select t_as('0f');
insert into acceptance_approvals(acceptance_id, level, decision, note, condition, condition_due) values (:'ace','owner','aprovado','Concordo com o aceite sintético','Rever o contrato sintético',:'hoje'::date + 5);
select t_ok((select count(*) = 1 from remediation_actions where acceptance_id = :'ace' and vendor_id is null and owner_id = auth.uid()), 'A condição do aceite vira ação mesmo sem fornecedor');

-- 8. RISK-02 conta a ação validada de risco sem fornecedor
reset role;
select t_ok((select denominator = 1 from _tprm_risk_indicator_values_base(false) where code = 'RISK-02'), 'RISK-02 conta a ação sem fornecedor');
