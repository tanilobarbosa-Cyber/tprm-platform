-- Fatia U2 (migração 061): pergunta de entrada (condicional) e detalhe em texto.
-- Teste de 19/12/2026: a 32 ("Se houver transferência...") não tinha resposta certa para quem não transfere,
-- e a 11 ("Em quais países...") só oferecia Sim/Parcial/Não/N/A. Decisão do Tanilo em 21/12: "Não" na
-- pergunta de entrada vira N/A, e o N/A do bloqueio continua pedindo parecer do analista.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select position as ppri from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'a' and i.code = 'TP-PRI-03' \gset
select position as pdad from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'a' and i.code = 'TP-DAD-02' \gset
select position as pinc from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'a' and i.code = 'TP-INC-02' \gset

-- O item copia do controle a pergunta de entrada e o rótulo do detalhe.
select t_ok((select gate_question is not null and detail_label is not null from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
             where a.id = :'a' and i.position = :ppri), 'U2: TP-PRI-03 tem pergunta de entrada no questionário');
select t_ok((select gate_question is null and detail_label is not null from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
             where a.id = :'a' and i.position = :pdad), 'U2: TP-DAD-02 pede detalhe, sem pergunta de entrada');
select t_ok((select question from controls where code = 'TP-PRI-03') not like 'Se houver%', 'U2: a 32 não começa mais com "Se houver"');

-- Contato do fornecedor com login.
select t_as('0b');
select send_assessment(:'a') as tok \gset
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000099','c@example.com');
begin; -- 063: marca de operação vale só na transação e só o dono grava
select private.op_set('app.vendor_link', 'on');
insert into vendor_contacts(vendor_id, name, email) select vendor_id, 'Contato Sint', 'c@example.com' from assessments where id = :'a';
update vendor_contacts set user_id = '00000000-0000-0000-0000-000000000099' where email = 'c@example.com';
select private.op_set('app.vendor_link', 'off');
commit;
set role authenticated;
select t_as('99');

select t_ok((select (x->>'gate_question') is not null from jsonb_array_elements(vendor_assessment_open(:'a')->'items') x where (x->>'position')::int = :ppri),
            'U2: o portal mostra a pergunta de entrada');
-- Sem responder a entrada, não grava.
select t_ok(t_err(format('select vendor_assessment_save(%L, %s, %L, null, %L, null)', :'a', :ppri, 'sim', 'clausulas padrao')),
            'U2: item com entrada exige Sim ou Não na entrada');
-- Entrada "Sim" com N/A é recusada.
select t_ok(t_err(format('select vendor_assessment_save(%L, %s, %L, null, null, %L, %L)', :'a', :ppri, 'na', 'justificativa longa sint', 'sim')),
            'U2: entrada Sim não aceita N/A');
-- Entrada "Não": vira N/A com justificativa automática, mesmo sendo bloqueio.
select t_ok(not t_err(format('select vendor_assessment_save(%L, %s, %L, null, %L, null, %L, %L)', :'a', :ppri, 'sim', 'ignorado', 'nao', 'ignorado')),
            'U2: entrada Não grava (bloqueio com pergunta de entrada)');
reset role;
select t_ok((select answer = 'na' and gate_answer = 'nao' and evidence_note is null and detail is null and na_justification like 'Pergunta de entrada respondida%'
             from assessment_answers where assessment_id = :'a' and position = :ppri), 'U2: entrada Não grava N/A com justificativa automática');
-- Bloqueio sem pergunta de entrada continua sem N/A (053).
set role authenticated;
select t_as('99');
select t_ok(t_err(format('select vendor_assessment_save(%L, %s, %L, null, null, %L, %L)', :'a', :pinc, 'na', 'justificativa longa sint', 'nao')),
            'U2: bloqueio sem pergunta de entrada segue sem N/A, mesmo mandando "nao" na entrada');
-- Detalhe: gravado só onde o controle pede.
select vendor_assessment_save(:'a', :pdad, 'sim', null, 'lista de regioes', null, null, 'Brasil (sa-east-1) e EUA (suporte)');
select vendor_assessment_save(:'a', :pinc, 'sim', null, 'plano de incidentes', null, null, 'texto que nao cabe aqui');
reset role;
select t_ok((select detail from assessment_answers where assessment_id = :'a' and position = :pdad) like 'Brasil%', 'U2: detalhe gravado onde o controle pede');
select t_ok((select detail from assessment_answers where assessment_id = :'a' and position = :pinc) is null, 'U2: detalhe ignorado onde o controle não pede');
-- Trilha com a pessoa.
select t_ok((select actor_id from audit_log where entity = 'assessment_answers' and entity_id = :'a' order by at desc, id desc limit 1)
            = '00000000-0000-0000-0000-000000000099', 'U2: trilha registra quem respondeu');

-- Envio: detalhe e entrada são conferidos (como dono, simulando o restante das respostas).
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b \gset
alter table assessment_answers disable trigger assessment_answers_na_guard;
select t_fill(:'b','nao');
alter table assessment_answers enable trigger assessment_answers_na_guard;
update assessments set status = 'em_andamento' where id = :'b';
select t_ok(t_err(format('select assessment_submit_check(%L)', :'b')), 'U2: envio recusa item com entrada sem resposta na entrada');
update assessment_answers x set gate_answer = 'sim' from assessments a, questionnaire_items i
 where x.assessment_id = :'b' and a.id = x.assessment_id and i.questionnaire_id = a.questionnaire_id and i.position = x.position and i.gate_question is not null;
select t_ok(not t_err(format('select assessment_submit_check(%L)', :'b')), 'U2: tudo Não com entrada respondida passa na conferência');
update assessment_answers x set answer = 'sim' from assessments a, questionnaire_items i
 where x.assessment_id = :'b' and a.id = x.assessment_id and i.questionnaire_id = a.questionnaire_id and i.position = x.position and i.code = 'TP-DAD-02';
select t_ok(position($$detalhe pedido$$ in coalesce(t_errmsg(format('select assessment_submit_check(%L)', :'b')), '')) > 0,
            'U2: Sim sem o detalhe pedido é recusado no envio');

-- Parecer: N/A da entrada em bloqueio pede parecer; recusado veta, aceito não veta por ele.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as c \gset
select t_fill(:'c','sim');
update assessment_answers x set answer = 'na', gate_answer = 'nao', na_justification = 'Pergunta de entrada respondida "Não": sint', evidence_note = null
  from assessments a, questionnaire_items i
 where x.assessment_id = :'c' and a.id = x.assessment_id and i.questionnaire_id = a.questionnaire_id and i.position = x.position and i.code = 'TP-PRI-03';
select t_review(:'c','comprova');
select position as cpri from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'c' and i.code = 'TP-PRI-03' \gset
select t_as('0b');
select t_ok(t_err(format('select review_assessment(%L,%L)', :'c', 'concluir')), 'U2: N/A da entrada em bloqueio sem parecer segura a conclusão');
select review_answer(:'c', :cpri, 'na_recusado', 'Fornecedor usa suporte fora do Brasil: ha transferencia');
select t_ok((select verdict from t_sc(:'c')) = 'vetado', 'U2: N/A recusado na entrada do bloqueio veta');
select review_answer(:'c', :cpri, 'na_aceito', null);
select t_ok((select count(*) from jsonb_array_elements((select blockers from t_sc(:'c'))) b where b->>'code' = 'TP-PRI-03') = 0,
            'U2: N/A aceito na entrada não aciona o bloqueio');
