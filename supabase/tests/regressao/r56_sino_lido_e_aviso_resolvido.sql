-- UX-3b (migração 079): abrir o aviso marca só ele como lido; pedido decidido tira o aviso do sino.
\set ON_ERROR_STOP 1
set role authenticated; select t_as('0d');
select propose_risk_appetite('seguranca', 6::smallint, 'Declaração sintética de apetite para teste', 'Proposta sintética do CISO') as ap \gset
select propose_risk_appetite('privacidade', 6::smallint, 'Outra declaração sintética de apetite', 'Segunda proposta sintética') as ap2 \gset
reset role;
select id as n1 from notifications where kind='aprovacao_pendente' and ref_id=:'ap' \gset
select id as n2 from notifications where kind='aprovacao_pendente' and ref_id=:'ap2' \gset

-- Abrir: só o dono do aviso marca, e só aquele.
set role authenticated; select t_as('0b');
select t_ok(mark_notification_read(:'n1') is null, 'Outra pessoa não marca nem lê o link do aviso alheio');
select t_as('0e');
select t_ok(mark_notification_read(:'n1') = '/painel/riscos/apetite', 'Abrir o aviso devolve o link gravado no banco');
reset role;
select t_ok((select read_at is not null from notifications where id=:'n1'), 'O aviso aberto fica como lido');
select t_ok((select read_at is null from notifications where id=:'n2'), 'Os outros avisos continuam não lidos');

-- Pedido decidido: o aviso sai do sino sozinho, sem ser apagado.
set role authenticated; select t_as('0e');
select decide_risk_appetite(:'ap2', false, 'Recusado no teste sintético');
reset role;
select t_ok((select read_at is not null from notifications where id=:'n2'), 'Pedido decidido marca o aviso de aprovação como lido');
select t_ok(exists (select 1 from notifications where id=:'n2'), 'O aviso não é apagado (fica na base, só lido)');
select t_ok((select title from notifications where id=:'n1') = 'Apetite de risco para aprovar: Segurança', 'Título do apetite usa o nome da categoria');
select t_ok(not has_function_privilege('anon', 'public.mark_notification_read(uuid)', 'execute'), 'Anônimo não chama mark_notification_read');
