-- Migração 107: o dono propõe, o analista aprova; arquivo na ação interna; entrega parcial; aviso de risco novo
-- (itens 49, 53, 55, 85 e 100; R15 e R17). Só dados sintéticos.
\set ON_ERROR_STOP 1
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset
select t_vendor_t1();
select id as v from vendors where name = 'Vend T1 Ltda' \gset
\set dono '00000000-0000-0000-0000-00000000000f'
set role authenticated; select t_as('0b');

-- 1. Aviso ao dono (100)
insert into vendor_risks(title, category, likelihood, impact, residual_likelihood, residual_impact, source, risk_owner_id, created_by)
  values ('Risco sintético r82','seguranca',2,3,2,3,'manual',:'dono', auth.uid()) returning id as r \gset
reset role;
select t_ok((select count(*) = 1 from notifications where ref_id = :'r' and kind = 'risco_novo' and user_id = :'dono' and link = '/painel/riscos/' || :'r'), 'O dono é avisado do risco novo');
set role authenticated; select t_as('0b');
update vendor_risks set risk_owner_id = '00000000-0000-0000-0000-000000000010', owner_change_reason = 'Troca sintética de responsável' where id = :'r';
update vendor_risks set risk_owner_id = :'dono', owner_change_reason = 'Volta sintética ao dono anterior' where id = :'r';
reset role;
select t_ok((select count(*) = 1 from notifications where ref_id = :'r' and kind = 'risco_novo' and user_id = '00000000-0000-0000-0000-000000000010'), 'Quem recebe o risco numa troca também é avisado');
set role authenticated; select t_as('0b');
select t_ok(risk_owner_access(:'r') ? 'last', 'A equipe vê o último acesso do dono');
select t_as('10'); select t_ok(risk_owner_access(:'r') is null, 'Outro dono não vê o acesso de ninguém');

-- 2. Proposta de ação (49)
select t_ok(t_errmsg(format($$select propose_action(%L,'Ação sintética',%L,'Motivo sintético válido')$$, :'r', :'hoje'::date + 20)) like 'Proposta: só o dono do risco%', 'Quem não é dono não propõe');
select t_as('0f');
select t_ok(t_err(format($$insert into remediation_actions(risk_id,title,owner_party,due_date) values (%L,'Direto na tabela','interno',%L)$$, :'r', :'hoje'::date + 20)), 'O dono segue sem criar ação direto');
select t_ok(t_err(format($$insert into action_proposals(kind,risk_id,title,due_date,reason,proposed_by) values ('acao',%L,'Direto',%L,'Motivo sintético',auth.uid())$$, :'r', :'hoje'::date + 20)), 'Nem grava a proposta por fora');
select t_ok(t_errmsg(format($$select propose_action(%L,'Ação sintética',%L,'Motivo sintético válido')$$, :'r', :'hoje'::date - 1)) like 'Proposta: informe um prazo%', 'Prazo no passado é recusado');
select t_ok(t_errmsg(format($$select propose_action(%L,'Ação sintética',%L,'aaaaaaaaaaaa')$$, :'r', :'hoje'::date + 5)) like 'Proposta: explique o motivo%', 'Motivo vazio de sentido é recusado');
select propose_action(:'r','Ativar MFA nas 6 contas',:'hoje'::date + 20,'As contas de serviço ficam com a minha equipe') as p1 \gset
select propose_action(:'r','Trocar o sistema inteiro',:'hoje'::date + 40,'Seria uma saída definitiva do problema') as p2 \gset
select propose_action(:'r','Proposta que será retirada',:'hoje'::date + 40,'Vou retirar esta proposta sintética') as p3 \gset
select withdraw_action_proposal(:'p3');
select t_ok((select count(*) = 0 from remediation_actions where risk_id = :'r'), 'Proposta ainda não é ação');
select t_ok(t_err(format($$select decide_action_proposal(%L,true,null)$$, :'p1')), 'O dono não aprova a própria proposta');
select t_as('0a'); select t_ok(t_errmsg(format($$select decide_action_proposal(%L,true,null)$$, :'p1')) like 'Proposta: só o analista%', 'O administrador não decide (R9)');
select t_as('10'); select t_ok((select count(*) = 0 from action_proposals), 'Outro dono não vê a proposta');
reset role;
select t_ok((select count(*) = 2 from notifications where ref_id = :'p1' and kind = 'proposta_acao' and link = '/painel/riscos/' || :'r' || '#propostas'), 'Os analistas recebem a proposta');
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format($$select decide_action_proposal(%L,false,'nao')$$, :'p2')) like 'Proposta: escreva o motivo%', 'Recusa pede motivo');
select decide_action_proposal(:'p2',false,'Custo alto demais para este risco');
select t_ok(t_errmsg(format($$select decide_action_proposal(%L,true,null)$$, :'p3')) like 'Proposta: esta proposta já%', 'Proposta retirada não é aprovada');
select decide_action_proposal(:'p1',true,null);
select action_id as ac from action_proposals where id = :'p1' \gset
select t_ok((select owner_id = :'dono' and due_date = :'hoje'::date + 20 and status = 'aberta' and owner_party = 'interno' from remediation_actions where id = :'ac'), 'Aprovada, vira ação do dono com o prazo dele');
reset role;
select t_ok((select count(*) = 2 from notifications where kind = 'proposta_decidida' and user_id = :'dono' and ref_id in (:'p1', :'p2')), 'O dono sabe da aprovação e da recusa');
select t_ok((select count(*) >= 2 from audit_log where entity = 'action_proposals' and entity_id = :'p1'), 'A proposta fica na trilha');

-- 3. Prazo novo (49, R15)
set role authenticated; select t_as('0b');
reset role;
set role authenticated; select t_as('0f');
select t_ok(t_err(format($$update remediation_actions set due_date = %L where id = %L$$, :'hoje'::date + 90, :'ac')), 'O prazo não muda direto na tabela');
select propose_action_due(:'ac',:'hoje'::date + 30,'O fornecedor da ferramenta atrasou a entrega') as p4 \gset
select t_ok(t_errmsg(format($$select propose_action_due(%L,%L,'Outro pedido ao mesmo tempo')$$, :'ac', :'hoje'::date + 35)) like 'Proposta: já existe%', 'Um pedido de prazo por vez');
select t_as('0c'); select decide_action_proposal(:'p4',true,null);
select t_ok((select due_date = :'hoje'::date + 30 from remediation_actions where id = :'ac'), 'Prazo aprovado passa a valer');

-- 4. Arquivo na ação interna (53)
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false) \g /dev/null
select rotate_evidence_receipt_key() as k \gset
select :'ac' || '/' || gen_random_uuid() || '.pdf' as f \gset
set role authenticated;
select t_as('10'); select t_ok(not can_upload_evidence(:'f'), 'Outro dono não envia arquivo');
select t_as('0f'); select t_ok(can_upload_evidence(:'f'), 'O responsável envia arquivo');
reset role;
insert into storage.objects(bucket_id, name, owner, owner_id, metadata) values ('evidencias', :'f', :'dono', :'dono', '{"mimetype":"application/pdf","size":1200}');
select encode(private.hmac_sha256(decode(:'k','hex'), convert_to(:'f' || '|' || repeat('a',64) || '|pdf','UTF8')),'hex') as rec \gset
set role authenticated; select t_as('0f');
select t_ok(t_err(format($$select register_evidence_file(%L,'x.pdf',%L,%L)$$, :'f', repeat('a',64), repeat('0',64))), 'Sem o recibo do servidor não registra');
select register_evidence_file(:'f','prova.pdf',repeat('a',64),:'rec') as fid \gset
select t_ok((select vendor_id is null and uploaded_via = 'app' and uploaded_by = :'dono' from evidence_files where id = :'fid'), 'O arquivo entra na ação do risco sem fornecedor');
select t_as('0b'); select t_ok(evidence_file_path(:'fid') is not null, 'O analista abre o arquivo');
select t_as('10'); select t_ok(evidence_file_path(:'fid') is null and (select count(*) = 0 from evidence_files), 'Outro dono não vê nem abre');

-- 5. Entrega parcial (55)
select t_as('0f');
update remediation_actions set status = 'aguardando_validacao', evidence_note = 'MFA ativo em 5 das 6 contas', remaining_note = 'Falta a conta de serviço legada' where id = :'ac';
select t_ok(not can_upload_evidence(:'ac' || '/' || gen_random_uuid() || '.pdf'), 'Depois de enviada, não entra arquivo novo');
select t_as('0b');
select t_ok(t_errmsg(format($$update remediation_actions set status='concluida', validation_note='Conferido por inteiro, sintético', validation_checklist='{"matches":true,"readable":true,"scope":true}' where id = %L$$, :'ac')) like 'Entrega parcial%', 'Parcial não fecha como completa');
select t_ok(t_errmsg(format($$select validate_action_partial(%L,'{}','Parte entregue conferida, sintético','Ativar MFA na conta legada',null)$$, :'ac')) like 'Validação exige%', 'O checklist continua obrigatório');
select validate_action_partial(:'ac','{"matches":true,"readable":true,"scope":true}','Parte entregue conferida, sintético','Ativar MFA na conta legada',null) as rest \gset
select t_ok((select status = 'concluida' from remediation_actions where id = :'ac')
        and (select status = 'aberta' and parent_id = :'ac' and owner_id = :'dono' and due_date = :'hoje'::date + 30 and title = 'O que falta: Ativar MFA na conta legada' from remediation_actions where id = :'rest'), 'A parte entregue fecha, e o que falta vira ação com o mesmo prazo');
select t_ok((select validation_checklist->>'partial' = 'true' from remediation_actions where id = :'ac'), 'O parecer diz que foi só uma parte');
select t_as('0f'); select t_ok(t_err(format($$select validate_action_partial(%L,'{}','x','y',null)$$, :'rest')), 'O dono não valida');

-- 6. Parcial pelo portal: o achado não se encerra (85)
reset role;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000098','c98@example.com');
begin;
insert into vendor_contacts(vendor_id, name, email) values (:'v', 'Contato Sint', 'c98@example.com');
select private.op_set('app.vendor_link', 'on');
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000098' where email = 'c98@example.com';
select private.op_set('app.vendor_link', 'off');
commit;
insert into findings(vendor_id, title, description, severity, origin) values (:'v','Achado sintético r82','Descrição sintética','medio','manual') returning id as f \gset
set role authenticated; select t_as('0b');
insert into remediation_actions(finding_id, title, owner_party) values (:'f','Revisar os acessos','fornecedor') returning id as pa \gset
select t_as('98');
select t_ok(t_errmsg(format($$select vendor_action_submit(%L,'Política revisada e aprovada',null,'nada')$$, :'pa')) like 'Descreva o que falta%', 'O que falta pede texto de verdade');
select vendor_action_submit(:'pa','Política revisada e aprovada',null,'Falta conferir a lista de acessos');
select t_ok(vendor_action_open(:'pa')->>'remaining_note' = 'Falta conferir a lista de acessos', 'O portal guarda o que falta');
select t_as('0b');
select validate_action_partial(:'pa','{"matches":true,"readable":true,"scope":true}','Política conferida, sintético','Conferir a lista de acessos',null,'Vi a política na reunião') as pr \gset
select t_ok((select status not in ('encerrado','descartado') from findings where id = :'f'), 'O achado segue aberto');
select t_ok((select visible_to_vendor and owner_party = 'fornecedor' and finding_id = :'f' from remediation_actions where id = :'pr'), 'O fornecedor recebe a ação do que falta');
select t_ok(not can_upload_evidence(:'pr' || '/' || gen_random_uuid() || '.pdf'), 'A equipe não põe arquivo em ação que o fornecedor vê');

-- 7. Achado: prazo novo não passa do SLA; condição não muda de prazo
insert into remediation_actions(finding_id, title, owner_party, owner_id, due_date) values (:'f','Ação interna do achado','interno',:'dono', :'hoje'::date + 5) returning id as ia \gset
select t_as('0f');
select t_ok(t_errmsg(format($$select propose_action_due(%L,%L,'Preciso de muito mais prazo')$$, :'ia', :'hoje'::date + 900)) like 'Proposta: o prazo passa do prazo do achado%', 'O prazo novo respeita o achado');

-- 8. Os avisos novos podem sair do e-mail (o da 106 dava erro ao salvar)
select set_email_preferences(array['risco_novo','revisar_risco','proposta_acao','proposta_decidida']);
select t_ok((select cardinality(off_kinds) = 4 from email_preferences where user_id = auth.uid()), 'Os tipos novos são aceitos na preferência');
reset role;
