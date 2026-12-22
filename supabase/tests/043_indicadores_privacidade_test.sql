-- Manual test for migration 043 (indicadores de Privacidade). Throwaway database only, synthetic
-- data only: migrations up to 043, then
--   psql -f supabase/tests/043_indicadores_privacidade_test.sql
-- Each block prints the expected result right below it.
\set ON_ERROR_STOP 0

reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000043d1', 'dpo43@example.com'),
  ('00000000-0000-0000-0000-0000000043a1', 'admin43@example.com'),
  ('00000000-0000-0000-0000-0000000043c1', 'ciso43@example.com'),
  ('00000000-0000-0000-0000-0000000043c2', 'comite43@example.com'),
  ('00000000-0000-0000-0000-0000000043b1', 'gestor43@example.com'),
  ('00000000-0000-0000-0000-0000000043e1', 'visitante43@example.com'),
  ('00000000-0000-0000-0000-0000000043f1', 'desligado43@example.com')
on conflict do nothing;
insert into public.profiles (user_id, role, display_name, access_expires_at) values
  ('00000000-0000-0000-0000-0000000043d1', 'dpo',        'Encarregado 043 (fictício)', null),
  ('00000000-0000-0000-0000-0000000043a1', 'admin',      'Admin 043 (fictício)', null),
  ('00000000-0000-0000-0000-0000000043c1', 'ciso',       'CISO 043 (fictício)', null),
  ('00000000-0000-0000-0000-0000000043c2', 'committee',  'Comitê 043 (fictício)', null),
  ('00000000-0000-0000-0000-0000000043b1', 'risk_owner', 'Gestor A 043 (fictício)', null),
  ('00000000-0000-0000-0000-0000000043e1', 'visitante',  'Visitante 043 (fictício)', now() + interval '7 days')
on conflict (user_id) do update set role = excluded.role, is_active = true, access_expires_at = excluded.access_expires_at;
-- Admin desligado: sessão com MFA ainda válida, perfil inativo (app_role() nulo).
insert into public.profiles (user_id, role, display_name, is_active) values
  ('00000000-0000-0000-0000-0000000043f1', 'admin', 'Admin desligado 043 (fictício)', false)
on conflict (user_id) do update set is_active = false;
insert into public.business_areas (id, name, manager_id) values
  ('43000000-0000-4000-8000-0000000000a1', 'Área A sintética 043', '00000000-0000-0000-0000-0000000043b1'),
  ('43000000-0000-4000-8000-0000000000a2', 'Área B sintética 043', null)
on conflict (id) do nothing;

-- Fornecedores: V1 operador ligado a operação sensível, tier 2 de dado "pessoal" (diverge);
-- V2 operador sem operação; V3 dado sensível sem papel, crítico; V4 dado pessoal sem papel, comum.
insert into public.vendors (id, name, service_category, status, tier, t_data_type, privacy_role, area_id, is_demo) values
  ('43000000-0000-4000-8000-0000000000f1', 'Operador Sensível 043', 'SaaS', 'ativo', 2, 'pessoal',  'operador', '43000000-0000-4000-8000-0000000000a1', true),
  ('43000000-0000-4000-8000-0000000000f2', 'Operador Solto 043',    'SaaS', 'ativo', 2, 'pessoal',  'operador', '43000000-0000-4000-8000-0000000000a2', true),
  ('43000000-0000-4000-8000-0000000000f3', 'Sem Papel Crítico 043', 'SaaS', 'ativo', 1, 'sensivel', null,       '43000000-0000-4000-8000-0000000000a2', true),
  ('43000000-0000-4000-8000-0000000000f4', 'Sem Papel Comum 043',   'SaaS', 'ativo', 3, 'pessoal',  null,       '43000000-0000-4000-8000-0000000000a1', true)
on conflict (id) do nothing;

-- O tier é calculado pelo tiering (fica nulo sem as respostas); o recorte crítico usa is_critical.
update public.vendors set is_critical = true, critical_justification = 'Crítico sintético para o teste 043'
 where id = '43000000-0000-4000-8000-0000000000f3';

-- Operações: O1 sensível sem triagem e nunca revisada (A); O2 consentimento, alto risco há 100 dias (A);
-- O3 legítimo interesse, revisada há 2 anos, triagem concluída em 10 dias (B); O4 encerrada (B).
insert into public.processing_activities (id, code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention, reviewed_at, status, is_demo) values
  ('43000000-0000-4000-8000-0000000000b1', 'X', 'Exames ocupacionais 043', 'Cumprir a norma de saúde ocupacional', 'obrigacao_legal', '43000000-0000-4000-8000-0000000000a1', '{colaboradores}', '{saude}', '20 anos', null, 'ativa', true),
  ('43000000-0000-4000-8000-0000000000b2', 'X', 'Newsletter 043', 'Enviar novidades a quem consentiu', 'consentimento', '43000000-0000-4000-8000-0000000000a1', '{clientes}', '{contato}', '2 anos', current_date, 'ativa', true),
  ('43000000-0000-4000-8000-0000000000b3', 'X', 'Prevenção de churn 043', 'Analisar uso para reter clientes', 'legitimo_interesse', '43000000-0000-4000-8000-0000000000a2', '{clientes}', '{identificacao}', '1 ano', current_date - 730, 'ativa', true),
  ('43000000-0000-4000-8000-0000000000b4', 'X', 'Campanha antiga 043', 'Campanha encerrada no ano passado', 'consentimento', '43000000-0000-4000-8000-0000000000a2', '{clientes}', '{contato}', '1 ano', null, 'encerrada', true)
on conflict (id) do nothing;
insert into public.processing_activity_vendors (activity_id, vendor_id, shared_data) values
  ('43000000-0000-4000-8000-0000000000b1', '43000000-0000-4000-8000-0000000000f1', 'Resultado do exame (sintético)')
on conflict do nothing;

-- Risco de privacidade (residual 12 > apetite 6, sem aceite) e as triagens.
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, source, source_ref, risk_owner_id, is_demo)
values ('43000000-0000-4000-8000-0000000000c1', null, 'Privacidade: newsletter de alto risco sem RIPD (043)', 'privacidade', 3, 4, 3, 4,
        'privacidade', 'RIPD-043', '00000000-0000-0000-0000-0000000043b1', true)
on conflict (id) do nothing;
insert into public.ripd_screenings (id, code, activity_id, activity_code, activity_name, area_id, g_large_scale, s_new_technology, justification, created_at)
values ('43000000-0000-4000-8000-0000000000d2', 'X', '43000000-0000-4000-8000-0000000000b2', 'X', 'X', '43000000-0000-4000-8000-0000000000a1', true, true,
        'Grande escala e tecnologia nova de perfilamento (sintético)', now() - interval '110 days'),
       ('43000000-0000-4000-8000-0000000000d3', 'X', '43000000-0000-4000-8000-0000000000b3', 'X', 'X', '43000000-0000-4000-8000-0000000000a2', false, false,
        'Sem critério geral de alto risco (sintético)', now() - interval '15 days')
on conflict (id) do nothing;
begin; -- 063: marca de operação vale só na transação e só o dono grava
select private.op_set('app.ripd_conclude', 'on') \g /dev/null
update public.ripd_screenings set status = 'concluida', dpo_opinion = 'Parecer sintético do Encarregado 043',
       concluded_at = now() - interval '100 days', risk_id = '43000000-0000-4000-8000-0000000000c1'
 where id = '43000000-0000-4000-8000-0000000000d2';
update public.ripd_screenings set status = 'concluida', dpo_opinion = 'Parecer sintético do Encarregado 043',
       concluded_at = now() - interval '5 days'
 where id = '43000000-0000-4000-8000-0000000000d3';
select private.op_set('app.ripd_conclude', 'off') \g /dev/null
commit;

set role authenticated;
\echo '=== 1. Encarregado: visão da empresa'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000043d1"}',false) \g /dev/null
select code, value, denominator, critical_value, status, scope from public.privacy_indicators();
\echo 'expected: PRIV-01 2|3|-|acompanhar · PRIV-02 1|3|1|vermelho · PRIV-03 1|1|-|amarelo · PRIV-04 1|-|-|amarelo'
\echo '          PRIV-05 2|-|1|vermelho · PRIV-06 1|-|1|vermelho · PRIV-07 2|3|1|vermelho · PRIV-08 1|-|1|vermelho'
\echo '          PRIV-09 1|1|1|vermelho · PRIV-10 10.0|1|-|verde · scope empresa'
select count(*) as fotos_hoje from public.indicator_snapshots where ref_date = (now() at time zone 'America/Sao_Paulo')::date;
\echo 'expected: 10'
select count(*) as lidos_de_novo from public.privacy_indicators();
select count(*) as fotos_hoje from public.indicator_snapshots where ref_date = (now() at time zone 'America/Sao_Paulo')::date;
\echo 'expected: 10 (a foto do dia não duplica)'
select item_ref, item_name, critical from public.privacy_indicator_detail('PRIV-02');
\echo 'expected: 1 linha, Exames ocupacionais 043, critical t'
select item_name, note from public.privacy_indicator_detail('PRIV-06');
\echo 'expected: Operador Sensível 043 | tiering do fornecedor: pessoal'

\echo '=== 2. Gestor da área A (dono de risco): só as próprias áreas'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000043b1"}',false) \g /dev/null
select code, value, denominator, critical_value, scope from public.privacy_indicators()
 where code in ('PRIV-01', 'PRIV-02', 'PRIV-04', 'PRIV-05', 'PRIV-07', 'PRIV-08');
\echo 'expected: PRIV-01 1|2 · PRIV-02 1|2|1 · PRIV-04 0 (Operador Solto é da área B) · PRIV-05 1|-|0 · PRIV-07 1|2|1 · PRIV-08 1|-|1 · scope minhas_areas'
select count(*) as itens_priv01 from public.privacy_indicator_detail('PRIV-01');
\echo 'expected: 1 (só a Newsletter 043; a operação da área B não aparece)'

\echo '=== 3. CISO e comitê: só números'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000043c1"}',false) \g /dev/null
select count(*) as indicadores_ciso from public.privacy_indicators();
\echo 'expected: 10'
select * from public.privacy_indicator_detail('PRIV-02');
\echo 'expected: ERROR ... o detalhe é só para Encarregado, analista, admin e dono de risco'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043c2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000043c2"}',false) \g /dev/null
select * from public.privacy_indicator_detail('PRIV-03');
\echo 'expected: ERROR ... o detalhe é só para Encarregado, analista, admin e dono de risco'

\echo '=== 4. Sem MFA e anônimo'
select set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000043d1"}',false),
       set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043d1',false) \g /dev/null
select count(*) from public.privacy_indicators();
\echo 'expected: ERROR ... acesso restrito à equipe do programa (com MFA)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043f1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000043f1"}',false) \g /dev/null
select count(*) from public.privacy_indicators();
\echo 'expected: ERROR ... acesso restrito à equipe do programa (com MFA)  [perfil desligado, app_role() nulo]'
select public.set_indicator_target('PRIV-02', 50, 5, 'Desligado tentando mudar a meta');
\echo 'expected: ERROR ... só o admin (com MFA) muda a meta'
reset role;
set role anon;
select count(*) from public.privacy_indicators();
\echo 'expected: ERROR ... permission denied for function privacy_indicators'
reset role;
set role authenticated;

\echo '=== 5. Meta: só admin, com MFA e motivo; foto append-only'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000043d1"}',false) \g /dev/null
select public.set_indicator_target('PRIV-02', 20, 0, 'Encarregado tentando afrouxar a meta');
\echo 'expected: ERROR ... só o admin (com MFA) muda a meta'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000043a1"}',false) \g /dev/null
select public.set_indicator_target('PRIV-02', 20, 0, 'curto');
\echo 'expected: ERROR ... escreva o motivo da mudança (mínimo 10 caracteres)'
update public.indicator_targets set target = 50 where code = 'PRIV-02';
\echo 'expected: ERROR ... permission denied for table indicator_targets'
select public.set_indicator_target('PRIV-02', 15, 0, 'Comitê aprovou meta de 15% na ata sintética 043');
select target, change_reason from public.indicator_targets where code = 'PRIV-02';
\echo 'expected: 15 | Comitê aprovou meta de 15% na ata sintética 043'
update public.indicator_snapshots set value = 0;
\echo 'expected: ERROR ... permission denied for table indicator_snapshots'
reset role;
select count(*) as trilha_meta from public.audit_log where entity = 'indicator_targets' and after ->> 'code' = 'PRIV-02' and actor_id = '00000000-0000-0000-0000-0000000043a1';
\echo 'expected: 1'
update public.indicator_snapshots set value = 0;
\echo 'expected: ERROR ... a foto diária não muda nem é apagada (append-only)'
delete from public.indicator_snapshots;
\echo 'expected: ERROR ... a foto diária não muda nem é apagada (append-only)'

\echo '=== 6. Visitante (demo): lê os números e o detalhe, não grava foto'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000043e1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000043e1"}',false) \g /dev/null
set role authenticated;
select count(*) as indicadores_visitante, count(*) filter (where scope = 'empresa') as empresa from public.privacy_indicators();
\echo 'expected: 10 | 10'
reset role;
select count(*) as fotos from public.indicator_snapshots;
\echo 'expected: 10 (a leitura do visitante não grava)'
