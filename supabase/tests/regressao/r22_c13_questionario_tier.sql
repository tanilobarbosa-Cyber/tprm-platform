-- pendente: C1.3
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
