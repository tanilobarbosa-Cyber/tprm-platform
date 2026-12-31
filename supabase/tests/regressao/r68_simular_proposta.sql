-- Migração 093: a simulação da proposta diz o que o modelo novo vai calcular, e não grava nada.
-- Só dados sintéticos.
\set ON_ERROR_STOP 1
\set motivo 'Criptografia fraca foi a falha mais comum nas últimas avaliações sintéticas.'
select t_vendor_t1();
-- Falha em Criptografia (fora do bloqueio): a nota cai quando o peso do assunto sobe.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim','{"TP-VUL-01":"nao","TP-GOV-01":"nao"}'); select t_review(:'a','comprova');
select t_as('0b');
select review_assessment(:'a','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'a', (select vendor_scorecard(:'a') ->> 'computed_verdict'), 'Decisão sintética para a simulação do modelo.') as d \gset
select t_as('0d'); select approve_vendor_decision(:'d', true, 'assinado pelo ciso sintetico');  -- 099: Tier 1 pede assinatura
reset role;
select status as st from vendor_decisions where id = :'d' \gset
select t_ok(:'st' = 'vigente', 'Decisão vigente para simular');
select scorecard_compute(:'a') as antes \gset
select count(*) as trilha from audit_log \gset

set role authenticated; select t_as('0d');
select propose_scorecard_model('{"domains":{"vulnerabilidades":16,"operacao":0,"ia":0,"pessoas":2},"verdicts":{"aprovado":97,"condicional_b":71},"grades":{"A":97,"B":71,"C":51,"D":31}}'::jsonb, :'motivo') as p \gset
reset role;
select count(*) as trilha from audit_log \gset
set role authenticated; select t_as('0e');
create temp table sim as select * from simulate_scorecard_proposal(:'p');
select t_ok((select count(*) from sim) = 1, 'Uma linha por fornecedor com decisão vigente');
select t_ok((select score_new < score_now from sim), 'Com mais peso no assunto que falhou, a nota cai');
select t_ok((select verdict_now is distinct from verdict_new from sim), 'E o veredito simulado muda');
reset role;
select t_ok((select count(*) from audit_log) = :trilha, 'Simular não grava nada na trilha');
select t_ok(scorecard_compute(:'a') = (:'antes')::jsonb, 'Simular não muda a nota de verdade');
select t_ok((select score_now = ((:'antes')::jsonb ->> 'final_score_exact')::numeric and verdict_now = (:'antes')::jsonb ->> 'computed_verdict' from sim), 'A coluna "hoje" é a nota de verdade');

-- Escopo e acesso.
set role authenticated; select t_as('0f');
select t_ok((select count(*) from simulate_scorecard_proposal(:'p')) = (select count(*) from vendor_decisions where status = 'vigente'), 'Dono de risco só vê o que já pode ler');
reset role;
select t_ok(not has_function_privilege('anon', 'public.simulate_scorecard_proposal(uuid)', 'execute'), 'Anônimo não simula');
select t_ok(not has_function_privilege('authenticated', 'private.scorecard_compute_with(uuid,jsonb)', 'execute'), 'O cálculo com modelo livre fica fora da API');

-- A prova principal: depois de aprovada, o cálculo de verdade é igual ao simulado.
set role authenticated; select t_as('0e');
select decide_scorecard_model(:'p', true, 'Comitê aprova depois de ver a simulação.');
reset role;
select t_ok((select s.score_new = (c ->> 'final_score_exact')::numeric and s.verdict_new = c ->> 'computed_verdict'
               from sim s, scorecard_compute(:'a') c), 'Aprovada, a nota de verdade é a que a simulação mostrou');
set role authenticated; select t_as('0e');
select t_ok(t_errmsg(format('select * from simulate_scorecard_proposal(%L)', :'p')) like '%espera o comitê%', 'Proposta decidida não se simula');
