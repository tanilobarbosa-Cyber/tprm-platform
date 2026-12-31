-- Migração 103: aceite de risco com parecer do CISO, ata do comitê, condição que vira ação e aviso de recusa
-- (R10, R11, R15; itens 20, 38, 42, 50, 71, 73 e 107). Só dados sintéticos.
\set ON_ERROR_STOP 1
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset
set role authenticated; select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Aceite r78','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select id as v from vendors where name = 'Vend Aceite r78' \gset
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,created_by) values
 (:'v','Sem MFA r78','seguranca',4,4,4,4,auth.uid()), (:'v','Backup r78','continuidade',3,4,3,4,auth.uid()),
 (:'v','Log r78','seguranca',4,3,4,3,auth.uid()), (:'v','Baixo r78','seguranca',2,2,2,2,auth.uid());
select id as r1 from vendor_risks where title = 'Sem MFA r78' \gset
select id as r2 from vendor_risks where title = 'Backup r78' \gset
select id as r3 from vendor_risks where title = 'Log r78' \gset
select id as r4 from vendor_risks where title = 'Baixo r78' \gset
insert into risk_acceptances(risk_id, justification, compensating_controls, valid_until, needs_ciso_opinion)
  values (:'r1','Justificativa sintética longa do aceite','Controle compensatório sintético', :'hoje'::date + 60, false) returning id as a1 \gset
insert into risk_acceptances(risk_id, justification, compensating_controls, valid_until)
  values (:'r2','Justificativa sintética longa do aceite','Controle compensatório sintético', :'hoje'::date + 60) returning id as a2 \gset
insert into risk_acceptances(risk_id, justification, compensating_controls, valid_until)
  values (:'r3','Justificativa sintética longa do aceite','Controle compensatório sintético', :'hoje'::date + 60) returning id as a3 \gset

-- 1. Parecer do CISO (20)
select t_ok((select needs_ciso_opinion from risk_acceptances where id = :'a1'), 'Segurança acima do limite pede parecer, mesmo que o pedido diga que não');
select t_ok((select not needs_ciso_opinion from risk_acceptances where id = :'a2'), 'Fora desse caso o parecer não é pedido');
select t_ok(t_err(format($$insert into acceptance_opinions(acceptance_id,author_id,stance,opinion) values (%L,auth.uid(),'favoravel','Parecer sintético gravado por fora')$$, :'a1')), 'Parecer não entra por INSERT');
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'favoravel','Parecer sintético do analista')$$, :'a1')) like 'Só o CISO escreve%', 'O analista não dá o parecer');
reset role;
select t_ok((select count(*) from notifications n join profiles p on p.user_id = n.user_id where n.ref_id = :'a1' and p.role = 'ciso' and n.title like 'Parecer do CISO%' and n.read_at is null) >= 1, 'O CISO recebe o pedido de parecer');
set role authenticated; select t_as('0e');
select t_ok(t_errmsg(format($$insert into acceptance_approvals(acceptance_id,level,decision,participants,minutes_ref) values (%L,'committee','aprovado','Diretora de Riscos e Diretor de TI','Ata 12/2026')$$, :'a1')) like 'Falta o parecer do CISO%', 'O comitê não aprova antes do parecer');
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'favoravel','Parecer sintético do comitê')$$, :'a1')) like 'Só o CISO escreve%', 'O comitê não dá o parecer no lugar do CISO');
select t_as('0d','aal1');
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'favoravel','Parecer sintético sem segundo fator')$$, :'a1')) like 'Só o CISO escreve%', 'Sem segundo fator não há parecer');
select t_as('0d');
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'talvez','Parecer sintético do CISO')$$, :'a1')) like 'Escolha a posição%', 'A posição vem da lista');
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'contrario','curto')$$, :'a1')) like 'Escreva o parecer%', 'O parecer é escrito');
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'favoravel','Parecer sintético fora de hora')$$, :'a2')) like 'Este aceite não espera%', 'Aceite que não pede parecer não recebe');
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'contrario','Parecer sintético: sem MFA não aceito','Ligar o MFA no login', %L::date + 61)$$, :'a1', :'hoje')) like 'Condição do aceite: o prazo%', 'A condição não passa da validade do aceite');
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'contrario','Parecer sintético: sem MFA não aceito','Ligar o MFA no login')$$, :'a1')) like 'Condição do aceite: o prazo%', 'Condição sem prazo é recusada');
select give_acceptance_opinion(:'a1','contrario','Parecer sintético: sem MFA o risco é alto demais','Ligar o MFA no login', :'hoje'::date + 20);
select t_ok(t_errmsg(format($$select give_acceptance_opinion(%L,'favoravel','Parecer sintético mudando de ideia')$$, :'a1')) like 'Este aceite já tem%', 'Um parecer por aceite');
select t_ok(t_err($$update acceptance_opinions set stance = 'favoravel'$$), 'Parecer não muda');
reset role;
select t_ok(t_errmsg($$delete from acceptance_opinions$$) like 'O parecer do aceite não muda%', 'Parecer não se apaga');
select t_ok((select count(*) from notifications n join profiles p on p.user_id = n.user_id where n.ref_id = :'a1' and p.role = 'ciso' and n.read_at is null) = 0, 'Dado o parecer, o aviso do CISO fecha');

-- 2. Comitê com participantes e ata; parecer contrário não é veto (71, 107)
set role authenticated; select t_as('0e');
select t_ok(t_errmsg(format($$insert into acceptance_approvals(acceptance_id,level,decision) values (%L,'committee','aprovado')$$, :'a1')) like 'Informe quem participou%', 'Comitê registra os participantes');
select t_ok(t_errmsg(format($$insert into acceptance_approvals(acceptance_id,level,decision,participants) values (%L,'committee','aprovado','Diretora de Riscos e Diretor de TI')$$, :'a1')) like 'Informe a referência da ata%', 'E a referência da ata');
insert into acceptance_approvals(acceptance_id,level,decision,participants,minutes_ref,condition,condition_due)
  values (:'a1','committee','aprovado','Diretora de Riscos e Diretor de TI','Ata 12/2026','Revisar os acessos do fornecedor', :'hoje'::date + 30);
select t_ok((select count(*) from remediation_actions where risk_id = :'r1') = 0, 'A condição espera todas as assinaturas');
select t_as('0f');
insert into acceptance_approvals(acceptance_id,level,decision,participants,minutes_ref,note) values (:'a1','owner','aprovado','Alguém','Ata 1','Ciente do risco');
select t_ok((select participants is null and minutes_ref is null from acceptance_approvals where acceptance_id = :'a1' and level = 'owner'), 'Participantes e ata são só do comitê');
select t_ok((select status from risk_acceptances where id = :'a1') = 'aprovado', 'Parecer contrário não impede o comitê');

-- 3. Condição vira ação do dono, com prazo, e a carta guarda tudo (50)
select t_ok((select count(*) = 2 and bool_and(owner_id = '00000000-0000-0000-0000-00000000000f' and owner_party = 'interno' and title like 'Condição do aceite: %')
               and min(due_date) = :'hoje'::date + 20 from remediation_actions where acceptance_id = :'a1'), 'As duas condições viram ações do dono do risco, com o prazo de cada uma');
select t_ok((select (snapshot #>> '{ciso_opinion,stance}') = 'contrario' and snapshot -> 'signatures' @> '[{"minutes_ref":"Ata 12/2026","participants":"Diretora de Riscos e Diretor de TI"}]'
               from risk_acceptance_letters where acceptance_id = :'a1'), 'A carta traz o parecer, os participantes e a ata');
select id as act from remediation_actions where acceptance_id = :'a1' and title like '%MFA%' \gset
update remediation_actions set status = 'aguardando_validacao', evidence_note = 'MFA ligado, evidência sintética' where id = :'act';
reset role;
select t_ok((select count(*) from notifications where ref_id = :'act' and kind = 'evidencia_recebida' and user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'Quem valida a condição é quem pediu o aceite');
set role authenticated; select t_as('0b');
select t_ok(t_err(format($$insert into remediation_actions(risk_id,acceptance_id,title,owner_party,owner_id,due_date) values (%L,%L,'Ação comum r78','interno','00000000-0000-0000-0000-00000000000f', %L::date + 5)$$, :'r2', :'a1', :'hoje')), 'Ninguém liga uma ação a um aceite por fora do fluxo');

-- 4. Quem assina vê os outros riscos (42)
select t_as('0f');
select t_ok((select jsonb_array_length(acceptance_context(:'a2') -> 'other_risks') = 3), 'O dono vê os outros riscos abertos do fornecedor');
select t_as('10');
select t_ok(acceptance_context(:'a2') is null, 'Dono de outra área não recebe o quadro');
select t_as('0f','aal1');
select t_ok(acceptance_context(:'a2') is null, 'Sem segundo fator não há quadro');

-- 5. Recusa avisa quem pediu, e o comitê recusa sem parecer (73)
select t_as('0e');
insert into acceptance_approvals(acceptance_id,level,decision,note,participants,minutes_ref,condition,condition_due)
  values (:'a3','committee','rejeitado','Falta o registro de acesso','Diretora de Riscos','Ata 13/2026','Não deveria ficar aqui', :'hoje'::date + 3);
select t_ok((select condition is null and condition_due is null from acceptance_approvals where acceptance_id = :'a3'), 'Recusa não leva condição');
reset role;
select t_ok((select count(distinct user_id) = 2 from notifications where ref_id = :'a3' and kind = 'aceite_recusado' and body like '%Falta o registro de acesso%'), 'Quem pediu e o dono recebem o motivo da recusa');
select t_ok((select count(*) from audit_log where entity = 'acceptance_opinions') >= 1, 'O parecer entra na trilha');

-- 6. A mesma prova em dois riscos avisa (38)
insert into risk_closure_files(risk_id,object_path,file_name,mime,size_bytes,sha256,uploaded_by) values
 (:'r3','risco/r78/a.pdf','prova-a.pdf','application/pdf',10,repeat('a',64),'00000000-0000-0000-0000-00000000000b'),
 (:'r4','risco/r78/b.pdf','prova-b.pdf','application/pdf',10,repeat('a',64),'00000000-0000-0000-0000-00000000000b');
set role authenticated; select t_as('0b');
select t_ok((select count(*) = 1 and bool_and(other_risk_id = :'r4' and other_title = 'Baixo r78') from shared_proofs(array[:'r3'::uuid])), 'A mesma prova em outro risco aparece');
select t_ok((select count(*) = 0 from shared_proofs(array[:'r2'::uuid])), 'Sem prova repetida, sem aviso');
select t_as('10');
select t_ok((select count(*) = 0 from shared_proofs(array[:'r3'::uuid])), 'Quem não vê o risco não recebe o aviso');
reset role;
select t_ok(not has_function_privilege('anon','public.give_acceptance_opinion(uuid,text,text,text,date)','execute')
  and not has_function_privilege('anon','public.acceptance_context(uuid)','execute')
  and not has_function_privilege('anon','public.shared_proofs(uuid[])','execute'), 'Sem login, nenhuma das funções novas');
