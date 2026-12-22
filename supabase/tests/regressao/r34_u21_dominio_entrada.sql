-- Fatia U2.1 (migração 062): Tier 1 cuja Privacidade só tem a TP-PRI-03 (pergunta de entrada).
-- Achado da carga da demo em 21/12/2026: entrada "Não" com N/A aceito deixava a avaliação "inconclusiva"
-- (domínio crítico sem nota, 056), e só cabia vetado. Agora esse N/A é "não se aplica" confirmado.
\set ON_ERROR_STOP 1
select t_vendor_t1();
-- Software on-premise, só ISO 27001: a TP-PRI-03 entra por ser bloqueio (054) e é a única pergunta de Privacidade.
select t_as('0b');
select create_questionnaire('Q onprem', (select array_agg(id) from frameworks where code = 'ISO27001'), 1, 'on_premise',
                            (select id from vendors where name = 'Vend T1 Ltda')) as q \gset
insert into assessments(questionnaire_id, vendor_id, contact_name, contact_email, due_date)
select :'q', id, 'Contato Sint', 'c@example.com', current_date + 10 from vendors where name = 'Vend T1 Ltda' returning id as a \gset
reset role;
select t_ok((select count(*) from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
              where a.id = :'a' and i.domain = 'privacidade') = 1
            and exists (select 1 from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
                         where a.id = :'a' and i.code = 'TP-PRI-03' and i.gate_question is not null),
            'U2.1: cenário com Privacidade só na TP-PRI-03, com pergunta de entrada');
select t_fill(:'a','sim');
update assessment_answers x set answer = 'na', gate_answer = 'nao', na_justification = 'Pergunta de entrada respondida "Não": sint', evidence_note = null
  from assessments a, questionnaire_items i
 where x.assessment_id = :'a' and a.id = x.assessment_id and i.questionnaire_id = a.questionnaire_id and i.position = x.position and i.code = 'TP-PRI-03';
select t_review(:'a','comprova');
select position as p from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'a' and i.code = 'TP-PRI-03' \gset
select t_as('0b');

-- Sem parecer: segue pendente (o N/A do bloqueio pede parecer).
select t_ok((select verdict from t_sc(:'a')) <> 'aprovado', 'U2.1: sem parecer no N/A da entrada não aprova');
-- Aceito: não fica inconclusivo; tudo Sim comprova = aprovado.
select review_answer(:'a', :p, 'na_aceito', null);
select t_ok((select verdict from t_sc(:'a')) = 'aprovado', 'U2.1: N/A aceito da entrada não deixa o Tier 1 inconclusivo');
select t_ok((select (scorecard_compute(:'a') -> 'scoring_coverage' ->> 'pct')::int) = 100,
            'U2.1: N/A aceito da entrada sai do total da cobertura');
-- Recusado: veta (bloqueio), como na 061.
select review_answer(:'a', :p, 'na_recusado', 'Suporte fora do Brasil: ha transferencia (sint)');
select t_ok((select verdict from t_sc(:'a')) = 'vetado', 'U2.1: N/A recusado da entrada continua vetando');

-- N/A comum (sem pergunta de entrada) num domínio crítico segue a 056: conta contra a cobertura e,
-- se for a única resposta do domínio crítico no Tier 1, deixa inconclusivo.
select t_as('0b');
select create_questionnaire('Q onprem', (select array_agg(id) from frameworks where code = 'ISO27001'), 1, 'on_premise',
                            (select id from vendors where name = 'Vend T1 Ltda')) as q \gset
insert into assessments(questionnaire_id, vendor_id, contact_name, contact_email, due_date)
select :'q', id, 'Contato Sint', 'c@example.com', current_date + 10 from vendors where name = 'Vend T1 Ltda' returning id as b \gset
reset role;
alter table assessment_answers disable trigger assessment_answers_na_guard;
select t_fill(:'b','sim');
update assessment_answers x set answer = 'na', gate_answer = null, evidence_note = null
  from assessments a, questionnaire_items i
 where x.assessment_id = :'b' and a.id = x.assessment_id and i.questionnaire_id = a.questionnaire_id and i.position = x.position and i.code = 'TP-PRI-03';
alter table assessment_answers enable trigger assessment_answers_na_guard;
select t_review(:'b','comprova');
select position as pb from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'b' and i.code = 'TP-PRI-03' \gset
select t_as('0b');
select review_answer(:'b', :pb, 'na_aceito', null);
select t_ok((select verdict from t_sc(:'b')) in ('vetado', 'inconclusivo'), 'U2.1: N/A sem entrada não ganha a saída da 062');
