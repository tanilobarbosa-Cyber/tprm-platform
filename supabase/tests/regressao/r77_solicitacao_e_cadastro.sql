-- Migração 102: solicitação e cadastro (R3 e R9; itens 36, 37, 52, 56, 83, 89 e 118). Só dados sintéticos.
\set ON_ERROR_STOP 1
insert into business_areas (id, name, manager_id) values
  ('77000000-0000-4000-8000-0000000000a1', 'Área r77 Sint', '00000000-0000-0000-0000-00000000000f'),
  ('77000000-0000-4000-8000-0000000000a2', 'Área r77 sem gestor', null);
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset

-- 1. O envio: data, campos da triagem e perguntas novas (56, 83, 118).
set role authenticated; select t_as('0f');
select t_ok(t_errmsg(format($$insert into vendor_requests(area_id,vendor_name,service_description,business_need,expected_start) values ('77000000-0000-4000-8000-0000000000a1','Passado r77','Serviço sintético de teste','Necessidade sintética',%L::date - 1)$$, :'hoje')) like 'Solicitação: a data de início%', 'Data de início no passado é recusada');
insert into vendor_requests(area_id,vendor_name,service_description,business_need,handles_personal_data,expected_start,access_need,business_crit,risk_help,decision_note,decided_by,created_at)
values ('77000000-0000-4000-8000-0000000000a1','Cofre r77 Ltda','Cofre de senhas sintético','Guardar as senhas de serviço',true,:'hoje','logico','alta','Senhas de serviço em planilha','aprovado pelo CISO','00000000-0000-0000-0000-00000000000d','2020-01-01');
select id as r1 from vendor_requests where vendor_name = 'Cofre r77 Ltda' \gset
select t_ok((select decision_note is null and decided_by is null and decided_at is null from vendor_requests where id = :'r1'), 'Quem pede não grava nota nem autor da decisão');
select t_ok((select created_at > now() - interval '1 day' from vendor_requests where id = :'r1'), 'A data do pedido é a do banco');
select t_ok(t_err($$insert into vendor_requests(area_id,vendor_name,service_description,business_need,access_need) values ('77000000-0000-4000-8000-0000000000a1','Acesso r77','Serviço sintético de teste','Necessidade sintética','total')$$), 'Acesso fora da lista é recusado');

-- 2. A triagem: o que foi declarado não muda (118), e só o analista decide (R9).
select t_as('0b');
select t_ok(t_errmsg(format($$update vendor_requests set handles_personal_data=false where id=%L$$, :'r1')) like 'A solicitação não pode ser alterada%', 'O analista não muda o que foi declarado sobre dados pessoais');
select t_ok(t_errmsg(format($$update vendor_requests set access_need='nenhum' where id=%L$$, :'r1')) like 'A solicitação não pode ser alterada%', 'Nem o acesso declarado');
select t_ok(t_errmsg(format($$update vendor_requests set expected_start=null where id=%L$$, :'r1')) like 'A solicitação não pode ser alterada%', 'Nem a data de início');
select t_ok(t_errmsg(format($$update vendor_requests set decision_note='nota solta na solicitação' where id=%L$$, :'r1')) like 'A solicitação não pode ser alterada%', 'Nota sem decisão não entra');
select t_ok(t_errmsg(format($$update vendor_requests set status='em_avaliacao', vendor_id=(select id from vendors limit 1) where id=%L$$, :'r1')) like 'Use "Iniciar avaliação"%', 'Aceitar só pela função, com fornecedor novo');
select t_as('0a');
select t_ok(t_errmsg(format($$select start_vendor_assessment(%L)$$, :'r1')) like 'Somente analista%', 'O administrador não aceita solicitação');
select t_ok(t_errmsg(format($$update vendor_requests set status='recusada', decision_note='motivo sintético da recusa' where id=%L$$, :'r1')) like 'Somente analista%', 'Nem recusa');

-- 3. Quem pede não faz a triagem (36).
select t_as('0b');
insert into vendor_requests(area_id,vendor_name,service_description,business_need) values
  ('77000000-0000-4000-8000-0000000000a1','Pedido do Analista r77','Serviço sintético de teste','Necessidade sintética'),
  ('77000000-0000-4000-8000-0000000000a2','Sem Gestor r77','Serviço sintético de teste','Necessidade sintética');
select id as r2 from vendor_requests where vendor_name = 'Pedido do Analista r77' \gset
select id as r3 from vendor_requests where vendor_name = 'Sem Gestor r77' \gset
select t_ok(t_errmsg(format($$select start_vendor_assessment(%L)$$, :'r2')) like 'Segregação de funções%', 'Quem pediu não aceita o próprio pedido');
select t_ok(t_errmsg(format($$update vendor_requests set status='recusada', decision_note='motivo sintético da recusa' where id=%L$$, :'r2')) like 'Segregação de funções%', 'Quem pediu não recusa o próprio pedido');
select t_as('0c');
select t_ok(start_vendor_assessment(:'r2') is not null, 'Outro analista aceita');
select t_ok(t_errmsg(format($$select start_vendor_assessment(%L)$$, :'r3')) like 'Escolha o dono de negócio%', 'Área sem gestor e pedido de quem não é dono: não nasce fornecedor sem dono');
select t_ok((select status = 'enviada' from vendor_requests where id = :'r3'), 'O pedido segue aberto até a área ter gestor');

-- 4. O fornecedor nasce com o que foi declarado, e segue sem classificação (56, 89).
select t_as('0b');
select start_vendor_assessment(:'r1') as v \gset
select t_ok((select t_data_type = 'pessoal' and t_access_level = 'logico' and t_business_crit = 'alta' and t_volume is null and tier is null
                and business_owner_id = '00000000-0000-0000-0000-00000000000f' from vendors where id = :'v'), 'Fornecedor herda dado, acesso e criticidade, e espera a classificação do analista');
select t_ok((select status = 'em_avaliacao' and vendor_id = :'v' and decided_by = '00000000-0000-0000-0000-00000000000b' and decided_at is not null from vendor_requests where id = :'r1'), 'A solicitação guarda quem triou e quando');

-- 5. Dono de negócio obrigatório no cadastro (37).
select t_ok(t_errmsg($$insert into vendors(name,service_category,created_by) values ('Sem Dono r77','SaaS','00000000-0000-0000-0000-00000000000b')$$) like 'Escolha o dono de negócio%', 'Cadastro sem dono é recusado');
insert into vendors(name,service_category,area_id,created_by) values ('Com Gestor r77','SaaS','77000000-0000-4000-8000-0000000000a1','00000000-0000-0000-0000-00000000000b');
select t_ok((select business_owner_id = '00000000-0000-0000-0000-00000000000f' from vendors where name = 'Com Gestor r77'), 'Com área, o gestor vira o dono');
insert into vendors(name,service_category,business_owner_id,area_id,created_by) values ('Com Dono r77','SaaS','00000000-0000-0000-0000-000000000010','77000000-0000-4000-8000-0000000000a2','00000000-0000-0000-0000-00000000000b');
select t_ok(t_errmsg($$update vendors set business_owner_id=null, owner_change_reason='tirando o dono sem substituto' where name='Com Dono r77'$$) like 'Escolha o dono de negócio%', 'O dono não é tirado sem outro no lugar');

-- 6. Nome repetido: quem pede recebe só sim ou não (52).
select t_as('10');
select t_ok(vendor_name_exists('  cofre R77 S.A. '), 'Avisa que já existe nome parecido, sem contar caixa nem sufixo');
select t_ok(not vendor_name_exists('Nome que ninguém usou r77'), 'Nome novo não avisa');
select t_ok(not vendor_name_exists('a'), 'Texto curto não avisa');
select t_as('0f','aal1');
select t_ok(not vendor_name_exists('Cofre r77 Ltda'), 'Sem MFA, a consulta não responde');
reset role;
select t_ok(not has_function_privilege('anon','public.vendor_name_exists(text)','execute'), 'Visitante sem login não consulta nomes');
