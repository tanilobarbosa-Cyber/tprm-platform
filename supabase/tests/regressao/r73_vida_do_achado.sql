-- Migração 098: vida do achado (R4, R5, R6 e reabertura com motivo). Só dados sintéticos.
\set ON_ERROR_STOP 1
set role authenticated; select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Achado Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select id as v from vendors where name = 'Vend Achado Ltda' \gset
insert into findings(vendor_id,title,description,severity) values (:'v','Achado médio sint','Descrição sintética','medio') returning id as f, due_date as d0 \gset

-- R4: a primeira prorrogação é do analista; da segunda em diante, do CISO
select t_ok(extend_finding(:'f', :'d0'::date + 30, 'Fornecedor pediu mais tempo') = 'prorrogado', 'Primeira prorrogação vale na hora');
select t_ok(t_err(format($$update findings set due_extended = false where id = %L$$, :'f')), 'A marca de prorrogado não se apaga');
select t_ok(extend_finding(:'f', :'d0'::date + 60, 'Fornecedor pediu mais tempo ainda') = 'pendente', 'A segunda vira pedido');
select t_ok((select due_date from findings where id = :'f') = :'d0'::date + 30, 'Prazo não muda enquanto o pedido espera');
select id as q from finding_extension_requests where finding_id = :'f' and status = 'pendente' \gset
select t_ok(t_errmsg(format($$select extend_finding(%L, %L, 'Mais uma vez o mesmo pedido')$$, :'f', :'d0'::date + 70)) like '%já tem pedido de prorrogação%', 'Um pedido aberto por achado');
select t_ok(t_err(format($$select decide_finding_extension(%L, true)$$, :'q')), 'Analista não aprova');
select t_ok(t_err(format($$update finding_extension_requests set status = 'aprovado' where id = %L$$, :'q')), 'Pedido não se aprova por UPDATE');
select t_as('0e');
select t_ok(t_err(format($$select decide_finding_extension(%L, true)$$, :'q')), 'Comitê não aprova prorrogação');
select t_as('0d','aal1');
select t_ok(t_err(format($$select decide_finding_extension(%L, true)$$, :'q')), 'CISO sem segundo fator não aprova');
select t_as('0d');
select t_ok(t_errmsg(format($$select decide_finding_extension(%L, false, 'não')$$, :'q')) like '%escreva o motivo%', 'Recusar pede motivo');
select decide_finding_extension(:'q', true);
select t_ok((select due_date from findings where id = :'f') = :'d0'::date + 60, 'Aprovada pelo CISO, o prazo muda');
reset role;
select t_ok(not exists (select 1 from notifications where ref_id = :'q' and read_at is null) and exists (select 1 from notifications where ref_id = :'q'), 'CISO avisado, e o aviso fecha com a decisão');
set role authenticated; select t_as('0b');

-- R4 e R5: gravidade sobe, vale o menor prazo, mesmo já prorrogado, e o risco ligado pede revisão
select t_ok(t_err(format($$update findings set due_date = current_date + 400 where id = %L$$, :'f')), 'Prazo não muda por UPDATE');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,created_by)
  values (:'v','Risco médio sint','seguranca',3,3,3,3,auth.uid()) returning id as r \gset
insert into finding_risks(finding_id, risk_id) values (:'f', :'r');
select extend_finding(:'f', :'d0'::date + 90, 'Terceiro pedido sintético de prazo');
update findings set severity = 'alto', severity_reason = 'Evidência nova mostra impacto maior' where id = :'f';
select t_ok((select due_date from findings where id = :'f') = (now() at time zone 'America/Sao_Paulo')::date + 30, 'Subiu a gravidade: prazo menor, contado de hoje');
select t_ok((select status from finding_extension_requests where finding_id = :'f' order by requested_at desc limit 1) = 'cancelado', 'Pedido de prazo cai quando a gravidade muda');
select t_ok((select next_review_at <= (now() at time zone 'America/Sao_Paulo')::date and review_reason like '%Achado médio sint%' from vendor_risks where id = :'r'), 'Risco ligado pede nova revisão, com o motivo');
select t_ok(t_err(format($$update vendor_risks set review_reason = null where id = %L$$, :'r')), 'O pedido de revisão não se apaga por UPDATE');
select review_risk(:'r',3,4,null,null,null,'Nota revista após a gravidade do achado', 3, 4);
select t_ok((select review_reason is null and next_review_at > current_date from vendor_risks where id = :'r'), 'Revisar o risco fecha o pedido');

-- R5: ligar a um risco abaixo da gravidade
insert into findings(vendor_id,title,description,severity) values (:'v','Achado crítico sint','Descrição sintética','critico') returning id as fc \gset
select t_ok(t_errmsg(format($$insert into finding_risks(finding_id, risk_id) values (%L,%L)$$, :'fc', :'r')) like '%abaixo da gravidade%', 'Achado crítico não se liga a risco 12');

-- R6: alto ou crítico tem risco ligado ou motivo escrito
select t_ok(t_errmsg(format($$select waive_finding_risk(%L, 'nao nao')$$, :'fc')) like '%motivo%', 'Dispensa pede motivo de verdade');
select t_ok(t_errmsg(format($$select waive_finding_risk(%L, 'Coberto por outro processo sintético')$$, :'f')) like '%já tem risco%', 'Com risco ligado não há o que dispensar');
select waive_finding_risk(:'fc', 'Coberto por outro processo sintético');
select t_ok((select risk_waiver_reason is not null and risk_waived_by = auth.uid() from findings where id = :'fc'), 'Motivo, autor e data ficam no achado');
select t_ok(t_err(format($$update findings set risk_waiver_reason = 'troca' where id = %L$$, :'fc')), 'Dispensa só por função');
select t_as('0f');
select t_ok(t_err(format($$select waive_finding_risk(%L, 'Coberto por outro processo sintético')$$, :'fc')), 'Dono de risco não dispensa');

-- Reabrir: achado fechado não muda; reabrir pede motivo e guarda o encerramento
select t_as('0b');
insert into findings(vendor_id,title,description,severity) values (:'v','Achado baixo sint','Descrição sintética','baixo') returning id as fb \gset
insert into remediation_actions(finding_id, title, owner_party) values (:'fb','Corrigir sintético','interno') returning id as a \gset
update remediation_actions set status = 'aguardando_validacao', evidence_note = 'Evidência sintética da correção' where id = :'a';
select t_as('0c');
update remediation_actions set status = 'concluida', validation_note = 'Conferido no teste sintético', no_file_reason = 'Conferido na tela do sistema', validation_checklist = '{"matches":true,"readable":true,"scope":true}' where id = :'a';
select t_ok((select status from findings where id = :'fb') = 'encerrado', 'Ação validada encerra o achado');
select t_ok(t_errmsg(format($$update findings set title = 'Outro título' where id = %L$$, :'fb')) like '%Achado encerrado não muda%', 'Título não muda depois de fechado');
select t_ok(t_errmsg(format($$update findings set closure_note = 'Outra nota de encerramento' where id = %L$$, :'fb')) like '%Achado encerrado não muda%', 'Nota de encerramento não muda');
select t_ok(t_errmsg(format($$update findings set status = 'aberto' where id = %L$$, :'fb')) like '%Achado encerrado não muda%', 'Não reabre por UPDATE');
select t_ok(t_errmsg(format($$update findings set status = 'descartado' where id = %L$$, :'fb')) like '%Achado encerrado não muda%', 'Encerrado não vira descartado');
select t_ok(t_errmsg(format($$select reopen_finding(%L, 'x')$$, :'fb')) like '%motivo%', 'Reabrir pede motivo');
select reopen_finding(:'fb', 'O problema voltou no teste sintético');
select t_ok((select status = 'aberto' and closed_by is null and closure_note is null from findings where id = :'fb'), 'Achado reaberto');
select t_ok((select before ->> 'closed_by' = '00000000-0000-0000-0000-00000000000c' and before ->> 'closure_note' like 'Encerrado automaticamente%' and note like 'O problema voltou%'
  from finding_events where finding_id = :'fb' and kind = 'reaberto'), 'O encerramento anterior fica guardado');
select t_ok(t_err(format($$update finding_events set note = 'troca' where finding_id = %L$$, :'fb')), 'O histórico não muda');
select pg_sleep(0.01);
select t_ok(t_errmsg(format($$update findings set status = 'encerrado', closure_note = 'Fechando com a ação antiga' where id = %L$$, :'fb')) like '%ação validada%', 'A ação validada antes não encerra de novo');

-- 58: exceção de CISO fica no histórico
select t_as('0d');
select decide_finding_exception(:'fc', 'medio', false, 'Controle compensatório sintético conferido');
select t_ok((select before ->> 'severity' = 'critico' and after ->> 'severity' = 'medio' and created_by = auth.uid() from finding_events where finding_id = :'fc' and kind = 'excecao'), 'Rebaixamento por exceção registrado');
reset role;
select t_ok((select count(distinct entity) = 2 from audit_log where entity in ('finding_events','finding_extension_requests')), 'Tudo na trilha');
select t_ok(t_err('delete from finding_events'), 'O histórico não se apaga');
