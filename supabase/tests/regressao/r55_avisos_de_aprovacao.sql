-- UX-3, item 34 (migração 078): quem aprova recebe aviso; quem pediu, não.
\set ON_ERROR_STOP 1
select t_vendor_t1();
reset role;
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim','{"TP-INC-02":"nao"}'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'a','aprovado','excecao de teste sintetico') as d \gset
reset role;
select t_ok((select count(*) from notifications where kind='aprovacao_pendente' and ref_id=:'d'
             and user_id in ('00000000-0000-0000-0000-00000000000d','00000000-0000-0000-0000-00000000000e')) = 2,
            'Exceção ao veredito avisa CISO e comitê');
select t_ok(not exists (select 1 from notifications where kind='aprovacao_pendente' and ref_id=:'d'
             and user_id='00000000-0000-0000-0000-00000000000b'), 'Quem pediu a exceção não recebe o próprio pedido');
select t_ok((select link from notifications where kind='aprovacao_pendente' and ref_id=:'d' limit 1) like '/painel/fornecedores/%/perfil-risco',
            'O aviso leva ao perfil de risco, onde a decisão é feita com login');

-- Fornecedor crítico: a exceção nova só vai ao comitê.
set role authenticated; select t_as('0d'); select approve_vendor_decision(:'d', false, 'recusada pelo ciso no teste', null);
select t_as('0b'); update vendors set is_critical=true, critical_justification='critico para o teste' where name='Vend T1 Ltda';
select decide_vendor(:'a','aprovado','nova excecao do critico') as d2 \gset
reset role;
select t_ok((select array_agg(p.role order by p.role) from notifications n join profiles p on p.user_id=n.user_id
             where n.kind='aprovacao_pendente' and n.ref_id=:'d2') = array['committee'],
            'Exceção de fornecedor crítico avisa só o comitê');

-- Apetite de risco: só o comitê; quem propôs não recebe.
set role authenticated; select t_as('0d');
select propose_risk_appetite('seguranca', 6::smallint, 'Declaração sintética de apetite para teste', 'Proposta sintética do CISO') as ap \gset
reset role;
select t_ok((select array_agg(user_id) from notifications where kind='aprovacao_pendente' and ref_id=:'ap')
            = array['00000000-0000-0000-0000-00000000000e'::uuid], 'Apetite proposto avisa só o comitê, nunca quem propôs');

-- Pessoa inativa não recebe.
update profiles set is_active=false where user_id='00000000-0000-0000-0000-00000000000e';
set role authenticated; select t_as('0d');
select propose_risk_appetite('privacidade', 6::smallint, 'Outra declaração sintética de apetite', 'Segunda proposta sintética') as ap2 \gset
reset role;
select t_ok(not exists (select 1 from notifications where ref_id=:'ap2'), 'Comitê inativo não recebe aviso');

-- E-mail: a fila devolve o tipo e o prazo, para o assunto e o botão.
select t_ok(pg_get_function_result('public.claim_email_outbox(text,int)'::regprocedure) like '%kind text, due date%',
            'claim_email_outbox devolve tipo e prazo');
select t_ok(not has_function_privilege('authenticated', 'private.notify_approvers(text[],uuid,uuid,text,text,text,uuid)', 'execute'),
            'notify_approvers não é chamável pelo app');
