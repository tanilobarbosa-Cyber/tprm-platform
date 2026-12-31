-- Migração 108: correção sem arquivo só com motivo de quem valida; cada entrega fica guardada; o texto devolvido
-- não volta igual (itens 76, 80, 81, 84 e 86; R8). Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select id as v from vendors where name = 'Vend T1 Ltda' \gset
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000097','c97@example.com');
begin;
insert into vendor_contacts(vendor_id, name, email) values (:'v', 'Contato Sint', 'c97@example.com');
select private.op_set('app.vendor_link', 'on');
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000097' where email = 'c97@example.com';
select private.op_set('app.vendor_link', 'off');
commit;
insert into findings(vendor_id, title, description, severity, origin) values (:'v','Achado sintético r83','Descrição sintética','medio','manual') returning id as f \gset
insert into findings(vendor_id, title, description, severity, origin) values (:'v','Achado sintético r83 b','Descrição sintética','medio','manual') returning id as f2 \gset
set role authenticated; select t_as('0b');
insert into remediation_actions(finding_id, title, owner_party) values (:'f','Publicar a política','fornecedor') returning id as a \gset

-- 1. Primeira entrega e devolução (84)
select t_as('97');
select vendor_action_submit(:'a','A política ainda não foi publicada',null,null);
select t_as('0b');
update remediation_actions set status = 'em_andamento', validation_note = 'Falta publicar a política' where id = :'a';

-- 2. O texto devolvido não volta igual (86)
select t_as('97');
select t_ok(vendor_action_open(:'a')->'submissions'->0->>'return_note' = 'Falta publicar a política', 'O fornecedor vê a entrega e o motivo da devolução');
select t_ok(t_errmsg(format($$select vendor_action_submit(%L,'  a política AINDA não  foi publicada ',null,null)$$, :'a')) like 'Este texto é igual%', 'O mesmo texto é recusado, mesmo com espaço e maiúscula');
select vendor_action_submit(:'a','A política foi publicada hoje',null,null);
select t_ok(jsonb_array_length(vendor_action_open(:'a')->'submissions') = 2 and vendor_action_open(:'a')->'submissions'->1->>'evidence_note' = 'A política ainda não foi publicada', 'O texto anterior continua à vista');
select t_ok(vendor_action_open(:'a')->>'due_date' is not null, 'O prazo segue disponível depois do envio (81)');
select t_ok((select count(*) = 0 from action_submissions), 'O contato não lê a tabela');

-- 3. Sem arquivo, só com motivo (76)
select t_as('0b');
select t_ok((select count(*) = 2 from action_submissions where action_id = :'a'), 'Quem valida vê as duas entregas');
select t_ok(t_errmsg(format($$update remediation_actions set status='concluida', validation_note='Conferido por inteiro, sintético', validation_checklist='{"matches":true,"readable":true,"scope":true}' where id = %L$$, :'a')) like 'Correção sem arquivo%', 'Sem arquivo e sem motivo não valida');
select t_ok(t_errmsg(format($$select validate_action_partial(%L,'{"matches":true,"readable":true,"scope":true}','Parte conferida, sintético','Treinar a equipe nova',null)$$, :'a')) like 'Correção sem arquivo%', 'A entrega parcial segue a mesma regra');
select t_ok(t_err(format($$insert into action_submissions(action_id,n,evidence_note) values (%L,9,'direto')$$, :'a')) and t_err('update action_submissions set outcome = null') and t_err('delete from action_submissions'), 'Ninguém escreve na lista de entregas');
update remediation_actions set status='concluida', validation_note='Conferido por inteiro, sintético', no_file_reason = 'Abri a política no site do fornecedor', validation_checklist='{"matches":true,"readable":true,"scope":true}' where id = :'a';
select t_ok((select status = 'concluida' and no_file_reason is not null from remediation_actions where id = :'a'), 'Com o motivo, valida');
select t_ok((select status = 'encerrado' and closure_note like '%Sem arquivo anexado. Motivo: Abri a política%' from findings where id = :'f'), 'O encerramento do achado diz que não houve arquivo');
select t_ok((select outcome = 'aceita' and decided_by = auth.uid() from action_submissions where action_id = :'a' and n = 2)
        and (select outcome = 'devolvida' from action_submissions where action_id = :'a' and n = 1), 'Cada entrega guarda a resposta e quem respondeu');

-- 4. Com arquivo, o motivo não é pedido nem guardado
insert into remediation_actions(finding_id, title, owner_party) values (:'f2','Enviar o relatório','fornecedor') returning id as b \gset
reset role; select set_config('request.jwt.claims','',false), set_config('request.jwt.claim.sub','',false);
insert into evidence_files(action_id, vendor_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by, uploaded_via)
  values (:'b', :'v', :'b' || '/' || gen_random_uuid() || '.pdf', 'prova.pdf', 'application/pdf', 100, repeat('a', 64), '00000000-0000-0000-0000-000000000097', 'portal') returning id as arq \gset
set role authenticated; select t_as('97');
select vendor_action_submit(:'b','Relatório de janeiro em anexo',null,null);
select t_ok(vendor_action_open(:'b')->'submissions'->0->'file_ids' = jsonb_build_array(:'arq'), 'A entrega guarda quais arquivos vieram com ela');
select t_as('0b');
update remediation_actions set status='concluida', validation_note='Conferido por inteiro, sintético', no_file_reason = 'Motivo que não se aplica', validation_checklist='{"matches":true,"readable":true,"scope":true}' where id = :'b';
select t_ok((select status = 'concluida' and no_file_reason is null from remediation_actions where id = :'b'), 'Com arquivo valida sem motivo');
reset role;
