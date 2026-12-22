-- D1 2.6 (migração 070): os parâmetros do modelo entram no fluxo de proposta, com limites.
\set ON_ERROR_STOP 1
\set motivo 'Parâmetros: "Sim" sem evidência passa a valer 40 e a cobertura mínima sobe para 75.'
\set alinha '"grades":{"A":86,"B":71,"C":51,"D":31}'
set role authenticated;
select t_as('0d');
-- Limites.
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{' || :'alinha' || ',"params":{"sim_sem_evidencia_score":80}}', :'motivo')) like '%"Sim" sem evidência vale de 0 a 75%', 'D1 2.6: "Sim" sem evidência acima de 75 é recusado');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{' || :'alinha' || ',"params":{"evidence_min_pct":40}}', :'motivo')) like '%mínimo de evidência vai de 50 a 100%', 'D1 2.6: mínimo de evidência abaixo de 50 é recusado');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{' || :'alinha' || ',"params":{"coverage_min_pct":101}}', :'motivo')) like '%cobertura mínima vai de 50 a 100%', 'D1 2.6: cobertura acima de 100 é recusada');
select t_ok(t_errmsg(format('select propose_scorecard_model(%L::jsonb, %L)', '{' || :'alinha' || ',"params":{"sla_critico":5}}', :'motivo')) like '%não existe no modelo%', 'D1 2.6: só os três parâmetros do modelo');
-- Proposta válida: aplica em org_settings e o hash confere.
select propose_scorecard_model(('{' || :'alinha' || ',"params":{"sim_sem_evidencia_score":40,"coverage_min_pct":75}}')::jsonb, :'motivo') as p \gset
select t_as('0e');
select decide_scorecard_model(:'p', true, 'Comitê aprova os parâmetros novos do modelo.') as v \gset
reset role;
select t_ok((select sim_sem_evidencia_score = 40 and coverage_min_pct = 75 and evidence_min_pct = 60 from org_settings where id), 'D1 2.6: parâmetros aplicados em org_settings');
select t_ok((select config_sha256 = scorecard_model_sha256(private.scorecard_model_config()) from scorecard_models where version = :'v' and status = 'vigente'), 'D1 2.6: versão vigente confere com o modelo em uso');
select t_ok((select (config -> 'params' ->> 'sim_sem_evidencia_score')::int = 40 from scorecard_models where version = :'v'), 'D1 2.6: a versão guarda o parâmetro novo');
-- A trava segue: mudança direta no parâmetro é recusada.
select t_ok(t_errmsg('update org_settings set sim_sem_evidencia_score = 60 where id') like '%mudança direta bloqueada%', 'D1 2.6: parâmetro só muda pelo fluxo');
