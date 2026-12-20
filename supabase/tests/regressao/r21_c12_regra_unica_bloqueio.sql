-- U1 e U3 (revisão C1, A1; auditoria 2.2 e 3.5), corrigido na C1.2 (migração 053): N/A, Parcial e evidência
-- fraca em controle de bloqueio não passam; bloqueio não aceita N/A; concluir exige parecer.
-- Casos S12, S13, S14, D01 e novos (N/A com parecer, confiança, obrigatório, portal). S15 foi para a C1.4.
\set ON_ERROR_STOP 1
select t_vendor_t1();

-- S12: N/A em bloqueio é recusado na gravação (portal, login e API passam pelo mesmo gatilho).
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b2 \gset
select t_ok(t_err(format($q$select t_fill(%L,'sim','{"TP-INC-02":"na"}')$q$, :'b2')), 'S12: bloqueio não aceita N/A');
-- S12 (dado antigo, gravado antes da trava): N/A nos 3 bloqueios veta.
alter table assessment_answers disable trigger assessment_answers_na_guard;
select t_fill(:'b2','sim','{"TP-INC-02":"na","TP-CRI-02":"na","TP-PRI-03":"na"}');
alter table assessment_answers enable trigger assessment_answers_na_guard;
select t_review(:'b2','comprova');
select t_ok((select verdict from t_sc(:'b2')) = 'vetado', 'S12: N/A antigo nos 3 controles de bloqueio não pode aprovar');

-- S13: Parcial em bloqueio veta.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b3 \gset
select t_fill(:'b3','sim','{"TP-INC-02":"parcial","TP-CRI-02":"parcial","TP-PRI-03":"parcial"}'); select t_review(:'b3','comprova');
select t_ok((select verdict from t_sc(:'b3')) = 'vetado', 'S13: Parcial nos controles de bloqueio deve vetar');
select t_ok((select count(*) from jsonb_array_elements((select blockers from t_sc(:'b3')))) = 3, 'S13: os 3 bloqueios aparecem');

-- S14: evidência insuficiente em bloqueio veta; só declarada não aprova (confiança).
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b4 \gset
select t_fill(:'b4','sim'); select t_review(:'b4','comprova','{"TP-INC-02":"insuficiente","TP-CRI-02":"insuficiente","TP-PRI-03":"so_declara"}');
select t_ok((select verdict from t_sc(:'b4')) <> 'aprovado', 'S14: bloqueio com evidência insuficiente ou só declarada não pode aprovar');
select t_ok((select verdict from t_sc(:'b4')) = 'vetado', 'S14: evidência insuficiente em bloqueio veta');

-- Confiança baixa limita a condicional B: tudo Sim e ainda sem parecer (nota 100, nada comprovado).
-- (Até a C1.4 o caso era "tudo só declarado"; com o desconto da 056 esse cenário já cai pela nota.)
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as c1 \gset
select t_fill(:'c1','sim');
select t_ok((select verdict from t_sc(:'c1')) = 'condicional_b', 'C12: tudo Sim sem evidência comprovada fica em condicional B (confiança baixa)');
select t_ok((select final from t_sc(:'c1')) >= 86, 'C12: a nota continua alta; quem limita é a confiança');
-- C1.4: tudo Sim só declarado vale o desconto (50) e não aprova.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as c2 \gset
select t_fill(:'c2','sim'); select t_review(:'c2','so_declara');
select t_ok((select verdict from t_sc(:'c2')) <> 'aprovado', 'C14: tudo Sim só declarado não aprova');

-- N/A em controle comum: aceito some da nota; recusado vale Não.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as n1 \gset
select t_fill(:'n1','sim','{"TP-GOV-01":"na"}'); select t_review(:'n1','comprova');
select position as pna from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'n1' and i.code = 'TP-GOV-01' \gset
select t_as('0b');
select t_ok(t_err(format($q$select review_answer(%L,%s,'comprova','x')$q$, :'n1', :pna)), 'N/A não recebe parecer de evidência');
select t_ok(t_err(format($q$select review_answer(%L,%s,'na_recusado','curto')$q$, :'n1', :pna)), 'N/A recusado exige motivo');
select review_answer(:'n1', :pna, 'na_recusado', 'N/A sem fundamento: o servico tem governanca aplicavel');
select t_ok((select (g->>'score')::int from jsonb_array_elements(scorecard_compute(:'n1')->'gaps') g where g->>'code' = 'TP-GOV-01') = 0,
            'N/A recusado vale Não na nota');

-- D01: concluir sem parecer é recusado (Tier 1: todo Sim/Parcial/N/A precisa de parecer).
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as d1 \gset
select t_fill(:'d1','sim');
select t_as('0b');
select t_ok(t_err(format('select review_assessment(%L,%L)', :'d1', 'concluir')), 'D01: concluir sem nenhum parecer de evidência deve ser recusado');
-- Positivo: com todos os pareceres, conclui.
select t_review(:'d1','comprova');
select t_as('0b');
select t_ok(not t_err(format('select review_assessment(%L,%L)', :'d1', 'concluir')), 'D01: com todos os pareceres, conclui');
-- N/A sem parecer também segura a conclusão no Tier 1.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as d2 \gset
select t_fill(:'d2','sim','{"TP-GOV-01":"na"}'); select t_review(:'d2','comprova');
select t_as('0b');
select t_ok(t_err(format('select review_assessment(%L,%L)', :'d2', 'concluir')), 'D01b: N/A sem parecer segura a conclusão no Tier 1');

-- Portal: o item de bloqueio chega sem a opção N/A.
select t_ok((select count(*) from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
              where a.id = :'d2' and i.code in ('TP-INC-02','TP-CRI-02','TP-PRI-03') and item_accepts_na(a.id, i.position)) = 0,
            'Portal: bloqueio sem a opção N/A');
select t_ok((select bool_and(item_accepts_na(a.id, i.position)) from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
              where a.id = :'d2' and i.code = 'TP-GOV-01'), 'Portal: controle comum segue aceitando N/A');
