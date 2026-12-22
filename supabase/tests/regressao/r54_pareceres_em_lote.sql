-- UX-2 (migração 077): pareceres em lote (tudo ou nada) e lista dos pareceres que faltam,
-- a mesma que trava o "Concluir". Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001']) as a \gset
select t_fill(:'a','sim');
select position as p1 from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
 where a.id = :'a' order by position limit 1 \gset
select position as p2 from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
 where a.id = :'a' order by position offset 1 limit 1 \gset

select assessment_pending_reviews(:'a') as n0 \gset
set role authenticated; select t_as('0b');
select t_ok(cardinality(assessment_pending_review_positions(:'a')) = :n0 and :n0 > 0,
            'A lista do que falta tem o mesmo tamanho da contagem que trava o Concluir');

-- Um item inválido no lote: nada é gravado e a mensagem diz a pergunta.
select t_ok(t_errmsg(format($q$select review_answers(%L, %L::jsonb)$q$, :'a',
              json_build_array(json_build_object('position', :p1, 'verdict', 'comprova'),
                               json_build_object('position', :p2, 'verdict', 'invalido'))::text))
            like 'Pergunta ' || :p2 || ':%',
            'Lote com parecer inválido é recusado e diz a pergunta');
select t_ok((select count(*) from answer_reviews where assessment_id = :'a') = 0, 'Lote recusado não grava nenhum parecer');

select t_ok(review_answers(:'a', json_build_array(json_build_object('position', :p1, 'verdict', 'comprova'),
                                                 json_build_object('position', :p2, 'verdict', 'so_declara', 'note', 'so declarado sint'))::jsonb) = 2,
            'Lote válido grava os dois pareceres');
select t_ok(not (:p1 = any(assessment_pending_review_positions(:'a'))), 'Pergunta revisada sai da lista do que falta');
reset role;
select t_ok((select count(*) from audit_log where entity = 'answer_reviews' and after->>'assessment_id' = :'a') >= 2,
            'Cada parecer do lote vai para a trilha');

set role authenticated; select t_as('0f');
select t_ok(t_errmsg(format('select assessment_pending_review_positions(%L)', :'a')) like 'Somente analista%',
            'Dono do negócio não lê a lista de revisão');
select t_ok(t_errmsg(format($q$select review_answers(%L, %L::jsonb)$q$, :'a',
              json_build_array(json_build_object('position', :p1, 'verdict', 'comprova'))::text)) like 'Pergunta%Somente analista%',
            'Dono do negócio não grava parecer em lote');
reset role;
set role anon;
select t_ok(t_err(format('select assessment_pending_review_positions(%L)', :'a')), 'Anônimo não chama a lista');
reset role;
