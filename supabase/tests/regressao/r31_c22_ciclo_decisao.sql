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
select t_as('0d'); select approve_vendor_decision(:'d', true, 'aprovado pelo ciso sintetico', current_date+300);
select t_as('0b'); update vendors set is_critical=true, critical_justification='virou critico no teste' where name='Vend T1 Ltda';
select t_ok((select status from vendor_decisions where id=:'d') <> 'vigente', 'D05: exceção aprovada pelo CISO volta ao comitê quando o fornecedor vira crítico');
select t_ok(t_err($q$update vendors set is_critical=false, critical_justification='desmarcado sozinho' where name='Vend T1 Ltda'$q$), 'T03: analista não desmarca crítico sozinho');

-- Positivos e bordas (C2.2, migração 059)
select t_ok((select approved_role from vendor_decisions where id=:'d') is null and (select approval_note from vendor_decisions where id=:'d') like 'Voltou ao comitê%', 'D05: volta sem aprovador e com o motivo');
select t_as('0d');
select t_ok(t_err(format($q$select approve_vendor_decision(%L, true, 'ciso de novo no critico', current_date+90)$q$, :'d')), 'D05: CISO não aprova de novo a exceção de fornecedor crítico');
select t_as('0e'); select approve_vendor_decision(:'d', true, 'comite aprova a excecao do critico', current_date+90);
select t_ok((select approved_role from vendor_decisions where id=:'d') = 'committee', 'D05: aprovação do comitê grava o papel');
select t_ok((select valid_until from vendor_decisions where id=:'d') = current_date+90, 'D09: exceção vale até a validade dada (antes da reavaliação)');
select t_ok((select next_review_at from vendors where name='Vend T1 Ltda') = current_date+90, 'D09: exceção em vigor marca a reavaliação para o fim dela (099)');
select t_as('0b');
update vendors set status='ativo' where name='Vend T1 Ltda';
select t_ok((select status from vendors where name='Vend T1 Ltda') = 'ativo', 'T04: com decisão vigente o fornecedor fica ativo');
update vendors set is_critical=true, critical_justification='remarcado no teste' where name='Vend T1 Ltda';
select id as v from vendors where name='Vend T1 Ltda' \gset
select t_as('0e','aal1');
select t_ok(t_err(format($q$select uncheck_vendor_critical(%L, 'comite sem mfa desmarcando')$q$, :'v')), 'T03: comitê sem MFA não desmarca crítico');
select t_as('0b');
select t_ok(t_err(format($q$select uncheck_vendor_critical(%L, 'analista pela funcao')$q$, :'v')), 'T03: analista não desmarca nem pela função');
select t_as('0d');
select t_ok(t_err(format($q$select uncheck_vendor_critical(%L, 'ciso pela funcao')$q$, :'v')), 'T03: CISO não desmarca (R3, 100)');
select t_as('0e');
select uncheck_vendor_critical(:'v', 'deixou de ser essencial no teste sintetico');
select t_ok(not (select is_critical from vendors where name='Vend T1 Ltda'), 'T03: comitê desmarca crítico com justificativa');
select t_ok((select critical_confirmed_by from vendors where name='Vend T1 Ltda') = '00000000-0000-0000-0000-00000000000e', 'T03: quem desmarcou fica registrado');
select t_as('10');
select t_ok((select count(*) from vendor_decisions) = 0, 'C22: dono de outra área não vê decisões fora do escopo');
reset role;

-- Decisão fora da validade: vence e não deixa voltar a ativo
update vendor_decisions set valid_until = (now() at time zone 'America/Sao_Paulo')::date - 1 where id = :'d';
select t_ok(expire_vendor_decisions_due() >= 1, 'D09: decisão fora da validade vence');
select t_ok((select status from vendor_decisions where id=:'d') = 'vencida', 'D09: status vencida');
set role authenticated; select t_as('0b');
update vendors set status='em_offboarding' where name='Vend T1 Ltda';
select t_ok(t_err($q$update vendors set status='ativo' where name='Vend T1 Ltda'$q$), 'T04: decisão vencida não deixa voltar a ativo');
reset role;
select t_ok((select count(*) from audit_log where entity = 'vendor_decisions' and (after ->> 'status') = 'vencida') >= 1, 'C22: vencimento fica na trilha');
