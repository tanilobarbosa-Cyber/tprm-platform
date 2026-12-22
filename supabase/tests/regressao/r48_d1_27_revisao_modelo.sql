-- D1 2.7 (migração 071): revisão periódica do modelo (versão nova ou revisão sem mudança) e indicador TPRM-11.
\set ON_ERROR_STOP 1
-- Versão recém-criada: em dia.
select t_ok((select value = 0 from _tprm_risk_indicator_values(false) where code = 'TPRM-11'), 'D1 2.7: modelo recém-versionado está em dia');
select t_ok((select value is null from _tprm_risk_indicator_values(false, gen_random_uuid()) where code = 'TPRM-11'), 'D1 2.7: foto por área fica sem valor');
select t_ok((select count(*) = 1 from _tprm_risk_indicator_values(false) where code = 'TPRM-10'), 'D1 2.7: os indicadores antigos continuam');
-- Simula versão vigente de 13 meses atrás (a trava da 065 impede mudar a data; o teste desliga para simular).
alter table scorecard_models disable trigger user;
update scorecard_models set valid_from = now() - interval '13 months' where status = 'vigente';
alter table scorecard_models enable trigger user;
select t_ok((select value = 1 and critical_value = 1 from _tprm_risk_indicator_values(false) where code = 'TPRM-11'), 'D1 2.7: sem revisão há mais de 12 meses acende o TPRM-11');
set role authenticated;
select t_as('0b');
select t_ok((select count(*) = 1 from tprm_risk_indicator_detail('TPRM-11') where note like 'Última revisão em %; vencida em %'), 'D1 2.7: detalhe mostra a versão e as datas');
select t_ok((select count(*) >= 0 from tprm_risk_indicator_detail('TPRM-01')), 'D1 2.7: detalhe dos outros códigos segue funcionando');
-- Só o comitê registra; parecer obrigatório.
select t_as('0d');
select t_ok(t_errmsg($q$select review_scorecard_model('Revisado pelo CISO, sem mudança.')$q$) like '%só o comitê%', 'D1 2.7: CISO não registra revisão');
select t_as('0e');
select t_ok(t_errmsg($q$select review_scorecard_model('ok')$q$) like '%mínimo 10 caracteres%', 'D1 2.7: parecer curto é recusado');
select review_scorecard_model('Comitê revisou o modelo vigente e manteve sem mudança.') as rv \gset
select t_ok((select value = 0 from tprm_risk_indicators() where code = 'TPRM-11'), 'D1 2.7: revisão sem mudança zera o prazo');
select t_ok((select count(*) = 0 from tprm_risk_indicator_detail('TPRM-11')), 'D1 2.7: detalhe vazio depois da revisão');
reset role;
-- Append-only e trilha.
select t_ok(t_errmsg(format('update scorecard_model_reviews set note = %L where id = %L', 'Outro parecer qualquer.', :'rv')) like '%não muda nem é apagada%', 'D1 2.7: revisão não muda');
select t_ok(t_errmsg(format('delete from scorecard_model_reviews where id = %L', :'rv')) like '%não muda nem é apagada%', 'D1 2.7: revisão não é apagada');
select t_ok(exists (select 1 from audit_log where entity = 'scorecard_model_reviews' and action = 'INSERT'), 'D1 2.7: revisão vai para a trilha');
-- Modelo que não confere: revisão recusada.
select t_model_raw($q$update score_domains set weight = weight + 1 where id = 'governanca'$q$);
set role authenticated;
select t_as('0e');
select t_ok(t_errmsg($q$select review_scorecard_model('Comitê revisou o modelo vigente e manteve.')$q$) like '%não confere com a versão%', 'D1 2.7: modelo mexido por fora não pode ser revisado');
