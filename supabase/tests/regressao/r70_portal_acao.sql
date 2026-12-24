-- UX-17i1 (migração 095): a correção aberta no portal só mostra o que é do fornecedor de quem entrou, e nada
-- do que é interno (severidade, parecer, descrição do achado, nome da equipe). Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001']) as a \gset
select t_fill(:'a','sim');
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000098','c98@example.com'), ('00000000-0000-0000-0000-000000000097','c97@example.com');
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by)
values ('Outro Sint Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
begin;
insert into vendor_contacts(vendor_id, name, email) select vendor_id, 'Contato Sint', 'c98@example.com' from assessments where id = :'a';
insert into vendor_contacts(vendor_id, name, email) select id, 'Contato Outro', 'c97@example.com' from vendors where name = 'Outro Sint Ltda';
select private.op_set('app.vendor_link', 'on');
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000098' where email = 'c98@example.com';
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000097' where email = 'c97@example.com';
select private.op_set('app.vendor_link', 'off');
commit;
insert into findings(vendor_id, assessment_id, item_position, answer, title, description, severity, origin)
select vendor_id, id, 2, 'parcial', 'Achado sintético', 'NOTA INTERNA do analista (sintética)', 'alto', 'manual' from assessments where id = :'a' returning id as f \gset
insert into remediation_actions(finding_id, vendor_id, title, owner_party, due_date, status)
select id, vendor_id, 'Corrigir: item sintético', 'fornecedor', current_date + 20, 'aberta' from findings where id = :'f' returning id as r \gset

select i.question as pergunta from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'a' and i.position = 2 \gset

set role authenticated; select t_as('98');
select t_ok(vendor_action_open(:'r')->'origin'->>'answer' = 'parcial'
            and vendor_action_open(:'r')->'origin'->>'question' = :'pergunta', 'O portal mostra a pergunta e a resposta do fornecedor');
select t_ok(vendor_action_open(:'r')::text not like '%NOTA INTERNA%' and vendor_action_open(:'r')::text not like '%severity%'
            and vendor_action_open(:'r')::text not like '%Analista Sint%' and vendor_action_open(:'r')::text not like '%"alto"%',
            'Nada interno sai: descrição, severidade e nome da equipe');
select t_ok(vendor_action_open(:'r')->'history'->0->>'kind' = 'pedida', 'O histórico começa na correção pedida');
select vendor_action_submit(:'r', 'Evidência sintética da correção', null);
select t_ok(vendor_action_open(:'r')->>'status' = 'aguardando_validacao'
            and vendor_action_open(:'r')->'history'->0->>'kind' = 'enviada'
            and vendor_action_open(:'r')->'history'->0->>'by' = 'Contato Sint', 'O envio entra no histórico com o nome do contato');

select t_as('97');
select t_ok(vendor_action_open(:'r') is null, 'Contato de outro fornecedor não abre a correção');
select t_as('0b');
select t_ok(vendor_action_open(:'r') is null, 'A equipe não usa a função do portal');
reset role;
update remediation_actions set visible_to_vendor = false where id = :'r';
set role authenticated; select t_as('98');
select t_ok(vendor_action_open(:'r') is null, 'Correção escondida do fornecedor não abre pelo endereço');
reset role; set role anon;
select t_ok(t_err(format('select vendor_action_open(%L)', :'r')), 'Anônimo não chama a função');
reset role;
