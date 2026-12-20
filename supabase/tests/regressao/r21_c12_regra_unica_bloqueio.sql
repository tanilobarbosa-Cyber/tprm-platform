-- pendente: C1.2
-- U1 e U3 (revisão C1, A1; auditoria 2.2 e 3.5): N/A, Parcial e evidência fraca em controle de bloqueio
-- não passam; concluir exige parecer. Casos S12, S13, S14, S15 e D01.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b2 \gset
select t_fill(:'b2','sim','{"TP-INC-02":"na","TP-CRI-02":"na","TP-PRI-03":"na"}'); select t_review(:'b2','comprova');
select t_ok((select verdict from t_sc(:'b2')) = 'vetado', 'S12: N/A nos 3 controles de bloqueio não pode aprovar');
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b3 \gset
select t_fill(:'b3','sim','{"TP-INC-02":"parcial","TP-CRI-02":"parcial","TP-PRI-03":"parcial"}'); select t_review(:'b3','comprova');
select t_ok((select verdict from t_sc(:'b3')) = 'vetado', 'S13: Parcial nos controles de bloqueio deve vetar');
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b4 \gset
select t_fill(:'b4','sim'); select t_review(:'b4','comprova','{"TP-INC-02":"insuficiente","TP-CRI-02":"insuficiente","TP-PRI-03":"so_declara"}');
select t_ok((select verdict from t_sc(:'b4')) <> 'aprovado', 'S14: bloqueio com evidência insuficiente ou só declarada não pode aprovar');
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b5 \gset
select t_fill(:'b5','na','{"TP-GOV-01":"sim"}'); select t_review(:'b5','comprova');
select t_ok((select verdict from t_sc(:'b5')) <> 'aprovado', 'S15: quase tudo N/A não pode aprovar');
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as d1 \gset
select t_fill(:'d1','sim');
select t_as('0b');
select t_ok(t_err(format('select review_assessment(%L,%L)', :'d1', 'concluir')), 'D01: concluir sem nenhum parecer de evidência deve ser recusado');
