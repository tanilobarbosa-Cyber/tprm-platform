-- pendente: C0.3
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
