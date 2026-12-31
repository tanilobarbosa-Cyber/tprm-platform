-- C1.5 (migração 057): versão da regra na avaliação e na decisão; decisões afetadas por regra nova
-- revisadas por escrito (auditoria 2.4, regra de transição).
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
select t_ok((select rule_version from assessments where id=:'a') = scorecard_rule_version(), 'C15: avaliação concluída grava a versão da regra');

set role authenticated;
select t_as('0b');
select t_ok(t_err(format('update assessments set rule_version=%L where id=%L', 'forjada', :'a')), 'C15: ninguém troca a versão da avaliação pela API');
select decide_vendor(:'a','aprovado','aprovado no teste sintetico da c15') as d \gset
select t_as('0d'); select approve_vendor_decision(:'d', true, 'assinado pelo ciso sintetico'); select t_as('0b');  -- 099: Tier 1 pede assinatura
select t_ok((select rule_version from vendor_decisions where id=:'d') = scorecard_rule_version(), 'C15: decisão grava a versão da regra');
select t_ok((select count(*) from decisions_rule_drift()) = 0, 'C15: decisão na regra atual não aparece como afetada');
reset role;

-- Simula decisão tomada na regra anterior, cujo veredito calculado era outro (foto antiga).
-- Desde a 065 a decisão é imutável: o teste desliga a trava só para fabricar a foto antiga (como dono do banco).
alter table vendor_decisions disable trigger vendor_decisions_immutable;
update vendor_decisions set rule_version = 'I3-v2.3', computed_verdict = 'condicional_b' where id = :'d';
alter table vendor_decisions enable trigger vendor_decisions_immutable;
set role authenticated;
select t_as('0b');
select t_ok((select verdict_changes from decisions_rule_drift() where decision_id = :'d'), 'C15: decisão de regra anterior com veredito diferente aparece como afetada');
select t_as('10');
select t_ok((select count(*) from decisions_rule_drift()) = 0, 'C15: dono de outra área não vê decisões fora do escopo');
select t_as('0a');
select t_ok(t_err(format('select review_decision_rule(%L,%L,%L)', :'d', 'confirmada', 'admin tentando confirmar')), 'C15: admin não revisa decisão');
select t_as('0b');
select t_ok(t_err(format('select review_decision_rule(%L,%L,%L)', :'d', 'confirmada', 'curta')), 'C15: revisão exige justificativa');
select t_ok(t_err(format('select review_decision_rule(%L,%L,%L)', :'d', 'talvez', 'resultado invalido no teste')), 'C15: resultado fora da lista é recusado');
select review_decision_rule(:'d', 'confirmada', 'confirmada: nota sobe com evidencia comprovada');
select t_ok((select reviewed_outcome from decisions_rule_drift() where decision_id = :'d') = 'confirmada', 'C15: revisão aparece na lista');
select t_ok(t_err(format('select review_decision_rule(%L,%L,%L)', :'d', 'reavaliar', 'segunda revisao na mesma regra')), 'C15: uma revisão por decisão e versão');
select t_ok(t_err(format('update decision_rule_reviews set outcome=%L', 'reavaliar')), 'C15: revisão não muda pela API');
select t_ok(t_err('delete from decision_rule_reviews'), 'C15: revisão não é apagada pela API');
reset role;
select t_ok((select count(*) from audit_log where entity = 'decision_rule_reviews') = 1, 'C15: revisão fica na trilha');
