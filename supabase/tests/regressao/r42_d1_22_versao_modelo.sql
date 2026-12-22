-- D1 2.2 (migração 065): versão e hash do modelo do scorecard em cada decisão, foto completa e decisão imutável.
\set ON_ERROR_STOP 1
reset role;
select t_ok((select count(*) from scorecard_models where status = 'vigente') = 1, 'D1 2.2: há uma versão vigente do modelo');
select t_ok((select version from scorecard_models where status = 'vigente') = 'M-2026-01', 'D1 2.2: a versão inicial é M-2026-01');
select t_ok((select config_sha256 = scorecard_model_sha256(private.scorecard_model_config()) from scorecard_models where status = 'vigente'),
            'D1 2.2: o hash registrado bate com o modelo de hoje');

-- Decisão nova sai com versão, hash e foto completa.
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated;
select t_as('0b');
select decide_vendor(:'a','aprovado','aprovado no teste sintetico da d1 2.2') as d \gset
select t_ok((select model_version from vendor_decisions where id = :'d') = 'M-2026-01', 'D1 2.2: decisão grava a versão do modelo');
select t_ok((select model_hash_ok and config_sha256 = (select config_sha256 from scorecard_models where status = 'vigente')
               from vendor_decisions where id = :'d'), 'D1 2.2: decisão grava o hash e confere com a versão');
select t_ok((select snapshot -> 'model' ->> 'version' = 'M-2026-01' and snapshot -> 'model' -> 'config' ? 'domains'
               from vendor_decisions where id = :'d'), 'D1 2.2: a foto traz o modelo inteiro');
select t_ok((select jsonb_array_length(snapshot -> 'answers') = (select count(*) from questionnaire_items i join assessments s on s.questionnaire_id = i.questionnaire_id where s.id = :'a')
               from vendor_decisions where id = :'d'), 'D1 2.2: a foto traz todas as respostas');
select t_ok((select matches and decisions_unversioned = 0 and decisions_hash_mismatch = 0 from scorecard_model_status()),
            'D1 2.2: situação do modelo para a tela');

-- Ninguém grava versão nem mexe na foto.
select t_ok(t_err('insert into scorecard_models(version, config, config_sha256, status, note) select ''M-2099-01'', config, config_sha256, ''anterior'', ''forjada pela api'' from scorecard_models'),
            'D1 2.2: API não grava versão do modelo');
select t_ok(t_err(format('update vendor_decisions set model_version = null where id = %L', :'d')), 'D1 2.2: API não muda a versão da decisão');
reset role;
select t_ok(t_err(format('update vendor_decisions set snapshot = snapshot - %L where id = %L', 'model', :'d')), 'D1 2.2: nem o dono do banco muda a foto da decisão');
select t_ok(t_err(format('update vendor_decisions set model_version = null where id = %L', :'d')), 'D1 2.2: nem o dono do banco muda a versão da decisão');
select t_ok(t_err('update scorecard_models set config = config || ''{"x":1}'''), 'D1 2.2: versão gravada não muda');
select t_ok(t_err('delete from scorecard_models'), 'D1 2.2: versão gravada não é apagada');
select t_ok(not t_err(format('update vendor_decisions set valid_until = valid_until where id = %L', :'d')), 'D1 2.2: situação e validade seguem mudando pelo fluxo');

-- Modelo mexido fora do fluxo: a decisão sai, mas marcada.
select t_model_raw($q$update score_domains set weight = weight + 1 where id = 'governanca'$q$);
select t_model_raw($q$update score_domains set weight = weight - 1 where id = 'pessoas'$q$);
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a2 \gset
select t_fill(:'a2','sim'); select t_review(:'a2','comprova');
select t_as('0b'); select review_assessment(:'a2','concluir');
set role authenticated;
select t_as('0b');
select decide_vendor(:'a2','aprovado','segunda decisao com modelo mexido no banco') as d2 \gset
select t_ok((select model_version = 'M-2026-01' and model_hash_ok = false
               and config_sha256 <> (select config_sha256 from scorecard_models where status = 'vigente')
               from vendor_decisions where id = :'d2'), 'D1 2.2: modelo mexido fora do fluxo marca a decisão');
select t_ok((select not matches and decisions_hash_mismatch = 1 from scorecard_model_status()), 'D1 2.2: a tela mostra o modelo fora da versão');
select t_as('10');
select t_ok((select decisions_total = 0 from scorecard_model_status()), 'D1 2.2: contagem respeita o escopo');
reset role;
select t_ok((select count(*) from audit_log where entity = 'scorecard_models') >= 1, 'D1 2.2: versão do modelo fica na trilha');
