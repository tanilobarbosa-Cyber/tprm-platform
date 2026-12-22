-- D1 2.4 (migração 067): versão nova do modelo do scorecard pelo fluxo. O CISO propõe, o comitê aprova ou recusa.
\set ON_ERROR_STOP 1
\set m02 '{"domains":{"vulnerabilidades":10,"privacidade":14,"governanca":5,"saida":3,"ia":3,"pessoas":3},"grades":{"A":86,"B":71,"C":51,"D":31}}'
\set motivo 'Análise de 16/12: vulnerabilidades e privacidade pesam pouco para o risco real dos fornecedores SaaS.'
reset role;
select t_ok((select version from scorecard_models where status = 'vigente') = 'M-2026-01', 'D1 2.4: parte de M-2026-01');

set role authenticated;
-- Quem propõe: só o CISO, com MFA.
select t_as('0b');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', :'m02', :'motivo')) like 'Modelo do scorecard: só o CISO%', 'D1 2.4: analista não propõe');
select t_as('0a');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', :'m02', :'motivo')) like 'Modelo do scorecard: só o CISO%', 'D1 2.4: admin não propõe');
select t_as('0e');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', :'m02', :'motivo')) like 'Modelo do scorecard: só o CISO%', 'D1 2.4: comitê não propõe');
select t_as('0d', 'aal1');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', :'m02', :'motivo')) like 'Modelo do scorecard: só o CISO%', 'D1 2.4: CISO sem MFA não propõe');

-- O banco confere a proposta antes de gravar.
select t_as('0d');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', :'m02', 'curto')) like '%mínimo 20%', 'D1 2.4: motivo obrigatório');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"vulnerabilidades":10}}', :'motivo')) like '%somar 100 (soma proposta: 104)%', 'D1 2.4: pesos precisam somar 100');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"acesso":0,"governanca":20}}', :'motivo')) like '%domínio crítico não pode ter peso 0 (acesso)%', 'D1 2.4: domínio crítico não fica com peso 0');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"governanca":60,"pessoas":-48}}', :'motivo')) like '%de 0 a 50%', 'D1 2.4: peso de 0 a 50');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"marketing":5}}', :'motivo')) like '%marketing não existe%', 'D1 2.4: domínio inexistente');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"governanca":8.5}}', :'motivo')) like '%número inteiro%', 'D1 2.4: só número inteiro');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"grades":{"B":95}}', :'motivo')) like '%faixas de conceito fora de ordem%', 'D1 2.4: faixas de conceito em ordem');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"verdicts":{"condicional_a":75}}', :'motivo')) like '%faixas de veredito fora de ordem%', 'D1 2.4: faixas de veredito em ordem');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"verdicts":{"vetado":10}}', :'motivo')) like '%vetado começa em 0%', 'D1 2.4: vetado começa em 0');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"blockers":{"TP-INC-02":1}}', :'motivo')) like '%só muda pesos dos domínios%', 'D1 2.4: bloqueios ficam fora desta fatia');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"governanca":7,"pessoas":5}}', :'motivo')) like '%régua única%', 'D1 2.4b: proposta com conceito desalinhado do veredito é recusada');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{}', :'motivo')) like '%não traz mudanças%', 'D1 2.4: proposta vazia é recusada');

-- Proposta da demo: M-2026-02.
select propose_scorecard_model(:'m02'::jsonb, :'motivo') as p \gset
select t_ok((select status = 'pendente' and base_version = 'M-2026-01' and proposed_by_name = 'CISO Sint'
               and (config -> 'domains' -> 'vulnerabilidades' ->> 'weight')::int = 10
               and config_sha256 = scorecard_model_sha256(config)
               from scorecard_model_proposals where id = :'p'), 'D1 2.4: proposta gravada com o modelo inteiro, hash e nome');
select t_ok((select weight from score_domains where id = 'vulnerabilidades') = 6, 'D1 2.4: propor não muda o modelo em uso');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"governanca":7,"pessoas":5}}', :'motivo')) like '%já existe uma proposta pendente%', 'D1 2.4: uma proposta pendente por vez');

-- Ninguém grava proposta nem versão por fora das funções.
select t_ok(t_err(format('update scorecard_model_proposals set status = %L where id = %L', 'aprovada', :'p')), 'D1 2.4: API não muda a proposta');
select t_ok(t_err('insert into scorecard_model_proposals (base_version, base_sha256, changes, config, config_sha256, reason, proposed_by) select base_version, base_sha256, changes, config, config_sha256, reason, proposed_by from scorecard_model_proposals'), 'D1 2.4: API não grava proposta');

-- Quem decide: só o comitê, com MFA, nunca quem propôs.
select t_ok(t_errmsg(format('select decide_scorecard_model(%L, true, %L)', :'p', 'aprovado pelo ciso')) like '%só o comitê%', 'D1 2.4: CISO não aprova a própria proposta');
select t_as('0b');
select t_ok(t_errmsg(format('select decide_scorecard_model(%L, true, %L)', :'p', 'aprovado pelo analista')) like '%só o comitê%', 'D1 2.4: analista não aprova');
select t_as('0e', 'aal1');
select t_ok(t_errmsg(format('select decide_scorecard_model(%L, true, %L)', :'p', 'aprovado sem mfa')) like '%só o comitê%', 'D1 2.4: comitê sem MFA não aprova');
select t_as('0e');
select t_ok(t_errmsg(format('select decide_scorecard_model(%L, true, %L)', :'p', 'ok')) like '%parecer do comitê%', 'D1 2.4: parecer obrigatório');
select t_as('0b');
select t_ok(t_errmsg(format('select cancel_scorecard_model_proposal(%L, %L)', :'p', 'cancelando sem ser o ciso')) like '%só o CISO que propôs%', 'D1 2.4: outro papel não cancela');

-- Aprovada: vira a versão vigente.
select t_as('0e');
select decide_scorecard_model(:'p', true, 'Comitê aprova: ajuste alinhado à análise de 16/12.') as v \gset
reset role;
select t_ok(:'v' ~ '^M-[0-9]{4}-[0-9]{2}$' and :'v' <> 'M-2026-01', 'D1 2.4: aprovação devolve a versão nova');
select t_ok((select status = 'vigente' and created_by = '00000000-0000-0000-0000-00000000000d' and approved_by = '00000000-0000-0000-0000-00000000000e'
               and approved_at is not null and note = :'motivo' from scorecard_models where version = :'v'), 'D1 2.4: versão nova com quem propôs e quem aprovou');
select t_ok((select status = 'anterior' and valid_to is not null from scorecard_models where version = 'M-2026-01'), 'D1 2.4: a versão anterior fica no histórico, com data de fim');
select t_ok((select weight from score_domains where id = 'vulnerabilidades') = 10 and (select weight from score_domains where id = 'privacidade') = 14
            and (select sum(weight) from score_domains) = 100, 'D1 2.4: os pesos aprovados estão em uso');
select t_ok((select status = 'aprovada' and approved_version = :'v' and decided_by_name = 'Comite Sint' from scorecard_model_proposals where id = :'p'), 'D1 2.4: proposta aprovada aponta a versão');
set role authenticated;
select t_as('0b');
select t_ok((select version = :'v' and matches from scorecard_model_status()), 'D1 2.4: a tela mostra a versão nova conferida');
reset role;
select t_ok(t_err(format('update scorecard_model_proposals set decision_note = %L where id = %L', 'mudando depois', :'p')), 'D1 2.4: proposta decidida não muda');
select t_ok(t_err(format('delete from scorecard_model_proposals where id = %L', :'p')), 'D1 2.4: proposta não é apagada');

set role authenticated;
select t_as('0d');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"governanca":5}}', :'motivo')) like '%igual à versão vigente%', 'D1 2.4: proposta igual à vigente é recusada');
reset role;

-- Decisão nova sai com a versão nova.
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated;
select t_as('0b');
select decide_vendor(:'a','aprovado','aprovado no teste sintetico da d1 2.4') as d \gset
select t_ok((select model_version = :'v' and model_hash_ok from vendor_decisions where id = :'d'), 'D1 2.4: decisão nova grava a versão aprovada');

-- Recusa: nada muda no modelo.
select t_as('0d');
select propose_scorecard_model('{"domains":{"governanca":6,"pessoas":2}}'::jsonb, 'Segunda proposta sintética para testar a recusa pelo comitê.') as p2 \gset
select t_as('0e');
select t_ok(decide_scorecard_model(:'p2', false, 'Comitê recusa: sem evidência para a mudança.') is null, 'D1 2.4: recusa não devolve versão');
reset role;
select t_ok((select status = 'recusada' from scorecard_model_proposals where id = :'p2')
            and (select version from scorecard_models where status = 'vigente') = :'v'
            and (select weight from score_domains where id = 'governanca') = 5, 'D1 2.4: recusada, o modelo segue o mesmo');

-- Cancelamento pelo próprio CISO.
set role authenticated;
select t_as('0d');
select propose_scorecard_model('{"domains":{"governanca":4,"pessoas":4}}'::jsonb, 'Terceira proposta sintética para testar o cancelamento.') as p3 \gset
select t_ok(t_errmsg(format('select cancel_scorecard_model_proposal(%L, %L)', :'p3', 'curto')) like '%mínimo 10%', 'D1 2.4: cancelar pede motivo');
select cancel_scorecard_model_proposal(:'p3', 'CISO retira: proposta feita com dado errado.');
select t_ok((select status = 'cancelada' from scorecard_model_proposals where id = :'p3'), 'D1 2.4: CISO cancela a própria proposta');
select t_as('0e');
select t_ok(t_errmsg(format('select decide_scorecard_model(%L, true, %L)', :'p3', 'aprovando cancelada')) like '%não está pendente%', 'D1 2.4: proposta cancelada não é aprovada');

-- Modelo mexido depois da proposta: a aprovação é recusada e nada muda.
select t_as('0d');
select propose_scorecard_model('{"domains":{"governanca":4,"pessoas":4}}'::jsonb, 'Quarta proposta sintética: o banco muda antes da aprovação.') as p4 \gset
reset role;
select t_model_raw($q$update score_domains set weight = weight + 1 where id = 'dados'$q$);
select t_model_raw($q$update score_domains set weight = weight - 1 where id = 'operacao'$q$);
set role authenticated;
select t_as('0e');
select t_ok(t_errmsg(format('select decide_scorecard_model(%L, true, %L)', :'p4', 'aprovando com modelo mexido')) like '%o modelo mudou desde a proposta%', 'D1 2.4: modelo mexido depois da proposta não é aprovado');
reset role;
select t_ok((select status = 'pendente' from scorecard_model_proposals where id = :'p4')
            and (select version from scorecard_models where status = 'vigente') = :'v', 'D1 2.4: nada muda quando a aprovação falha');

-- Trilha de auditoria.
select t_ok((select count(*) from audit_log where entity = 'scorecard_model_proposals') >= 4, 'D1 2.4: propostas ficam na trilha');
select t_ok((select count(*) from audit_log where entity = 'score_domains') >= 6, 'D1 2.4: a mudança de pesos fica na trilha');
