-- Migração 110: vencido em aberto conta, denominadores certos, aceite sem alçada e medida diária
-- (itens 9, 10, 11 e 97). Só dados sintéticos.
\set ON_ERROR_STOP 1
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset
select t_vendor_t1();
select id as v from vendors where name = 'Vend T1 Ltda' \gset
create function t_ind(p text, out value numeric, out denominator numeric, out critical_value numeric) language sql as
  $$ select value, denominator, critical_value from _tprm_risk_indicator_values_base(false) where code = p $$;

-- 1. TPRM-06: só críticos e altos dos dois lados da conta (10)
set session_replication_role = replica;
delete from findings; delete from remediation_actions; delete from vendor_decisions; delete from risk_acceptances;
insert into findings(id, vendor_id, title, severity, origin, status, due_date) values
  ('00000000-0000-0000-0085-000000000001', :'v', 'Achado alto vencido', 'alto', 'manual', 'aberto', :'hoje'::date - 5),
  ('00000000-0000-0000-0085-000000000002', :'v', 'Achado crítico em dia', 'critico', 'manual', 'aberto', :'hoje'::date + 5),
  ('00000000-0000-0000-0085-000000000003', :'v', 'Achado baixo em dia', 'baixo', 'manual', 'aberto', :'hoje'::date + 50),
  ('00000000-0000-0000-0085-000000000004', :'v', 'Achado médio vencido', 'medio', 'manual', 'aberto', :'hoje'::date - 5);
set session_replication_role = origin;
select t_ok((select value = 1 and denominator = 2 and critical_value = 0 from t_ind('TPRM-06')), 'TPRM-06: 1 vencido de 2 críticos e altos');

-- 2. RISK-02: a ação vencida e aberta conta como fora do prazo (9)
set session_replication_role = replica;
insert into remediation_actions(id, vendor_id, finding_id, title, owner_party, status, due_date, validated_at) values
  ('00000000-0000-0000-0085-0000000000a1', :'v', '00000000-0000-0000-0085-000000000001', 'Concluída no prazo', 'interno', 'concluida', :'hoje'::date, now()),
  ('00000000-0000-0000-0085-0000000000a2', :'v', '00000000-0000-0000-0085-000000000001', 'Vencida em aberto', 'interno', 'em_andamento', :'hoje'::date - 3, null),
  ('00000000-0000-0000-0085-0000000000a3', :'v', '00000000-0000-0000-0085-000000000001', 'Vencida em análise', 'interno', 'aguardando_validacao', :'hoje'::date - 1, null),
  ('00000000-0000-0000-0085-0000000000a4', :'v', '00000000-0000-0000-0085-000000000001', 'Aberta em dia', 'interno', 'aberta', :'hoje'::date, null),
  ('00000000-0000-0000-0085-0000000000a5', :'v', '00000000-0000-0000-0085-000000000001', 'Cancelada vencida', 'interno', 'cancelada', :'hoje'::date - 9, null);
set session_replication_role = origin;
select t_ok((select value = 1 and denominator = 3 from t_ind('RISK-02')), 'RISK-02: 1 no prazo de 3');

-- 3. TPRM-10: decisão pendente ou recusada não conta; vale a data em que entrou em vigor (10)
set session_replication_role = replica;
insert into assessments(id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, created_at)
select id, gen_random_uuid(), :'v', 'Contato r85', 'r85@example.com', :'hoje'::date, 'concluido', now() - interval '20 days'
  from unnest(array['00000000-0000-0000-0085-0000000000b1', '00000000-0000-0000-0085-0000000000b2', '00000000-0000-0000-0085-0000000000b3']::uuid[]) id;
insert into vendor_decisions(vendor_id, assessment_id, snapshot, computed_verdict, verdict, justification, status, decided_by, decided_at, approved_at) values
  (:'v', '00000000-0000-0000-0085-0000000000b1', '{}', 'aprovado', 'aprovado', 'Decisão sintética r85', 'vigente', '00000000-0000-0000-0000-00000000000b', now() - interval '15 days', now() - interval '10 days'),
  (:'v', '00000000-0000-0000-0085-0000000000b2', '{}', 'aprovado', 'aprovado', 'Decisão sintética r85', 'pendente', '00000000-0000-0000-0000-00000000000b', now(), null),
  (:'v', '00000000-0000-0000-0085-0000000000b3', '{}', 'aprovado', 'aprovado', 'Decisão sintética r85', 'recusada', '00000000-0000-0000-0000-00000000000b', now(), null);
set session_replication_role = origin;
select t_ok((select value = 10 and denominator = 1 from t_ind('TPRM-10')), 'TPRM-10: 10 dias, só a decisão em vigor, até a assinatura');

-- 4. RISK-06: aceite aprovado sem alçada registrada conta (11)
set session_replication_role = replica;
insert into vendor_risks(id, code, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, status, response)
  values ('00000000-0000-0000-0085-0000000000d1', 'RISCO-9985', :'v', 'Risco r85 aceito', 'seguranca', 3, 3, 3, 3, 'aceito', 'aceitar');
insert into risk_acceptances(risk_id, justification, valid_until, status, requested_by, required_levels)
  values ('00000000-0000-0000-0085-0000000000d1', 'Aceite sintético sem alçada', :'hoje'::date + 60, 'aprovado', '00000000-0000-0000-0000-00000000000b', '{}');
set session_replication_role = origin;
select t_ok((select value = 1 and critical_value = 1 from t_ind('RISK-06')), 'RISK-06: aceite sem alçada conta como fora da alçada');

-- 5. A lista explica o número
set role authenticated; select t_as('0b');
select t_ok((select count(*) = 1 from tprm_risk_indicator_detail('TPRM-06')), 'Lista do TPRM-06 igual ao número');
select t_ok((select count(*) = 2 and count(*) filter (where note = 'Ainda aberta; venceu há 3 dias') = 1
                    and count(*) filter (where note = 'Esperando a validação; venceu há 1 dias') = 1 from tprm_risk_indicator_detail('RISK-02')), 'Lista do RISK-02 traz as vencidas em aberto');
select t_ok((select count(*) = 1 from tprm_risk_indicator_detail('TPRM-10')), 'Lista do TPRM-10 só com a decisão em vigor');
select t_ok((select note like 'Aprovado sem alçada registrada%' from tprm_risk_indicator_detail('RISK-06')), 'Lista do RISK-06 diz o motivo');
select t_ok(t_err('select private.take_indicator_snapshots()'), 'Ninguém da equipe chama a rotina direto');
reset role;

-- 6. A medida do dia sai sem ninguém abrir a tela, uma vez só (97)
select set_config('request.jwt.claims','',false), set_config('request.jwt.claim.sub','',false);
select t_ok((select count(*) = 0 from indicator_snapshots where ref_date = :'hoje'::date), 'Antes da rotina não há medida do dia');
select private.take_indicator_snapshots();
select t_ok((select count(*) = (select count(*) from indicator_targets) from indicator_snapshots where ref_date = :'hoje'::date), 'A rotina grava todos os indicadores');
select t_ok((select count(*) > 0 from indicator_area_snapshots where ref_date = :'hoje'::date) = (select count(*) > 0 from business_areas), 'E a medida por área');
select t_ok((select value = 1 and denominator = 3 and formula_version = 2 from indicator_snapshots where ref_date = :'hoje'::date and code = 'RISK-02'), 'A medida leva a versão nova da conta');
select max(id) as ult from indicator_snapshots \gset
select private.take_indicator_snapshots();
set role authenticated; select t_as('0b');
select count(*) from tprm_risk_indicators(); select count(*) from privacy_indicators();
reset role;
select t_ok((select max(id) = :'ult' from indicator_snapshots), 'Rodar de novo ou abrir a tela não muda a medida do dia');
