-- pendente: C2.2
-- U7, U11 e U12 (revisão A5, M1, M2): "ativo" exige decisão; crítico e reavaliação com alçada;
-- exceção volta ao comitê quando o fornecedor vira crítico. Casos T02, T03, T04 e D05.
\set ON_ERROR_STOP 1
select t_vendor_t1();
set role authenticated; select t_as('0b');
select t_ok(t_err($q$update vendors set status='ativo' where name='Vend T1 Ltda'$q$), 'T04: fornecedor sem decisão não pode ficar ativo');
select t_ok(t_err($q$update vendors set next_review_at='2035-01-01' where name='Vend T1 Ltda'$q$), 'T02: analista não adia a reavaliação sozinho');
reset role;
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim','{"TP-INC-02":"nao"}'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'a','aprovado','excecao de teste sintetico') as d \gset
select t_as('0d'); select approve_vendor_decision(:'d', true, 'aprovado pelo ciso sintetico', current_date+365);
select t_as('0b'); update vendors set is_critical=true, critical_justification='virou critico no teste' where name='Vend T1 Ltda';
select t_ok((select status from vendor_decisions where id=:'d') <> 'vigente', 'D05: exceção aprovada pelo CISO volta ao comitê quando o fornecedor vira crítico');
select t_ok(t_err($q$update vendors set is_critical=false, critical_justification='desmarcado sozinho' where name='Vend T1 Ltda'$q$), 'T03: analista não desmarca crítico sozinho');
