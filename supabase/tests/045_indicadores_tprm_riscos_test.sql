-- Manual test for migration 045 (indicadores de TPRM e do núcleo de Riscos). Throwaway database
-- only, synthetic data only: migrations up to 045 (com as fichas de apetite da 025), then
--   psql -f supabase/tests/045_indicadores_tprm_riscos_test.sql
-- Each block prints the expected result right below it.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000045a1', 'admin45@example.com'),
  ('00000000-0000-0000-0000-0000000045c1', 'ciso45@example.com'),
  ('00000000-0000-0000-0000-0000000045c2', 'comite45@example.com'),
  ('00000000-0000-0000-0000-0000000045b1', 'gestor45@example.com'),
  ('00000000-0000-0000-0000-0000000045e1', 'visitante45@example.com'),
  ('00000000-0000-0000-0000-0000000045f1', 'desligado45@example.com'),
  ('00000000-0000-0000-0000-0000000045d1', 'exdono45@example.com')
on conflict do nothing;
insert into public.profiles (user_id, role, display_name, access_expires_at) values
  ('00000000-0000-0000-0000-0000000045a1', 'admin',      'Admin 045 (fictício)', null),
  ('00000000-0000-0000-0000-0000000045c1', 'ciso',       'CISO 045 (fictício)', null),
  ('00000000-0000-0000-0000-0000000045c2', 'committee',  'Comitê 045 (fictício)', null),
  ('00000000-0000-0000-0000-0000000045b1', 'risk_owner', 'Gestor A 045 (fictício)', null),
  ('00000000-0000-0000-0000-0000000045e1', 'visitante',  'Visitante 045 (fictício)', now() + interval '7 days')
on conflict (user_id) do update set role = excluded.role, is_active = true, access_expires_at = excluded.access_expires_at;
insert into public.profiles (user_id, role, display_name, is_active) values
  ('00000000-0000-0000-0000-0000000045f1', 'admin',      'Admin desligado 045 (fictício)', false)
on conflict (user_id) do update set is_active = false;
-- Ex-dono: ativo agora, desligado depois de receber o risco R4.
insert into public.profiles (user_id, role, display_name) values
  ('00000000-0000-0000-0000-0000000045d1', 'risk_owner', 'Ex-dono 045 (fictício)')
on conflict (user_id) do update set is_active = true;
insert into public.business_areas (id, name, manager_id) values
  ('45000000-0000-4000-8000-0000000000a1', 'Área A sintética 045', '00000000-0000-0000-0000-0000000045b1'),
  ('45000000-0000-4000-8000-0000000000a2', 'Área B sintética 045', null)
on conflict (id) do nothing;

-- F1 crítico da área A, dono válido, sem alternativa e sem plano de saída, reavaliação vencida.
-- F2 crítico da área B, sem dono. F3 comum da área A, reavaliação em dia. F4 em offboarding (B)
-- com risco aberto há 40 dias. F5 encerrado (B) com risco aberto (sentinela).
insert into public.vendors (id, name, service_category, status, next_review_at, area_id, business_owner_id, is_demo) values
  ('45000000-0000-4000-8000-0000000000f1', 'Nuvem Crítica 045',   'SaaS', 'ativo', current_date - 10, '45000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-0000000045b1', true),
  ('45000000-0000-4000-8000-0000000000f2', 'Folha Crítica 045',   'SaaS', 'ativo', current_date + 30, '45000000-0000-4000-8000-0000000000a2', null, true),
  ('45000000-0000-4000-8000-0000000000f3', 'Papelaria 045',       'SaaS', 'ativo', current_date + 60, '45000000-0000-4000-8000-0000000000a1', null, true),
  ('45000000-0000-4000-8000-0000000000f4', 'Saindo 045',          'SaaS', 'ativo', null,              '45000000-0000-4000-8000-0000000000a2', null, true),
  ('45000000-0000-4000-8000-0000000000f5', 'Encerrado 045',       'SaaS', 'ativo', null,              '45000000-0000-4000-8000-0000000000a2', null, true)
on conflict (id) do nothing;
update public.vendors set is_critical = true, critical_justification = 'Crítico sintético para o teste 045',
       c_no_alternative = true, exit_plan = null
 where id = '45000000-0000-4000-8000-0000000000f1';
update public.vendors set is_critical = true, critical_justification = 'Crítico sintético para o teste 045',
       c_hard_to_replace = true, exit_plan = 'Migrar para outra folha em 90 dias (sintético)'
 where id = '45000000-0000-4000-8000-0000000000f2';

-- Riscos (P x I; residual 4x4 = 16 > apetite 9 de segurança). R1 em F1, alto e sem controle.
-- R2 em F4 (offboarding). R3 em F5 (vai ficar com fornecedor encerrado). R4 sem fornecedor,
-- antigo, nunca revisado, dono inativo. R5 aceito sem aceite (RISK-09).
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, existing_controls, risk_owner_id, next_review_at, source, is_demo) values
  ('45000000-0000-4000-8000-0000000000c1', '45000000-0000-4000-8000-0000000000f1', 'Indisponibilidade da nuvem 045', 'seguranca', 4, 5, 4, 5, null, '00000000-0000-0000-0000-0000000045b1', current_date - 1, 'tprm', true),
  ('45000000-0000-4000-8000-0000000000c2', '45000000-0000-4000-8000-0000000000f4', 'Dados retidos na saída 045',     'seguranca', 2, 3, 2, 3, 'Contrato com cláusula de devolução', null, current_date + 30, 'tprm', true),
  ('45000000-0000-4000-8000-0000000000c3', '45000000-0000-4000-8000-0000000000f5', 'Acesso residual 045',            'seguranca', 2, 2, 2, 2, 'Revogação de acesso', null, current_date + 30, 'tprm', true),
  ('45000000-0000-4000-8000-0000000000c4', null,                                   'Risco esquecido 045',            'seguranca', 3, 4, 3, 4, null, '00000000-0000-0000-0000-0000000045d1', null, 'manual', true)
on conflict (id) do nothing;
update public.vendor_risks set created_at = now() - interval '40 days' where id = '45000000-0000-4000-8000-0000000000c4';
update public.profiles set is_active = false where user_id = '00000000-0000-0000-0000-0000000045d1';
-- Estados que o app não deixa criar (ou leva dias para criar) entram com os gatilhos desligados,
-- como faria o SQL Editor: é exatamente o que as sentinelas devem pegar. Só em base descartável.
set session_replication_role = replica;
update public.vendor_risks set created_at = now() - interval '40 days'
 where id = '45000000-0000-4000-8000-0000000000c4';
update public.vendor_risks set next_review_at = current_date - 1 where id = '45000000-0000-4000-8000-0000000000c1';
update public.vendors set next_review_at = current_date - 10 where id = '45000000-0000-4000-8000-0000000000f1';
update public.vendors set next_review_at = current_date + 30 where id = '45000000-0000-4000-8000-0000000000f2';
update public.vendors set next_review_at = current_date + 60 where id = '45000000-0000-4000-8000-0000000000f3';
update public.vendors set status = 'em_offboarding' where id = '45000000-0000-4000-8000-0000000000f4';
insert into public.audit_log (at, actor_id, actor_role, action, entity, entity_id, before, after)
values (now() - interval '40 days', null, 'postgres', 'UPDATE', 'vendors', '45000000-0000-4000-8000-0000000000f4',
        '{"status": "ativo"}', '{"status": "em_offboarding"}');
update public.vendors set status = 'encerrado' where id = '45000000-0000-4000-8000-0000000000f5';
-- R5: aceito, com aceite aprovado sem nenhuma assinatura e já vencido (RISK-06 e RISK-09).
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, existing_controls, risk_owner_id, status, source, is_demo)
values ('45000000-0000-4000-8000-0000000000c5', '45000000-0000-4000-8000-0000000000f3', 'Papel sem backup 045', 'seguranca', 3, 3, 3, 3,
        'Backup semanal', '00000000-0000-0000-0000-0000000045b1', 'aceito', 'tprm', true);
insert into public.risk_acceptances (id, risk_id, requested_by, justification, valid_until, status, required_levels, decided_at)
values ('45000000-0000-4000-8000-0000000000e5', '45000000-0000-4000-8000-0000000000c5', '00000000-0000-0000-0000-0000000045b1',
        'Aceite sintético sem assinaturas (teste 045)', current_date - 1, 'aprovado', '{owner,ciso}', now() - interval '200 days');
-- Apetite: vale o semeado pela 025 (segurança, residual máximo 9).
-- Achados: crítico vencido (F1), alto vencido (F3), médio no prazo (F3).
insert into public.findings (vendor_id, title, severity, status, due_date, control_code) values
  ('45000000-0000-4000-8000-0000000000f1', 'Sem MFA no console 045',      'critico', 'aberto', current_date - 5, 'C-01'),
  ('45000000-0000-4000-8000-0000000000f3', 'Sem política de senha 045',   'alto',    'aberto', current_date - 5, 'C-02'),
  ('45000000-0000-4000-8000-0000000000f3', 'Inventário desatualizado 045', 'medio',  'aberto', current_date + 20, 'C-03');
-- Ações concluídas: uma no prazo e uma atrasada (RISK-02 = 1 de 2).
insert into public.remediation_actions (vendor_id, risk_id, title, due_date, status, validated_at) values
  ('45000000-0000-4000-8000-0000000000f1', '45000000-0000-4000-8000-0000000000c1', 'Ativar MFA 045',      current_date - 10, 'concluida', now() - interval '12 days'),
  ('45000000-0000-4000-8000-0000000000f1', '45000000-0000-4000-8000-0000000000c1', 'Revisar acessos 045', current_date - 10, 'concluida', now() - interval '2 days');
set session_replication_role = origin;

set role authenticated;
\echo '=== 1. Admin: visão da empresa'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045a1"}',false) \g /dev/null
select code, value, denominator, critical_value, status, scope from public.tprm_risk_indicators();
\echo 'expected: RISK-01 1|2|1|vermelho · RISK-02 1|2|-|amarelo · RISK-03 2|-|2|vermelho · RISK-04 1|-|-|amarelo'
\echo '          RISK-05 3|-|3|vermelho · RISK-06 1|-|1|vermelho · RISK-07 -|-|-|sem_dados · RISK-08 2|-|1|vermelho'
\echo '          RISK-09 1|-|1|vermelho · RISK-10 1|-|0|amarelo'
\echo '          TPRM-01 0|2|2|vermelho · TPRM-02 2|3|1|vermelho · TPRM-03 1|-|1|vermelho · TPRM-04 1|-|1|vermelho'
\echo '          TPRM-05 1|-|1|vermelho · TPRM-06 2|3|1|vermelho · TPRM-07 1|-|1|vermelho · TPRM-08 1|-|1|vermelho'
\echo '          TPRM-09 0|-|0|verde · TPRM-10 -|0|-|sem_dados · scope empresa'
select count(*) as fotos_hoje from public.indicator_snapshots
 where ref_date = (now() at time zone 'America/Sao_Paulo')::date and code !~ '^PRIV';
select count(*) as lidos_de_novo from public.tprm_risk_indicators();
select count(*) as fotos_hoje from public.indicator_snapshots
 where ref_date = (now() at time zone 'America/Sao_Paulo')::date and code !~ '^PRIV';
\echo 'expected: 20, 20, 20 (a foto do dia não duplica)'
select item_name, note, critical from public.tprm_risk_indicator_detail('TPRM-08');
\echo 'expected: Encerrado 045: Acesso residual 045 | ...investigar na trilha de auditoria | t'
select item_name, note from public.tprm_risk_indicator_detail('TPRM-07');
\echo 'expected: Saindo 045 | Em offboarding desde <hoje - 40 dias> com 1 risco(s) aberto(s)'
select item_name, note from public.tprm_risk_indicator_detail('RISK-06');
\echo 'expected: Papel sem backup 045 | Falta assinatura exigida pela alçada; investigar na trilha de auditoria'
select count(*) as itens_risk05 from public.tprm_risk_indicator_detail('RISK-05');
\echo 'expected: 3 (dois sem dono e um com dono desligado; nenhum nome ou e-mail de pessoa na nota)'
select count(*) as itens_risk07 from public.tprm_risk_indicator_detail('RISK-07');
\echo 'expected: 0 (fonte ainda não existe)'
select * from public.tprm_risk_indicator_detail('PRIV-02');
\echo 'expected: ERROR ... código PRIV-02 não existe em TPRM nem em Riscos'

\echo '=== 2. Gestor da área A (dono de risco): só o que já vê'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045b1"}',false) \g /dev/null
select code, value, denominator, critical_value, scope from public.tprm_risk_indicators()
 where code in ('TPRM-01', 'TPRM-02', 'TPRM-04', 'TPRM-07', 'TPRM-08', 'RISK-01', 'RISK-05', 'RISK-09', 'RISK-10');
\echo 'expected: TPRM-01 0|1|1 · TPRM-02 1|2|1 · TPRM-04 0 · TPRM-07 0 · TPRM-08 0 · RISK-01 0|1|1'
\echo '          RISK-05 0 · RISK-09 1 · RISK-10 0 (a área B não é dele) · scope minhas_areas'
select count(*) as itens_tprm04 from public.tprm_risk_indicator_detail('TPRM-04');
\echo 'expected: 0 (Folha Crítica 045 é da área B)'

\echo '=== 3. CISO e comitê: números e detalhe (já leem fornecedores e riscos)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045c1"}',false) \g /dev/null
select count(*) as indicadores_ciso from public.tprm_risk_indicators();
\echo 'expected: 20'
select count(*) as itens_ciso from public.tprm_risk_indicator_detail('RISK-05');
\echo 'expected: 3'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045c2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045c2"}',false) \g /dev/null
select count(*) as itens_comite from public.tprm_risk_indicator_detail('TPRM-01');
\echo 'expected: 2'

\echo '=== 4. Visitante lê e não grava foto'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045e1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045e1"}',false) \g /dev/null
select count(*) as indicadores_visitante from public.tprm_risk_indicators();
\echo 'expected: 20 (as fotos de hoje já existem; a função do visitante não tenta gravar)'

\echo '=== 5. Recusas: sem MFA, desligado com MFA e anônimo'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045a1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000045a1"}',false) \g /dev/null
select count(*) from public.tprm_risk_indicators();
\echo 'expected: ERROR ... acesso restrito à equipe do programa (com MFA)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000045f1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000045f1"}',false) \g /dev/null
select count(*) from public.tprm_risk_indicators();
\echo 'expected: ERROR ... acesso restrito à equipe do programa (com MFA)'
select count(*) from public.tprm_risk_indicator_detail('TPRM-01');
\echo 'expected: ERROR ... acesso restrito à equipe do programa (com MFA)'
select count(*) from public._tprm_risk_indicator_values(false);
\echo 'expected: ERROR ... permission denied for function _tprm_risk_indicator_values'
reset role;
set role anon;
select count(*) from public.tprm_risk_indicators();
\echo 'expected: ERROR ... permission denied for function tprm_risk_indicators'
reset role;
