-- pendente: C1.4
-- U4 (revisão A2; auditoria 3.6): piso por domínio crítico. Caso S17: Tier 1 sem nenhum controle de acesso.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b6 \gset
select t_fill(:'b6','sim','{"TP-IAM-01":"nao","TP-IAM-02":"nao","TP-IAM-03":"nao","TP-IAM-04":"nao","TP-IAM-05":"nao"}'); select t_review(:'b6','comprova');
select t_ok((select verdict from t_sc(:'b6')) = 'vetado', 'S17: Tier 1 com domínio Acesso zerado deve vetar (piso abaixo de 25)');
-- S15 (veio da C1.2): quase tudo N/A, bloqueios respondidos Sim. Cobertura mínima e "inconclusivo" são da C1.4.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b5 \gset
select t_fill(:'b5','na','{"TP-GOV-01":"sim","TP-INC-02":"sim","TP-CRI-02":"sim","TP-PRI-03":"sim"}'); select t_review(:'b5','comprova');
select t_ok((select verdict from t_sc(:'b5')) <> 'aprovado', 'S15: quase tudo N/A não pode aprovar');
