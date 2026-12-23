-- UX-16 (migração 086): aviso antes de vencer decisão, exceção e aceite de risco. Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
reset role;
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim','{"TP-INC-02":"nao"}'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated; select t_as('0b');
select decide_vendor(:'a','aprovado','excecao de teste sintetico') as d \gset
select t_as('0d'); select approve_vendor_decision(:'d', true, 'aprovado pelo ciso sintetico', current_date+300);
reset role;
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);

select t_ok(private.notify_upcoming_expirations() = 0, 'Decisão que vence em 300 dias não gera aviso');

-- Exceção a 40 dias: janela de 60 dias
update vendor_decisions set valid_until = current_date + 40 where id = :'d';
select private.notify_upcoming_expirations();
select t_ok((select count(*) from notifications where kind = 'validade_proxima' and ref_id = :'d'
              and user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'Analista recebe o aviso da decisão');
select t_ok((select count(*) from notifications where kind = 'validade_proxima' and ref_id = :'d'
              and user_id = '00000000-0000-0000-0000-00000000000f') = 1, 'Dono do negócio do fornecedor recebe');
select t_ok((select count(*) from notifications where kind = 'validade_proxima' and ref_id = :'d'
              and user_id in ('00000000-0000-0000-0000-00000000000d','00000000-0000-0000-0000-00000000000e')) = 2,
            'Por ser exceção, CISO e comitê também recebem');
select t_ok((select bool_and(title like 'Exceção de Vend T1 Ltda vence em %' and link = '/painel/decisoes?aba=vencem')
               from notifications where kind = 'validade_proxima' and ref_id = :'d'), 'Título diz o que vence e quando; link para Decisões');
select t_ok((select count(*) from notifications n join profiles p on p.user_id = n.user_id
              where n.kind = 'validade_proxima' and p.role in ('visitante','auditor')) = 0, 'Visitante e auditor não recebem');
select count(*) as antes from notifications where kind = 'validade_proxima' \gset
select private.notify_upcoming_expirations();
select t_ok((select count(*) from notifications where kind = 'validade_proxima') = :antes, 'Rodar de novo no mesmo dia não repete o aviso');

-- A 10 dias: segunda janela (15 dias), um aviso novo por pessoa
update vendor_decisions set valid_until = current_date + 10 where id = :'d';
select private.notify_upcoming_expirations();
select t_ok((select count(*) from notifications where kind = 'validade_proxima' and ref_id = :'d'
              and user_id = '00000000-0000-0000-0000-00000000000b') = 2, 'Na janela de 15 dias o aviso sai de novo, uma vez');

-- Aceite de risco aprovado a 20 dias (caminho de carga, como na 021)
insert into vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, risk_owner_id, created_by)
select '61616161-0000-4000-8000-000000000001', id, 'Risco sintético com aceite', 'seguranca', 3, 3, 2, 2,
       '00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-00000000000b' from vendors where name = 'Vend T1 Ltda';
insert into risk_acceptances (id, risk_id, justification, valid_until, status, requested_by, required_levels) values
 ('61616161-0000-4000-8000-0000000000a1', '61616161-0000-4000-8000-000000000001', 'Aceite sintético que vence em vinte dias',
  current_date + 20, 'aprovado', '00000000-0000-0000-0000-00000000000b', '{owner}');
select private.notify_upcoming_expirations();
select t_ok((select count(*) from notifications where kind = 'validade_proxima' and ref_id = '61616161-0000-4000-8000-0000000000a1') = 2,
            'Aceite: dono do risco e quem pediu recebem');
select t_ok((select bool_and(link = '/painel/riscos/61616161-0000-4000-8000-000000000001') from notifications
              where ref_id = '61616161-0000-4000-8000-0000000000a1'), 'Aviso do aceite leva para a ficha do risco');

-- Quem usa a plataforma não chama a função
set role authenticated; select t_as('0a');
select t_ok(t_err($q$select private.notify_upcoming_expirations()$q$), 'Admin não chama a função (só o agendamento)');
reset role;
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);

-- Avisos por e-mail: o tipo novo pode ser desligado
set role authenticated; select t_as('0b');
select set_email_preferences(array['validade_proxima']);
select t_ok((select off_kinds = '{validade_proxima}' from email_preferences), 'O aviso de validade pode sair do e-mail');
reset role;
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);
