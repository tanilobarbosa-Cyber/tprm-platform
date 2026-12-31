-- Migração 109: o fornecedor vê o resultado e a gravidade, o aviso abre a tela certa, e ele pode contestar e retirar
-- um envio (itens 77, 78, 79 e 82; R16). Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select id as v from vendors where name = 'Vend T1 Ltda' \gset
select t_mk('Vend T1 Ltda',1,array['ISO27001']) as s \gset
select t_fill(:'s','sim');
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000097','c97@example.com');
begin;
insert into vendor_contacts(vendor_id, name, email) values (:'v', 'Contato Sint', 'c97@example.com');
select private.op_set('app.vendor_link', 'on');
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000097' where email = 'c97@example.com';
select private.op_set('app.vendor_link', 'off');
commit;
insert into findings(vendor_id, title, description, severity, origin) values (:'v','Texto interno do achado','Descrição interna do achado','alto','manual') returning id as f \gset
set role authenticated; select t_as('0b');
insert into remediation_actions(finding_id, title, owner_party, vendor_brief) values (:'f','Publicar a política','fornecedor','Publique a política e mande a data') returning id as a \gset

-- 1. Gravidade e pedido no portal, sem o texto interno (78); o aviso abre a correção (79)
select t_as('97');
select t_ok(vendor_action_open(:'a')->>'severity' = 'alto' and vendor_action_open(:'a')->>'brief' = 'Publique a política e mande a data', 'O portal mostra a gravidade e o que foi pedido');
select t_ok(vendor_action_open(:'a')::text not like '%interno do achado%' and vendor_action_open(:'a')::text not like '%interna do achado%', 'O texto interno do achado não vai ao portal');
reset role;
select t_ok((select count(*) = 1 from notifications where ref_id = :'a' and kind = 'acao_nova' and link = '/fornecedor/acao/' || :'a'), 'O aviso abre a própria correção');

-- 2. Retirar o envio (82)
set role authenticated; select t_as('97');
select t_ok(t_errmsg(format('select vendor_action_withdraw(%L)', :'a')) like 'Este envio já foi analisado%', 'Sem envio não há o que retirar');
select vendor_action_submit(:'a','Texto enviado por engano',null,null);
select t_as('0f'); select t_ok(t_err(format('select vendor_action_withdraw(%L)', :'a')), 'Quem não é o fornecedor não retira');
select t_as('97');
select vendor_action_withdraw(:'a');
select t_ok(vendor_action_open(:'a')->>'status' = 'em_andamento' and vendor_action_open(:'a')->'submissions'->0->>'outcome' = 'retirada'
        and vendor_action_open(:'a')->>'return_note' is null and vendor_action_open(:'a')->'history'->0->>'kind' = 'retirada', 'A retirada fica no histórico e não parece devolução');
reset role;
select t_ok((select count(*) = 0 from notifications where ref_id = :'a' and kind = 'acao_devolvida'), 'Ninguém recebe aviso de devolução');
set role authenticated; select t_as('97');
select vendor_action_submit(:'a','A política foi escrita',null,null);
select t_as('0b');
update remediation_actions set status = 'em_andamento', validation_note = 'Falta publicar a política' where id = :'a';
select t_as('97');
select vendor_action_submit(:'a','A política foi aprovada',null,null); select vendor_action_withdraw(:'a');
select t_ok(t_errmsg(format($$select vendor_action_submit(%L,'A política foi escrita',null,null)$$, :'a')) like 'Este texto é igual%', 'Retirar não abre atalho para o texto devolvido');

-- 3. Contestar: o analista decide (82, R16)
select t_ok(t_errmsg(format($$select vendor_action_dispute(%L,'aaaaaaaaaaaa')$$, :'a')) like 'Contestação: explique%', 'Contestação pede motivo de verdade');
select vendor_action_dispute(:'a','A política não se aplica ao serviço');
select t_ok(t_errmsg(format($$select vendor_action_dispute(%L,'Outro motivo qualquer aqui')$$, :'a')) like 'Contestação: já existe%', 'Uma contestação por vez');
select t_as('0b'); select id as d from action_disputes where action_id = :'a' and status = 'pendente' \gset
select t_ok(t_err(format($$update action_disputes set status = 'aceita' where id = %L$$, :'d')), 'Ninguém grava direto');
select t_as('0a'); select t_ok(t_errmsg(format($$select decide_action_dispute(%L,true,'Aceito pelo administrador')$$, :'d')) like 'Contestação: só o analista%', 'O administrador não decide');
select t_as('97'); select t_ok(t_err(format($$select decide_action_dispute(%L,true,'Aceito por mim mesmo')$$, :'d')), 'O fornecedor não decide a própria contestação');
select t_as('0b');
select t_ok(t_errmsg(format($$select decide_action_dispute(%L,false,'')$$, :'d')) like 'Contestação: escreva a resposta%', 'A resposta é obrigatória');
select decide_action_dispute(:'d', false, 'O serviço guarda dados, a política vale');
select t_as('97');
select t_ok(vendor_action_open(:'a')->'dispute'->>'decision_note' = 'O serviço guarda dados, a política vale' and vendor_action_open(:'a')->>'status' = 'em_andamento', 'Mantida: a correção continua, com a resposta à vista');
select t_ok(t_errmsg(format($$select vendor_action_dispute(%L,'A POLÍTICA não se aplica  ao serviço')$$, :'a')) like 'Contestação: este motivo já%', 'O mesmo motivo não volta');
select vendor_action_dispute(:'a','O contrato mudou e o serviço saiu');
select vendor_action_submit(:'a','Mesmo assim, política publicada',null,null);
select t_ok(vendor_action_open(:'a')->'dispute'->>'status' = 'encerrada', 'Enviar a correção encerra a contestação aberta');
select vendor_action_withdraw(:'a');
select vendor_action_dispute(:'a','Serviço encerrado em dezembro');
select t_as('0b'); select id as d2 from action_disputes where action_id = :'a' and status = 'pendente' \gset
select decide_action_dispute(:'d2', true, 'Confirmei o fim do serviço');
select t_ok((select status = 'cancelada' from remediation_actions where id = :'a') and (select status not in ('encerrado','descartado') from findings where id = :'f'), 'Aceita: a correção sai do plano, e o achado segue aberto');
select t_as('97');
select t_ok(vendor_action_open(:'a')->'dispute'->>'status' = 'aceita' and vendor_action_open(:'a')->'history'->0->>'kind' = 'cancelada', 'O fornecedor ainda vê a correção retirada e a resposta');

-- 4. O resultado, sem a nota nem o parecer (77)
reset role; select set_config('request.jwt.claims','',false), set_config('request.jwt.claim.sub','',false);
update assessments set status = 'concluido' where id = :'s';
insert into vendor_decisions(vendor_id, assessment_id, snapshot, final_score, computed_verdict, verdict, justification, status, decided_by, valid_until)
  values (:'v', :'s', '{}', 77, 'condicional_a', 'condicional_a', 'Parecer interno sigiloso', 'vigente', '00000000-0000-0000-0000-00000000000b', current_date + 90);
select t_ok((select count(*) = 1 from notifications where kind = 'resultado_avaliacao' and ref_id = :'s' and link = '/fornecedor/questionario/' || :'s'), 'O fornecedor é avisado do resultado');
set role authenticated; select t_as('97');
select t_ok((select x->'result'->>'outcome' = 'condicoes' and x->'result'->>'valid_until' is not null from jsonb_array_elements(vendor_dashboard()->'questionnaires') x where x->>'id' = :'s'), 'O Início do portal mostra o resultado');
select t_ok(vendor_assessment_open(:'s')->'result'->>'outcome' = 'condicoes' and jsonb_typeof(vendor_assessment_open(:'s')->'pending') = 'array' and jsonb_typeof(vendor_assessment_open(:'s')->'complements') = 'array', 'O questionário mostra o resultado, o que falta e os complementos');
select t_ok(vendor_assessment_open(:'s')::text not like '%sigiloso%' and vendor_dashboard()::text not like '%sigiloso%' and not (vendor_assessment_open(:'s')->'result' ? 'score'), 'A nota e o parecer não vão ao portal');
reset role;
