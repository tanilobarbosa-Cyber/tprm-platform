-- Corrigido na C0.3 (migração 051).
-- U5 e U13 (revisão A3, M3; auditoria 2.1): o admin não muda o modelo sozinho e não decide fornecedor.
-- Casos D06, K01 e D03.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated;
select t_as('0a');
select t_ok(t_err($q$update score_verdicts set min_score=80 where id='aprovado'$q$), 'D06: admin não muda faixa de veredito pela API');
select t_ok(t_err($q$update score_blockers set active=false where id='TP-INC-02'$q$), 'D06: admin não desativa bloqueio pela API');
select t_ok(t_err($q$update score_domains set weight=0 where id='acesso'$q$), 'D06: admin não zera peso de domínio pela API');
select t_ok(t_err($q$update org_settings set evidence_min_pct=0$q$), 'D06: admin não muda o mínimo de evidência pela API');
select t_ok(t_err($q$update controls set active=false where code='TP-INC-02'$q$), 'K01: admin não desativa controle de bloqueio');
select t_ok(t_err($q$update controls set weight=1 where code='TP-CRI-02'$q$), 'K01: admin não muda peso de controle da biblioteca');
select t_ok(t_err(format('select decide_vendor(%L,%L,%L)', :'a', 'aprovado', 'admin decidindo no teste sintetico')), 'D03: admin não decide veredito de fornecedor');
select t_ok(t_err($q$update org_settings set sla_critico=99$q$), 'D06: admin não muda o SLA pela API');
select t_ok(t_err($q$insert into score_blockers(id, reason) values ('TP-XYZ-01','bloqueio novo sem aprovacao do modelo')$q$), 'D06: admin não cria bloqueio pela API');
-- Positivos: o que o admin continua fazendo.
select t_ok(not t_err($q$update org_settings set sector=sector, change_reason='conferencia sintetica do teste'$q$), 'admin segue trocando o setor (regulação)');
select t_ok(not t_err($q$insert into controls(code, domain, title, question, weight) values ('CU-TST-01','acesso','Controle proprio sint','Pergunta sintetica do controle proprio?',3)$q$), 'admin segue criando controle próprio');
select t_ok(not t_err($q$update controls set weight=5, active=false where code='CU-TST-01'$q$), 'admin segue mudando peso e ativo de controle próprio que não é bloqueio nem obrigatório');
select t_ok(t_err($q$update controls set title='Titulo trocado' where code='TP-INC-02'$q$), 'texto de controle da biblioteca segue imutável');
-- Positivo: o analista decide (veredito calculado, sem exceção).
select t_as('0b');
select t_ok(not t_err(format('select decide_vendor(%L,(select vendor_scorecard(%L)->>''computed_verdict''),%L)', :'a', :'a', 'analista decidindo no teste sintetico')), 'D03: analista segue decidindo');
select t_ok((select count(*) from vendor_decisions where assessment_id = :'a') = 1, 'D03: decisão registrada pelo analista');
