-- D1 2.4b (migração 069): régua única. A letra começa na mesma nota do veredito (A = aprovado, B = condicional B, C = condicional A).
\set ON_ERROR_STOP 1
\set motivo 'Régua única: a letra do conceito passa a acompanhar o veredito pela nota (achado U9).'
set role authenticated;
select t_as('0d');
-- Proposta que mantém a régua desalinhada é recusada.
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"domains":{"governanca":7,"pessoas":5}}', :'motivo')) like 'Modelo do scorecard: régua única%(hoje A 90, B 80, C 60 x aprovado 86, condicional B 71, condicional A 51)', 'D1 2.4b: conceito desalinhado é recusado, com os números');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"grades":{"A":86,"B":71,"C":52,"D":31}}', :'motivo')) like '%régua única%', 'D1 2.4b: C precisa ser igual ao condicional A');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{"grades":{"A":86,"B":71,"C":51,"D":31},"verdicts":{"aprovado":88}}', :'motivo')) like '%régua única%', 'D1 2.4b: mudar o veredito sem a letra é recusado');
-- Proposta da demo M-2026-03: só as letras mudam.
select propose_scorecard_model('{"grades":{"A":86,"B":71,"C":51,"D":31}}'::jsonb, :'motivo') as p \gset
select t_as('0e');
select decide_scorecard_model(:'p', true, 'Comitê aprova a régua única de conceito e veredito.') as v \gset
reset role;
select t_ok((select min_score from score_grades where id = 'A') = 86 and (select min_score from score_grades where id = 'B') = 71
            and (select min_score from score_grades where id = 'C') = 51 and (select min_score from score_grades where id = 'D') = 31, 'D1 2.4b: régua única em uso');
select t_ok((select min_score from score_verdicts where id = 'aprovado') = 86, 'D1 2.4b: vereditos não mudam');
select t_ok((select status = 'vigente' from scorecard_models where version = :'v'), 'D1 2.4b: versão nova vigente');
-- Mudar letra e veredito juntos, alinhados, segue permitido.
set role authenticated;
select t_as('0d');
select t_ok(not t_err(format('select propose_scorecard_model(%L::jsonb, %L)', '{"grades":{"A":88},"verdicts":{"aprovado":88}}', :'motivo')), 'D1 2.4b: letra e veredito mudam juntos');
