-- Migração 100: tier e fornecedor crítico (R3 e R13; itens 4, 5, 32, 57 e 68). Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
reset role;
select id as v from vendors where name = 'Vend T1 Ltda' \gset
update vendors set privacy_role = null, privacy_role_note = 'Preparo do teste sintético' where id = :'v';  -- 106: a fixture já nasce com papel, e aqui o dado muda para "nenhum"
-- 1. Queda de tier: gravação direta recusada, pedido ao CISO (5).
set role authenticated; select t_as('0b');
select tier as t0 from vendors where id = :'v' \gset
select t_ok(:t0 = 1, 'O fornecedor do teste começa no Tier 1');
select t_ok(t_errmsg(format($$update vendors set t_data_type='nenhum', t_access_level='nenhum', t_business_crit='baixa', t_volume='baixo', integration_answer_analyst='nao', c_sensitive_at_scale=false, change_reason='reduzindo sozinho o tier' where id=%L$$, :'v')) like 'Queda de tier espera o CISO%', 'O analista não reduz o tier sozinho');
select t_ok(t_errmsg(format($$update vendors set t_volume=null, change_reason='apagando uma resposta' where id=%L$$, :'v')) like 'Queda de tier: responda todas%', 'Apagar uma resposta não tira o tier');
select t_ok(t_errmsg(format($$select request_tier_drop(%L,'{"t_data_type":"nenhum","c_sensitive_at_scale":true}','motivo do pedido sintético')$$, :'v')) like 'Respostas que se contradizem%', 'Sem dado pessoal e dado sensível em escala não andam juntos');
select t_ok(t_errmsg($$insert into vendors(name,service_category,solution_type,t_data_type,t_access_level,t_business_crit,t_volume,integration_answer_analyst,c_sensitive_at_scale,business_owner_id,created_by) values ('Contraditório Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao',true,'00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b')$$) like 'Respostas que se contradizem%', 'O cadastro novo também recusa a contradição');
select t_ok(t_errmsg(format($$select request_tier_drop(%L,'{"t_data_type":"nenhum"}','curto')$$, :'v')) like 'Queda de tier: escreva o motivo%', 'O pedido precisa de motivo');
select request_tier_drop(:'v','{"t_data_type":"nenhum","t_access_level":"nenhum","t_business_crit":"baixa","t_volume":"baixo","integration_answer_analyst":"nao","integration_scenarios":[],"integration_essential":false,"c_sensitive_at_scale":false}','O serviço deixou de receber dados') as q1 \gset
select t_ok((select tier = 1 and t_data_type <> 'nenhum' from vendors where id = :'v'), 'Até a decisão, o tier e as respostas não mudam');
select t_ok((select from_tier = 1 and to_tier = 3 and status = 'pendente' from vendor_tier_requests where id = :'q1'), 'O pedido guarda o tier de antes e o de depois');
select t_ok(t_err(format($$select request_tier_drop(%L,'{"t_data_type":"nenhum"}','outro pedido ao mesmo tempo')$$, :'v')), 'Só um pedido por vez');
select t_ok(t_err(format($$select decide_tier_drop(%L,true)$$, :'q1')), 'O analista não aprova');
select t_ok(t_err(format($$update vendor_tier_requests set status='aprovado' where id=%L$$, :'q1')), 'O pedido não muda pela API');
reset role;
select t_ok((select count(*) >= 1 from notifications where ref_id = :'q1' and title like 'Queda de tier para aprovar:%'), 'O CISO recebe o aviso');
set role authenticated;
select t_as('0e'); select t_ok(t_err(format($$select decide_tier_drop(%L,true)$$, :'q1')), 'O comitê não decide a queda');
select t_as('0d','aal1'); select t_ok(t_err(format($$select decide_tier_drop(%L,true)$$, :'q1')), 'Sem MFA, não decide');
select t_as('0d'); select t_ok(t_errmsg(format($$select decide_tier_drop(%L,false,'não')$$, :'q1')) like 'Queda de tier: para recusar%', 'Recusar pede motivo');
select decide_tier_drop(:'q1', false, 'Falta a prova do encerramento da integração');
select t_ok((select tier = 1 from vendors where id = :'v'), 'Recusado, o tier não muda');
select t_as('0b');
select request_tier_drop(:'v','{"t_data_type":"nenhum","t_access_level":"nenhum","t_business_crit":"baixa","t_volume":"baixo","integration_answer_analyst":"nao","integration_scenarios":[],"integration_essential":false,"c_sensitive_at_scale":false}','Prova anexada, serviço sem dados') as q2 \gset
update vendors set t_business_crit = case t_business_crit when 'alta' then 'media' else 'alta' end where id = :'v';
select t_as('0d');
select t_ok(t_errmsg(format($$select decide_tier_drop(%L,true)$$, :'q2')) like '%o cadastro mudou depois do pedido%', 'Cadastro mudou depois do pedido: não aprova às cegas');
select t_as('0b'); select cancel_tier_drop(:'q2');
select request_tier_drop(:'v','{"t_data_type":"nenhum","t_access_level":"nenhum","t_business_crit":"baixa","t_volume":"baixo","integration_answer_analyst":"nao","integration_scenarios":[],"integration_essential":false,"c_sensitive_at_scale":false}','Prova conferida, serviço sem dados') as q3 \gset
select next_review_at as rev0 from vendors where id = :'v' \gset
select t_as('0d'); select decide_tier_drop(:'q3', true);
select t_ok((select tier = 3 and t_data_type = 'nenhum' and next_review_at <= :'rev0' and change_reason like '%aprovada pelo CISO)' from vendors where id = :'v'), 'Aprovado: o tier cai, e a reavaliação não é adiada');
-- Tier que sobe segue direto, com motivo.
select t_as('0b');
update vendors set t_access_level='logico', change_reason='passou a acessar nossos sistemas' where id = :'v';
select t_ok((select tier = 1 from vendors where id = :'v'), 'O tier sobe sem pedido');

-- 2. Reavaliação do crítico (68) e bloqueio de Tier 1 (32). Fornecedor Tier 3.
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Crit T3 Ltda','SaaS','saas','nenhum','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select id as w from vendors where name = 'Vend Crit T3 Ltda' \gset
select t_ok((select tier = 3 and next_review_at = (now() at time zone 'America/Sao_Paulo')::date + interval '36 months' from vendors where id = :'w'), 'Tier 3 comum: 36 meses');
select t_ok(not exists (select 1 from preview_questionnaire_extras('{}', 3, 'saas', :'w') where code = 'TP-INC-02'), 'Tier 3 comum não leva o bloqueio de Tier 1');
reset role;
select t_mk('Vend Crit T3 Ltda',3,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim','{"TP-INC-02":"nao"}'); select t_review(:'a','comprova'); select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'a','aprovado','tier 3 sem risco acima do limite') as d0 \gset
select t_ok((select s ->> 'computed_verdict' <> 'vetado' from vendor_scorecard(:'a') s), 'Antes de crítico, a mesma falha não veta o Tier 3');
update vendors set is_critical = true, critical_justification = 'essencial para a operação sintética' where id = :'w';
select t_ok((select next_review_at = (now() at time zone 'America/Sao_Paulo')::date + interval '12 months' from vendors where id = :'w'), 'Virou crítico: reavaliação em 12 meses');
select t_ok(exists (select 1 from preview_questionnaire_extras('{}', 3, 'saas', :'w') where code = 'TP-INC-02'), 'O questionário do crítico leva o bloqueio de Tier 1');
select t_ok((select status = 'pendente' from vendor_decisions where id = :'d0'), 'A decisão volta ao comitê');
select t_ok((select s ->> 'computed_verdict' = 'vetado' and s -> 'blockers' @> '[{"code":"TP-INC-02"}]' from vendor_scorecard(:'a') s), 'A falha no bloqueio de Tier 1 veta também o crítico');

-- 3. Só o comitê desmarca, e o pedido aberto continua com ele (57).
select t_as('0d');
select t_ok(t_errmsg(format($$select uncheck_vendor_critical(%L,'ciso tentando desmarcar')$$, :'w')) like '%só o comitê desmarca%', 'O CISO não tira a marca');
select t_as('0e'); select uncheck_vendor_critical(:'w','Deixou de ser essencial, conferido pelo comitê');
select t_as('0d');
select t_ok(t_errmsg(format($$select approve_vendor_decision(%L,true,'ciso assinando depois da marca')$$, :'d0')) like 'Só o comitê%', 'A decisão aberta não passa para o CISO');
select t_as('0e'); select approve_vendor_decision(:'d0', true, 'Comitê assina o pedido que já era dele', current_date + 90);
select t_ok((select status = 'vigente' from vendor_decisions where id = :'d0'), 'O comitê assina');

-- 4. Obrigatório aprovado depois do questionário vale na próxima decisão (4).
reset role;
select t_mk('Vend Crit T3 Ltda',3,array['LGPD']) as b \gset
select t_fill(:'b','sim'); select t_review(:'b','comprova'); select t_as('0b'); select review_assessment(:'b','concluir');
select c.id as c_fora from controls c where c.active and not exists (select 1 from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'b' and i.control_id = c.id) order by c.code limit 1 \gset
insert into mandatory_controls(control_id, effect, rationale, status, proposed_by, decided_by, decided_at, decision_note)
 values (:'c_fora','eliminatorio','controle novo do teste sintético','aprovado','00000000-0000-0000-0000-00000000000d','00000000-0000-0000-0000-00000000000e',now(),'aprovado no teste sintético');
set role authenticated; select t_as('0b');
select t_ok((select count(*) = 1 from mandatory_status(:'b') where result = 'nao_perguntado' and item_position is null), 'O obrigatório novo aparece na avaliação antiga');
select t_ok(t_errmsg(format($$select decide_vendor(%L,'aprovado','aprovar sem o controle novo')$$, :'b')) like 'Controle obrigatório não atendido%questionário novo%', 'Não aprova sem o controle em vigor no dia');
select t_ok((select count(*) = 0 from mandatory_status(:'a') where result = 'nao_perguntado'), 'Avaliação com decisão vigente não muda: a lacuna segue na lista de lacunas');

-- 5. Portal: a resposta de integração do fornecedor muda o tier sem erro, com o motivo na trilha.
reset role;
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Portal T Ltda','SaaS','saas','pessoal','nenhum','baixa','medio','nao_sei','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select id as p from vendors where name = 'Vend Portal T Ltda' \gset
select tier as tp from vendors where id = :'p' \gset
select t_mk('Vend Portal T Ltda',2,array['LGPD']) as ap \gset
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000098','c98@example.com') on conflict do nothing;
begin;
select private.op_set('app.vendor_link', 'on');
insert into vendor_contacts(vendor_id, name, email) values (:'p', 'Contato Sint', 'c98@example.com');
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000098' where email = 'c98@example.com';
select private.op_set('app.vendor_link', 'off');
commit;
set role authenticated; select t_as('0b'); select send_assessment(:'ap');
select t_as('98'); select vendor_set_integration('nao');
select t_as('0b');
select t_ok((select tier = 3 and not tier_provisional and change_reason = 'Resposta de integração do fornecedor no portal' from vendors where id = :'p'), 'O fornecedor completa o "ainda não sei", e a trilha diz de onde veio');
select t_as('98'); select vendor_set_integration('sim', array['conector']);
select t_as('0b');
select t_ok((select tier = 1 from vendors where id = :'p'), 'A resposta "sim" do fornecedor sobe o tier');
-- O "não" escrito do analista contra o "sim" do fornecedor também baixa o tier: espera o CISO.
select t_ok(t_errmsg(format($$update vendors set integration_answer_analyst='nao', integration_override_reason='conferido com a TI, sem conector', change_reason='analista mantém o não' where id=%L$$, :'p')) like 'Queda de tier espera o CISO%', 'O "não" por escrito do analista não baixa o tier sozinho');
