-- UX-14b (migração 081; nota por pergunta na 082): pedido de complemento por pergunta, com as outras respostas travadas no banco,
-- e sino que separa "visto" (abrir o painel) de "lido" (clicar no aviso). Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001']) as a \gset
select t_fill(:'a','nao');
update assessment_answers x set gate_answer = 'sim' from assessments a join questionnaire_items i on i.questionnaire_id = a.questionnaire_id
 where a.id = x.assessment_id and i.position = x.position and x.assessment_id = :'a' and i.gate_question is not null;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000098','c98@example.com');
begin;
select private.op_set('app.vendor_link', 'on');
insert into vendor_contacts(vendor_id, name, email) select vendor_id, 'Contato Sint', 'c98@example.com' from assessments where id = :'a';
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000098' where email = 'c98@example.com';
select private.op_set('app.vendor_link', 'off');
commit;

-- Quem pode pedir, e o que é recusado.
set role authenticated; select t_as('0f');
select t_ok(t_errmsg(format('select request_complement(%L, %L::jsonb)', :'a', '{"2":"Pedido sintético de complemento"}')) like 'Somente analista%',
            'Dono do negócio não pede complemento');
select t_as('0b');
select t_ok(t_errmsg(format('select request_complement(%L, %L::jsonb)', :'a', '{"2":"curto"}')) like 'Pergunta 2: diga o que falta%',
            'Nota com menos de 10 caracteres é recusada e diz a pergunta (082)');
select t_ok(t_errmsg(format('select request_complement(%L, %L::jsonb)', :'a', '{}')) like 'Marque pelo menos%',
            'Pedido sem pergunta é recusado');
select t_ok(t_errmsg(format('select request_complement(%L, %L::jsonb)', :'a', '{"998":"Pedido sintético de complemento"}')) like 'Pergunta inexistente%',
            'Pergunta que não existe no questionário é recusada');
select t_ok(t_errmsg(format('select request_complement(%L, %L::jsonb, current_date + 90)', :'a', '{"2":"Pedido sintético de complemento"}')) like 'Novo prazo%',
            'Prazo além de 60 dias é recusado');
select request_complement(:'a', '{"3":"  O arquivo não diz em que país ficam os dados (sintético).  ", "2":"Falta a data da última revisão (sintético)."}'::jsonb) as k \gset
reset role;

select t_ok((select positions = '{2,3}' and status = 'aberto' and requested_role = 'analyst'
                    and reason = 'P2: Falta a data da última revisão (sintético). · P3: O arquivo não diz em que país ficam os dados (sintético).'
                    and position_notes->>'3' = 'O arquivo não diz em que país ficam os dados (sintético).'
                    and before_answers ? '2' and before_answers ? '3' and not before_answers ? '1'
               from assessment_complements where id = :'k'),
            'Pedido grava perguntas das notas, nota sem espaços nas pontas, motivo montado das notas, papel e foto das respostas');
select t_ok((select status = 'em_andamento' and submitted_at is null and due_date >= current_date + 7 from assessments where id = :'a'),
            'Avaliação reabre para o fornecedor com prazo de pelo menos 7 dias');
select t_ok((select count(*) from notifications where ref_id = :'a' and kind = 'questionario_devolvido'
               and title = 'Complemento pedido em 2 perguntas' and body like 'Pedido: P2: Falta a data%') >= 1,
            'Fornecedor recebe o aviso com o número de perguntas e o pedido');
select t_ok((select count(*) from audit_log where entity = 'assessment_complements' and entity_id = :'k' and action = 'INSERT') = 1,
            'O pedido fica na trilha de auditoria');

-- Fornecedor: o pedido aparece no questionário; só as perguntas pedidas mudam.
set role authenticated; select t_as('98');
select t_ok((vendor_assessment_open(:'a')->'complement'->'positions') = '[2, 3]'::jsonb
            and (vendor_assessment_open(:'a')->'complement'->'position_notes'->>'2') = 'Falta a data da última revisão (sintético).',
            'O portal recebe as perguntas do pedido e a nota de cada uma');
select t_ok((select (q->'complement_positions') = '[2, 3]'::jsonb and (q->>'returned')::boolean
               from jsonb_array_elements(vendor_dashboard()->'questionnaires') q where q->>'id' = :'a'),
            'O Início do portal mostra o complemento pedido e o questionário devolvido (083)');
select t_ok(t_errmsg(format('select vendor_assessment_save(%L, 1, %L, null, null, null)', :'a', 'nao')) like 'Esta resposta está travada%',
            'Pergunta fora do pedido não muda (trava no banco)');
select t_ok(t_errmsg($$select vendor_set_integration('sim')$$) like 'Esta resposta está travada%',
            'A resposta de integração fica travada durante o complemento');
select t_ok(t_errmsg(format('select vendor_complement_note(%L, 1, %L)', :'a', 'mensagem sintética')) like 'Não há pedido%',
            'Mensagem para o analista só nas perguntas pedidas');
select t_ok(t_errmsg(format('select vendor_assessment_submit(%L)', :'a')) like 'Falta complementar a(s) pergunta(s) 2, 3%',
            'Enviar sem complementar nada é recusado e diz quais perguntas faltam');
-- Salvar a mesma resposta não conta como complemento.
select vendor_assessment_save(:'a', 2, 'nao', null, 'evidencia sint', 'nao se aplica ao servico sint');
select t_ok(t_errmsg(format('select vendor_assessment_save(%L, 2, %L, %L, %L, %L)', :'a', 'nao', 'Plano: corrigir em 30 dias', 'evidencia sint', 'nao se aplica ao servico sint')) is null,
            'Pergunta pedida aceita a resposta nova');
select vendor_complement_note(:'a', 3, 'curta');
select t_ok(t_errmsg(format('select vendor_assessment_submit(%L)', :'a')) like 'Falta complementar a(s) pergunta(s) 3:%',
            'Mensagem com menos de 10 caracteres não conta como complemento');
select vendor_complement_note(:'a', 3, 'A lista nova tem o país de cada suboperador (sintético).');
select vendor_assessment_submit(:'a');
reset role;
select t_ok((select status = 'respondido' and closed_at is not null and vendor_notes->>'3' like 'A lista nova%'
               from assessment_complements where id = :'k'),
            'Ao enviar, o pedido fecha como respondido e guarda a mensagem');
select t_ok((select status = 'respondido' from assessments where id = :'a'), 'A avaliação volta para o analista');
select t_ok(t_errmsg(format($$update assessment_complements set reason = 'motivo trocado sint' where id = %L$$, :'k')) like 'Pedido de complemento já fechado%',
            'Pedido fechado não pode ser reescrito');
select t_ok(t_errmsg(format($$delete from assessment_complements where id = %L$$, :'k')) like 'Pedido de complemento não pode ser apagado%',
            'Pedido não pode ser apagado');
select t_ok(t_errmsg(format('insert into assessment_answers(assessment_id, position, answer) values (%L, 1, %L) on conflict (assessment_id, position) do update set answer = excluded.answer', :'a', 'sim')) is null,
            'Sem pedido aberto, a trava sai');

-- Cancelar com pedido aberto fecha o pedido como cancelado.
set role authenticated; select t_as('0b');
select request_complement(:'a', '{"4":"Segundo pedido sintético de complemento"}'::jsonb) as k2 \gset
select t_ok(t_errmsg(format('select request_complement(%L, %L::jsonb)', :'a', '{"5":"Terceiro pedido sintético"}')) like 'Esta avaliação não está no status certo%',
            'Não abre um segundo pedido com o questionário já em andamento');
reset role;
select t_ok(t_errmsg(format($$update assessment_complements set position_notes = '{"4":"nota trocada sintética"}' where id = %L$$, :'k2')) like 'Pedido de complemento não pode ser alterado%',
            'A nota da pergunta não muda depois do pedido (082)');
select t_ok(t_errmsg(format('insert into answer_evidence_files(assessment_id, position, vendor_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by) select %L, 1, vendor_id, %L, %L, %L, 10, repeat(%L, 64), %L from assessments where id = %L',
              :'a', 'q/x/1/y.pdf', 'x.pdf', 'application/pdf', 'a', '00000000-0000-0000-0000-000000000098', :'a')) like 'Esta resposta está travada%',
            'Arquivo em pergunta fora do pedido também é recusado');
select t_ok(answer_file_limit(:'a', 4) = 6 and answer_file_limit(:'a', 1) = 3, 'Pergunta pedida aceita 3 arquivos a mais');
update assessments set status = 'cancelado', closed_at = now(), status_reason = 'Cancelada no teste sintético' where id = :'a';
select t_ok((select status = 'cancelado' from assessment_complements where id = :'k2'), 'Cancelar a avaliação fecha o pedido como cancelado');

-- Sino: abrir o painel zera o número, mas o aviso segue não lido até o clique.
set role authenticated; select t_as('98');
select t_ok((my_notifications()->>'new')::int >= 1, 'Antes de abrir o sino, há aviso novo');
select t_ok(mark_notifications_seen() >= 1, 'Abrir o sino marca os avisos como vistos');
select t_ok((my_notifications()->>'new')::int = 0 and (my_notifications()->>'unread')::int >= 1,
            'Depois de abrir, o número zera e os avisos seguem não lidos');
reset role;
select t_ok((select count(*) from notifications where ref_id = :'a' and kind = 'questionario_devolvido' and read_at is not null) = 0,
            'Ver o painel não conta como "abriu o aviso" na tela da avaliação');
select t_ok(not has_function_privilege('anon', 'public.request_complement(uuid, jsonb, date)', 'execute')
            and to_regprocedure('public.request_complement(uuid, int[], text, date)') is null
            and not has_function_privilege('anon', 'public.vendor_complement_note(uuid, int, text)', 'execute')
            and not has_function_privilege('anon', 'public.mark_notifications_seen()', 'execute'),
            'Anônimo não chama as funções novas');
