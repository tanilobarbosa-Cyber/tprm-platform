-- pendente: C2.3
-- U14 (revisão M4): conclusão gera achado para N/A em bloqueio e para evidência insuficiente. Caso S10.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a5 \gset
select t_fill(:'a5','sim'); select t_review(:'a5','insuficiente');
select t_as('0b'); select review_assessment(:'a5','concluir');
select t_ok((select count(*) from findings where assessment_id=:'a5') > 0, 'S10: Sim com evidência insuficiente deve gerar achado');
