-- D1 2.5 (migração 068): as tabelas do modelo do scorecard só mudam pela aprovação da versão nova.
\set ON_ERROR_STOP 1
reset role;
-- Nem o dono do banco (SQL Editor, migração) muda o modelo direto.
select t_ok(t_errmsg($q$update score_domains set weight = weight + 1 where id = 'governanca'$q$) like 'Modelo do scorecard: mudança direta bloqueada (score_domains)%', 'D1 2.5: peso de domínio não muda direto');
select t_ok(t_errmsg($q$update score_grades set min_score = 91 where id = 'A'$q$) like '%mudança direta bloqueada (score_grades)%', 'D1 2.5: faixa de conceito não muda direto');
select t_ok(t_errmsg($q$update score_verdicts set min_score = 87 where id = 'aprovado'$q$) like '%mudança direta bloqueada (score_verdicts)%', 'D1 2.5: faixa de veredito não muda direto');
select t_ok(t_errmsg($q$update score_blockers set active = false where id = 'TP-INC-02'$q$) like '%mudança direta bloqueada (score_blockers)%', 'D1 2.5: bloqueio não é desligado direto');
select t_ok(t_errmsg($q$insert into score_blockers (id, reason) values ('TP-XYZ-01', 'bloqueio novo sem passar pelo fluxo')$q$) like '%mudança direta bloqueada%', 'D1 2.5: bloqueio novo não entra direto');
select t_ok(t_errmsg($q$delete from score_blockers where id = 'TP-PRI-03'$q$) like '%mudança direta bloqueada%', 'D1 2.5: bloqueio não é apagado direto');
select t_ok(t_errmsg($q$truncate score_blockers cascade$q$) like '%mudança direta bloqueada%', 'D1 2.5: truncate recusado');
select t_ok(t_errmsg($q$update org_settings set evidence_min_pct = 10$q$) like '%mudança direta bloqueada (org_settings)%', 'D1 2.5: mínimo de evidência não muda direto');
select t_ok(t_errmsg($q$update org_settings set sim_sem_evidencia_score = 100$q$) like '%mudança direta bloqueada (org_settings)%', 'D1 2.5: desconto do Sim sem evidência não muda direto');
select t_ok(t_errmsg($q$update org_settings set coverage_min_pct = 0$q$) like '%mudança direta bloqueada (org_settings)%', 'D1 2.5: cobertura mínima não muda direto');
select t_ok(not t_err($q$update org_settings set sector = sector$q$), 'D1 2.5: outras colunas da empresa seguem mudando');
select t_ok((select config_sha256 = scorecard_model_sha256(private.scorecard_model_config()) from scorecard_models where status = 'vigente'), 'D1 2.5: o modelo segue igual à versão vigente');

-- A marca de outra transação não vale nesta.
select private.op_set('app.model_change', 'tentativa', true);
select t_ok(t_err($q$update score_domains set weight = weight where id = 'acesso'$q$), 'D1 2.5: marca de outra transação não abre a trava');

-- Pela aprovação do comitê, passa.
set role authenticated;
select t_as('0d');
select propose_scorecard_model('{"domains":{"vulnerabilidades":10,"privacidade":14,"governanca":5,"saida":3,"ia":3,"pessoas":3},"grades":{"A":86,"B":71,"C":51,"D":31}}'::jsonb,
       'Análise de 16/12: vulnerabilidades e privacidade pesam pouco para o risco real dos fornecedores SaaS.') as p \gset
select t_as('0e');
select decide_scorecard_model(:'p', true, 'Comitê aprova: ajuste alinhado à análise de 16/12.') as v \gset
reset role;
select t_ok((select weight from score_domains where id = 'vulnerabilidades') = 10, 'D1 2.5: a aprovação do comitê aplica a versão nova');
select t_ok(private.op_get('app.model_change') is null, 'D1 2.5: a marca não sobra depois da aprovação');
select t_ok((select config_sha256 = scorecard_model_sha256(private.scorecard_model_config()) from scorecard_models where status = 'vigente' and version = :'v'), 'D1 2.5: versão nova confere');
select t_ok(t_err($q$update score_domains set weight = 6 where id = 'vulnerabilidades'$q$), 'D1 2.5: depois da aprovação a trava volta');

-- Burla deliberada do dono (liga a marca à mão) continua visível: hash não confere.
select t_model_raw($q$update score_domains set weight = weight + 1 where id = 'dados'$q$);
select t_model_raw($q$update score_domains set weight = weight - 1 where id = 'operacao'$q$);
select t_ok((select config_sha256 <> scorecard_model_sha256(private.scorecard_model_config()) from scorecard_models where status = 'vigente'), 'D1 2.5: burla deliberada aparece no hash');
select t_ok((select count(*) from audit_log where entity = 'score_domains' and action = 'UPDATE') >= 8, 'D1 2.5: e vai para a trilha');
