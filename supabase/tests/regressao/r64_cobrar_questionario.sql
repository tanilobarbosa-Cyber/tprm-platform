-- UX-17c (migração 089): "Cobrar" o fornecedor na lista de Avaliações. Um lembrete por dia aos
-- contatos ativos, só com o fornecedor e dentro do prazo, com registro na trilha. Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001']) as a \gset
update assessments set status = 'em_andamento', sent_at = now(), first_opened_at = now() where id = :'a';

set role authenticated;
select t_as('0b');
select t_ok(t_errmsg(format('select remind_assessment(%L)', :'a')) = 'Fornecedor sem contato ativo no portal',
            'Sem contato ativo no portal, a cobrança é recusada');
reset role;
insert into vendor_contacts(vendor_id, name, email) select vendor_id, 'Contato Cobrança Sint', 'cobranca@example.com' from assessments where id = :'a';

set role authenticated;
select t_as('0f');
select t_ok(t_errmsg(format('select remind_assessment(%L)', :'a')) like 'Somente analista ou admin%', 'Dono do negócio não cobra');
select t_as('0b', 'aal1');
select t_ok(t_errmsg(format('select remind_assessment(%L)', :'a')) like 'Somente analista ou admin%', 'Sem MFA não cobra');
select t_as('0b');
select t_ok(remind_assessment(:'a') = 1, 'Analista cobra: o lembrete vai ao contato ativo');
select t_ok(t_errmsg(format('select remind_assessment(%L)', :'a')) = 'Este fornecedor já foi cobrado hoje', 'No máximo uma cobrança por dia');
reset role;

select t_ok((select count(*) = 1 from notifications n join vendor_contacts c on c.id = n.contact_id
              where n.ref_id = :'a' and n.kind = 'prazo_proximo' and n.title like 'Lembrete: o questionário%'
                and n.dedupe_key = 'cobranca:' || :'a' || ':' || (now() at time zone 'America/Sao_Paulo')::date),
            'O lembrete chega ao contato no sino do portal');
select t_ok((select reminder_count = 1 and reminded_at is not null from assessments where id = :'a'),
            'A avaliação guarda quando e quantas vezes foi cobrada');
select t_ok((select count(*) >= 1 from audit_log where entity = 'assessments' and entity_id = :'a'
              and (after->>'reminder_count')::int = 1 and actor_id = '00000000-0000-0000-0000-00000000000b'),
            'A cobrança fica na trilha com quem cobrou');

-- Ontem no dia de São Paulo (a função compara com esse dia). current_date do CI está em UTC e,
-- entre 0h e 3h UTC, "ontem" em UTC ainda é hoje em São Paulo: o teste falhava nessa janela.
update assessments set reminded_at = now() - interval '2 days', due_date = (now() at time zone 'America/Sao_Paulo')::date - 1 where id = :'a';
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format('select remind_assessment(%L)', :'a')) like 'Prazo vencido%', 'Vencido pede prorrogar antes de cobrar');
reset role;
update assessments set status = 'em_revisao', due_date = current_date + 5 where id = :'a';
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format('select remind_assessment(%L)', :'a')) like 'Só dá para cobrar%', 'Questionário que voltou para a equipe não é cobrado');
reset role;
select t_ok(not has_function_privilege('anon', 'public.remind_assessment(uuid)', 'execute'), 'Anônimo não chama a função');
