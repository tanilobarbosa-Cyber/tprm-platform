-- Corrigido na C1.3 (migração 054).
-- U2 (revisão C2; auditoria 3.4): o questionário segue o tier do fornecedor e sempre traz os bloqueios
-- aplicáveis. Casos S03, S07 e S08.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001']) as a3 \gset
select t_ok(exists (select 1 from questionnaire_items i join assessments a on a.questionnaire_id=i.questionnaire_id where a.id=:'a3' and i.code='TP-INC-02'),
            'S03: questionário só com ISO 27001 para Tier 1 precisa trazer o bloqueio TP-INC-02');
select t_ok(t_err($q$select t_mk('Vend T1 Ltda',3,array['ISO27001','LGPD'])$q$), 'S07: questionário de Tier 3 não pode ser usado para fornecedor Tier 1');
select t_mk('Vend T1 Ltda',1,array['CIS']) as a8 \gset
select t_ok((select count(*) from questionnaire_items i join assessments a on a.questionnaire_id=i.questionnaire_id
              where a.id=:'a8' and i.code in ('TP-INC-02','TP-CRI-02','TP-PRI-03')) = 3, 'S08: só CIS precisa trazer os 3 bloqueios aplicáveis');
-- S07b: questionário genérico (sem fornecedor) de Tier 3 também não serve para Tier 1.
select t_as('0b');
select create_questionnaire('Q generico t3', (select array_agg(id) from frameworks where code = 'ISO27001'), 3, null, null) as qg3 \gset
select t_ok(t_err(format($q$insert into assessments(questionnaire_id, vendor_id, contact_name, contact_email, due_date)
  values (%L, (select id from vendors where name='Vend T1 Ltda'), 'Contato Sint', 'c@example.com', current_date+10)$q$, :'qg3')),
  'S07b: questionário genérico de Tier 3 recusado para fornecedor Tier 1');
-- Positivos: Tier 1 com questionário Tier 1 (ou sem tier) segue funcionando, com os bloqueios no fim.
select t_ok(not t_err($q$select t_mk('Vend T1 Ltda',null,array['ISO27001'])$q$), 'questionário sem tier (tudo) serve para Tier 1');
-- Bloqueio fora do questionário (questionário antigo, montado antes da 054) = não avaliado e vetado.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a9 \gset
delete from questionnaire_items i using assessments a where a.id = :'a9' and i.questionnaire_id = a.questionnaire_id and i.code = 'TP-INC-02';
select t_fill(:'a9','sim'); select t_review(:'a9','comprova');
select t_ok((select verdict from t_sc(:'a9')) = 'vetado', 'S03b: bloqueio ausente do questionário antigo veta (não avaliado)');
select t_ok(exists (select 1 from jsonb_array_elements((select blockers from t_sc(:'a9'))) b where b->>'code' = 'TP-INC-02' and (b->>'missing')::boolean),
            'S03b: o bloqueio aparece como não avaliado');
