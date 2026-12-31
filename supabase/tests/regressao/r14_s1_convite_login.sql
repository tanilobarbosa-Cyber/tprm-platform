-- Fatia S1 (migração 055): o link do fornecedor vira convite; responder exige login.
-- Achado da homologação da 053 (20/12/2026): pelo link anônimo qualquer pessoa com o link
-- respondia como o fornecedor, e a trilha não tinha usuário.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001']) as a \gset
select t_as('0b');
select send_assessment(:'a') as tok \gset
-- contato do portal com login (mesmo e-mail do convite); o insert zera user_id, o vínculo vem por update
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000099','c@example.com');
begin; -- 063: marca de operação vale só na transação e só o dono grava
select private.op_set('app.vendor_link', 'on');
insert into vendor_contacts(vendor_id, name, email)
select vendor_id, 'Contato Sint', 'c@example.com' from assessments where id = :'a';
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000099' where email = 'c@example.com';
select private.op_set('app.vendor_link', 'off');
commit;

-- Anônimo: nada de abrir, responder ou enviar pelo link.
set role anon;
select t_ok(t_err(format('select portal_open(%L)', :'tok')), 'S1: anônimo não abre o questionário pelo link');
select t_ok(t_err(format('select portal_save(%L, 1, %L, null, null, %L)', :'tok', 'na', 'justificativa sintetica do teste')), 'S1: anônimo não responde pelo link');
select t_ok(t_err(format('select portal_submit(%L)', :'tok')), 'S1: anônimo não envia pelo link');
select t_ok(t_err(format('select portal_actions_open(%L)', repeat('a',64))), 'S1: anônimo não abre o plano de ação pelo link');
select t_ok(t_err(format('select portal_action_submit(%L, %L, %L)', repeat('a',64), gen_random_uuid(), 'evidencia sintetica')), 'S1: anônimo não envia ação pelo link');
-- O convite só diz para onde o login leva.
select t_ok(portal_invite(:'tok')->>'assessment_id' = :'a', 'S1: convite leva à avaliação certa');
select t_ok(portal_invite(:'tok')->>'email_hint' = 'c•••••@example.com', 'S1: convite mostra o e-mail com máscara');
select t_ok((portal_invite(:'tok')->>'contact_has_portal')::boolean, 'S1: convite diz que o contato já tem acesso ao portal');
select t_ok(not (portal_invite(:'tok') ? 'items') and not (portal_invite(:'tok') ? 'answers'), 'S1: convite não devolve perguntas nem respostas');
select t_ok(portal_invite(repeat('0',64)) is null, 'S1: link errado não devolve nada');
select t_ok(portal_invite('nao-e-token') is null, 'S1: texto qualquer não devolve nada');
select t_ok(portal_action_invite(repeat('0',64)) is null, 'S1: link de plano errado não devolve nada');

-- Positivo: o contato com login responde, e a trilha tem a pessoa.
reset role;
set role authenticated;
select t_as('99');
select t_ok(vendor_assessment_open(:'a') is not null, 'S1: contato com login abre o questionário');
select t_ok(not t_err(format('select vendor_assessment_save(%L, 1, %L, null, null, null)', :'a', 'nao')), 'S1: contato com login responde');
reset role;
select t_ok((select actor_id from audit_log where entity = 'assessment_answers' and entity_id = :'a' order by at desc, id desc limit 1)
            = '00000000-0000-0000-0000-000000000099', 'S1: trilha registra quem respondeu');
-- Outro fornecedor logado não abre a avaliação (escopo pelo contato).
insert into vendors(name, service_category, business_owner_id) values ('Outro Forn Sint', 'Servico sintetico', '00000000-0000-0000-0000-00000000000f'); -- 102: dono obrigatório
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000098','o@example.com');
begin; -- 063: marca de operação vale só na transação e só o dono grava
select private.op_set('app.vendor_link', 'on');
insert into vendor_contacts(vendor_id, name, email)
select id, 'Outro Sint', 'o@example.com' from vendors where name = 'Outro Forn Sint';
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000098' where email = 'o@example.com';
select private.op_set('app.vendor_link', 'off');
commit;
set role authenticated;
select t_as('98');
select t_ok(vendor_assessment_open(:'a') is null, 'S1: contato de outro fornecedor não abre a avaliação');
