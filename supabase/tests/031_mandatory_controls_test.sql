-- Manual test for migrations 030 and 031 (integração entre sistemas e controles obrigatórios).
-- Run on a THROWAWAY database (local Postgres with an auth shim) after 029 and the library,
-- never on production. Self-contained. Synthetic data only. Expected results in the comments.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000031a1'),('00000000-0000-0000-0000-0000000031c1'),
  ('00000000-0000-0000-0000-0000000031d1'),('00000000-0000-0000-0000-0000000031e1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
 ('00000000-0000-0000-0000-0000000031a1','analyst','Analista 031'),('00000000-0000-0000-0000-0000000031c1','ciso','CISO 031'),
 ('00000000-0000-0000-0000-0000000031d1','admin','Admin 031'),('00000000-0000-0000-0000-0000000031e1','committee','Comitê 031')
 on conflict do nothing;

-- ===== 030: integração entre sistemas =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031a1',false);
insert into public.vendors (id, name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, is_demo, integration_answer_analyst)
values ('31313131-0000-4000-8000-000000000001','Fornecedor Guardrail Sintético','SaaS','saas','pessoal','nenhum','media','baixo',true,'nao');
-- expected: tier 3, not provisional
select '030 nao' as caso, tier, tier_provisional, integration_effective from public.vendors where id='31313131-0000-4000-8000-000000000001';
update public.vendors set integration_answer_analyst='nao_sei' where id='31313131-0000-4000-8000-000000000001';
-- expected: tier 2 provisional (access counts as dados)
select '030 nao_sei' as caso, tier, tier_provisional, effective_access_level from public.vendors where id='31313131-0000-4000-8000-000000000001';
update public.vendors set integration_answer_analyst='sim', integration_scenarios='{api}' where id='31313131-0000-4000-8000-000000000001';
-- expected: tier 2, effective sim, access dados
select '030 sim api' as caso, tier, integration_effective, effective_access_level from public.vendors where id='31313131-0000-4000-8000-000000000001';

-- ===== 031: proposta e segregação =====
-- admin cannot propose -> ERROR
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031d1',false);
select public.propose_mandatory_control('TP-IAM-01','eliminatorio','MFA é requisito mínimo da empresa');
-- analyst proposes two
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031a1',false);
select public.propose_mandatory_control('TP-IAM-01','eliminatorio','MFA é requisito mínimo da empresa') is not null as proposto_mfa;
select public.propose_mandatory_control('TP-DAD-02','exige_aceite','Dados no Brasil por decisão de negócio', null, null, true, false) is not null as proposto_local;
-- duplicate -> ERROR
select public.propose_mandatory_control('TP-IAM-01','exige_aceite','Duplicado para testar o índice');
-- analyst cannot approve -> ERROR
select public.decide_mandatory_control((select m.id from public.mandatory_controls m join public.controls c on c.id=m.control_id where c.code='TP-IAM-01'), true, 'Aprovação indevida do analista');
-- direct write blocked by RLS (no policy) as authenticated -> ERROR or 0 rows
set role authenticated;
update public.mandatory_controls set status='aprovado';
reset role;
-- CISO approves both
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031c1',false);
select public.decide_mandatory_control(id, true, 'Aprovado pelo CISO em 08/12') from public.mandatory_controls where status='proposto';
select c.code, m.effect, m.status, m.decided_by is not null as decidido from public.mandatory_controls m join public.controls c on c.id=m.control_id order by 1;
-- "none" with approved controls -> ERROR
select public.declare_no_mandatory_controls('Nenhum controle obrigatório por enquanto');

-- ===== questionário: obrigatórios no topo, mesmo fora do tier =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031a1',false);
select public.create_questionnaire('Q 031', array(select id from public.frameworks where active limit 1), 3, 'saas',
  '31313131-0000-4000-8000-000000000001') as qid \gset
-- expected: positions 1 and 2 are TP-DAD-02 and TP-IAM-01 with effects
select position, code, mandatory_effect from public.questionnaire_items where questionnaire_id = :'qid' and position <= 3 order by position;

-- ===== status e trava da decisão =====
-- setup as the database owner (the assessments guard controls status for app users)
select set_config('request.jwt.claim.sub','',false);
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, closed_at, is_demo)
values ('31313131-0000-4000-8000-0000000000b1', :'qid', '31313131-0000-4000-8000-000000000001','Contato','c@example.com', current_date+10,'concluido', now(), true);
insert into public.assessment_answers (assessment_id, position, answer)
select '31313131-0000-4000-8000-0000000000b1', position, 'sim' from public.questionnaire_items where questionnaire_id = :'qid';
update public.assessment_answers set answer='nao' where assessment_id='31313131-0000-4000-8000-0000000000b1' and position=1;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031a1',false);
-- expected: TP-DAD-02 nao_atende, TP-IAM-01 atende (Tier 3 accepts declaration)
select item_position, code, effect, answer, result from public.mandatory_status('31313131-0000-4000-8000-0000000000b1');
-- approve -> ERROR (TP-DAD-02 não atendido)
select public.decide_vendor('31313131-0000-4000-8000-0000000000b1','aprovado','Tentativa de aprovar sem aceite');
-- open risk for acceptance
select public.open_mandatory_risk('31313131-0000-4000-8000-0000000000b1', 1::smallint) is not null as risco_aberto;
-- simulate the existing acceptance flow having accepted it
reset role;
alter table public.vendor_risks disable trigger user;
update public.vendor_risks set status='aceito' where source_ref='controle_obrigatorio:TP-DAD-02';
alter table public.vendor_risks enable trigger user;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031a1',false);
-- expected: aceito
select code, result from public.mandatory_status('31313131-0000-4000-8000-0000000000b1') where item_position=1;
-- now approve passes and the snapshot carries the mandatory controls
select public.decide_vendor('31313131-0000-4000-8000-0000000000b1','aprovado','Aprovado com aceite formal do controle obrigatório') is not null as decidido;
select jsonb_array_length(snapshot->'mandatory_controls') as obrigatorios_no_snapshot from public.vendor_decisions where assessment_id='31313131-0000-4000-8000-0000000000b1';

-- ===== eliminatório: "nao" em MFA não aprova nem com risco =====
update public.assessment_answers set answer='nao' where assessment_id='31313131-0000-4000-8000-0000000000b1' and position=2;
select code, result from public.mandatory_status('31313131-0000-4000-8000-0000000000b1') where item_position=2;
-- open risk for eliminatório -> ERROR
select public.open_mandatory_risk('31313131-0000-4000-8000-0000000000b1', 2::smallint);

-- ===== lacuna: novo controle aprovado depois da decisão =====
select public.propose_mandatory_control('TP-IAM-02','exige_aceite','MFA também para usuários do cliente');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031e1',false);
select public.decide_mandatory_control(id, true, 'Aprovado pelo comitê em 08/12') from public.mandatory_controls where status='proposto';
-- expected: one gap TP-IAM-02 for the vendor
select vendor_name, control_code, effect, due_date is not null as tem_prazo from public.mandatory_gaps();

-- ===== avaliação concluída com integração em aberto pede motivo =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031a1',false);
update public.vendors set integration_answer_analyst='nao_sei' where id='31313131-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub','',false);
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, is_demo)
values ('31313131-0000-4000-8000-0000000000b2', :'qid', '31313131-0000-4000-8000-000000000001','Contato','c@example.com', current_date+10,'em_revisao', true);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000031a1',false);
-- concluir -> ERROR (motivo)
select public.review_assessment('31313131-0000-4000-8000-0000000000b2','concluir');
select public.ack_integration_open('31313131-0000-4000-8000-0000000000b2','Fornecedor ainda confirmando com o time técnico');
select public.review_assessment('31313131-0000-4000-8000-0000000000b2','concluir');
select status, integration_open_reason is not null as motivo from public.assessments where id='31313131-0000-4000-8000-0000000000b2';
-- audit trail has the mandatory-control decisions
select count(*) >= 4 as auditado from public.audit_log where entity='mandatory_controls';
