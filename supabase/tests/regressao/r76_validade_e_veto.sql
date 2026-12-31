-- Migração 101: validade da decisão e tarefa do veto (R14; itens 31, 33 e 108). Só dados sintéticos.
\set ON_ERROR_STOP 1
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset
select t_as('0b'); set role authenticated;
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Validade Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select id as v from vendors where name = 'Vend Validade Ltda' \gset
reset role;
select t_mk('Vend Validade Ltda',3,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim'); select t_review(:'a','comprova'); select t_as('0b'); select review_assessment(:'a','concluir');

-- 1. Plano (31): a condicional que exige plano vale até o último prazo dele.
set role authenticated; select t_as('0b');
insert into findings(vendor_id,title,description,severity) values (:'v','Achado A sint','Prazo mais curto','alto') returning id as f1 \gset
insert into findings(vendor_id,title,description,severity) values (:'v','Achado B sint','Prazo mais longo','medio') returning id as f2 \gset
reset role;
insert into remediation_actions(vendor_id,finding_id,title,owner_party,due_date) values (:'v',:'f1','Corrigir A','fornecedor',:'hoje'::date+20), (:'v',:'f2','Corrigir B','fornecedor',:'hoje'::date+70);
set role authenticated; select t_as('0b');
select t_ok((select (c -> 'validity' ->> 'plan')::date = :'hoje'::date+70 and c -> 'validity' ->> 'acceptance' is null
                and (c -> 'validity' ->> 'cycle')::date = :'hoje'::date + interval '36 months' from (select decision_context(:'a') c) x), 'A tela recebe as datas que limitam a decisão');
select decide_vendor(:'a','condicional_a','condicional com plano nos dois achados') as d1 \gset
select t_ok((select d.status = 'vigente' and d.valid_until = :'hoje'::date+70 and d.validity_basis = 'plano' and v.next_review_at = d.valid_until
               from vendor_decisions d join vendors v on v.id = d.vendor_id where d.id = :'d1'), 'Condicional A vale até o último prazo do plano, e a reavaliação cai junto');
select t_ok((select (snapshot -> 'validity' ->> 'plan')::date = :'hoje'::date+70 from vendor_decisions where id = :'d1'), 'A foto guarda a conta');
update vendors set status = 'em_contratacao' where id = :'v'; update vendors set status = 'ativo' where id = :'v';

-- 2. Aceite (31): o primeiro aceite a vencer limita a aprovação. Veredito sem plano não olha o plano.
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id) values (:'v','Risco aceito sint','continuidade',2,3,2,3,'00000000-0000-0000-0000-00000000000f') returning id as r \gset
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id) values (:'v','Depende de um só sint','concentracao',2,3,2,3,'00000000-0000-0000-0000-00000000000f') returning id as rc \gset
reset role; select set_config('request.jwt.claims','',false), set_config('request.jwt.claim.sub','',false);
insert into risk_acceptances(risk_id,justification,compensating_controls,valid_until,status,required_levels,above_appetite) values (:'r','Aceite sintético para o teste','Controle sintético do teste',:'hoje'::date+40,'aprovado',array['owner'],false);
select t_mk('Vend Validade Ltda',3,array['ISO27001','LGPD']) as b \gset
select t_fill(:'b','sim'); select t_review(:'b','comprova'); select t_as('0b'); select review_assessment(:'b','concluir');
set role authenticated; select t_as('0b');
-- 33: dentro do limite de concentração, mas sem plano de saída
select t_ok((select c -> 'exit_gaps' -> 0 ->> 'id' = :'rc' and jsonb_array_length(c -> 'risks_above') = 0 from (select decision_context(:'b') c) x), 'Concentração dentro do limite sem plano de saída gera aviso');
select decide_vendor(:'b','aprovado','aprovado com um risco aceito') as d2 \gset
select t_ok((select status = 'vigente' and valid_until = :'hoje'::date+40 and validity_basis = 'aceite' and not is_exception
                and snapshot -> 'exit_gaps' -> 0 ->> 'id' = :'rc' from vendor_decisions where id = :'d2'), 'Aprovado vale até o primeiro aceite a vencer; o aviso fica na foto e não trava');
update vendors set exit_plan = 'Migrar para outro fornecedor em 60 dias' where id = :'v';
select t_ok((select c -> 'exit_gaps' = '[]' from (select decision_context(:'b') c) x), 'Com plano de saída, o aviso some');

-- 3. Veto (108): abre tarefa para o dono, em 15 dias.
reset role;
select t_mk('Vend Validade Ltda',3,array['ISO27001','LGPD']) as c \gset
select t_fill(:'c','sim'); select t_review(:'c','comprova'); select t_as('0b'); select review_assessment(:'c','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'c','vetado','veto sintético do teste') as d3 \gset
select t_ok((select valid_until = :'hoje'::date + interval '36 months' and validity_basis = 'ciclo' from vendor_decisions where id = :'d3'), 'O veto não encurta pelo aceite nem pelo plano');
select id as t1 from vendor_veto_tasks where vendor_id = :'v' and status = 'aberta' \gset
select t_ok((select due_date = :'hoje'::date + 15 and decision_id = :'d3' from vendor_veto_tasks where id = :'t1'), 'O veto abre tarefa com o prazo do achado crítico');
reset role;
select t_ok((select count(*) = 1 and bool_and(user_id = '00000000-0000-0000-0000-00000000000f' and link = '/painel/fornecedores/' || :'v' || '#veto') from notifications where ref_id = :'t1'), 'Só o dono de negócio recebe o aviso');
select t_ok((select count(*) = 1 from audit_log where entity = 'vendor_veto_tasks' and entity_id = :'t1'), 'A tarefa entra na trilha');
set role authenticated;
select t_as('0b');
select t_ok(t_errmsg(format($$select close_veto_task(%L,'uso_restrito','analista fechando a tarefa do dono')$$, :'t1')) like 'Tarefa do veto: só o dono%', 'O analista não fecha pelo dono');
select t_ok(t_err(format($$update vendor_veto_tasks set status='cancelada' where id=%L$$, :'t1')), 'A tarefa não muda pela API');
select t_ok(t_err(format($$insert into vendor_veto_tasks(vendor_id,decision_id,due_date) values (%L,%L,current_date)$$, :'v', :'d3')), 'A tarefa não nasce pela API');
select t_ok(t_err(format($$select decision_activate(%L)$$, :'d1')), 'Entrada em vigor fora da API');
select t_as('10');
select t_ok((select count(*) = 0 from vendor_veto_tasks where id = :'t1'), 'Outro dono não vê a tarefa');
select t_ok(t_errmsg(format($$select close_veto_task(%L,'uso_restrito','outro dono tentando fechar')$$, :'t1')) like 'Tarefa do veto: não há tarefa%', 'Outro dono não fecha');
select t_as('0f','aal1');
select t_ok(t_err(format($$select close_veto_task(%L,'uso_restrito','sem segundo fator no login')$$, :'t1')), 'Sem MFA, não fecha');
select t_as('0f');
select t_ok(t_errmsg(format($$select close_veto_task(%L,'uso_restrito','feito')$$, :'t1')) like 'Tarefa do veto: descreva%', 'Pede o que foi feito');
select t_ok(t_errmsg(format($$select close_veto_task(%L,'sem_uso','nunca chegou a ser usado aqui')$$, :'t1')) like 'Tarefa do veto: este fornecedor está em uso%', 'Fornecedor ativo não fecha como "não era usado"');
select close_veto_task(:'t1','uso_restrito','Acessos bloqueados e contrato sem renovação');
select t_ok((select status = 'concluida' and outcome = 'uso_restrito' and closed_by = '00000000-0000-0000-0000-00000000000f' from vendor_veto_tasks where id = :'t1'), 'O dono registra o que fez');
select t_ok(t_err(format($$select close_veto_task(%L,'saida','fechando de novo a mesma tarefa')$$, :'t1')), 'Não fecha duas vezes');
reset role;
select t_ok((select bool_and(read_at is not null) from notifications where ref_id = :'t1'), 'O aviso some do sino');

-- 4. Veto novo com tarefa aberta não dá prazo novo; decisão nova cancela; sem dono ativo, o analista responde.
select t_mk('Vend Validade Ltda',3,array['ISO27001','LGPD']) as e \gset
select t_fill(:'e','sim'); select t_review(:'e','comprova'); select t_as('0b'); select review_assessment(:'e','concluir');
update profiles set is_active = false where user_id = '00000000-0000-0000-0000-00000000000f';
set role authenticated; select t_as('0b');
select decide_vendor(:'e','vetado','segundo veto sintético') as d4 \gset
select id as t2 from vendor_veto_tasks where vendor_id = :'v' and status = 'aberta' \gset
reset role;
select t_ok((select count(*) >= 1 and bool_and(p.role = 'analyst') from notifications n join profiles p on p.user_id = n.user_id where n.ref_id = :'t2'), 'Sem dono ativo, o aviso vai ao analista');
update vendor_veto_tasks set due_date = :'hoje'::date + 3 where id = :'t2';
select private.open_veto_task(:'v', :'d4');
select t_ok((select count(*) = 1 and min(due_date) = :'hoje'::date + 3 from vendor_veto_tasks where vendor_id = :'v' and status = 'aberta'), 'Veto novo não dá prazo novo');
select t_mk('Vend Validade Ltda',3,array['ISO27001','LGPD']) as g \gset
select t_fill(:'g','sim'); select t_review(:'g','comprova'); select t_as('0b'); select review_assessment(:'g','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'g','aprovado','reavaliado depois do veto') as d5 \gset
select t_ok((select status = 'cancelada' and outcome is null from vendor_veto_tasks where id = :'t2'), 'Decisão nova cancela a tarefa do veto');

-- 5. O texto do limite de privacidade diz o número que o banco confere (33).
select t_ok((select statement like '%até ' || max_residual || '.%' from risk_appetite where category = 'privacidade' and status = 'vigente'), 'Texto e número do limite de privacidade combinam');
