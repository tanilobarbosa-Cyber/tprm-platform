-- Manual test for migration 037 (triagem de RIPD + vínculo encerrado com motivo). Throwaway
-- database only, synthetic data only: migrations up to 037, then
--   psql -f supabase/tests/037_ripd_triagem_test.sql
-- Each block prints the expected result right below it. Lines marked "expected: ERROR" must fail.
\set ON_ERROR_STOP 0

reset role;
select clock_timestamp() as t0 \gset
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000037a1', 'analista37@example.com'),
  ('00000000-0000-0000-0000-0000000037d1', 'encarregado37@example.com'),
  ('00000000-0000-0000-0000-0000000037ad', 'admin37@example.com'),
  ('00000000-0000-0000-0000-0000000037c1', 'ciso37@example.com'),
  ('00000000-0000-0000-0000-0000000037c2', 'comite37@example.com'),
  ('00000000-0000-0000-0000-0000000037b1', 'dono37@example.com')
on conflict do nothing;
insert into public.business_areas (id, name, manager_id) values
  ('37000000-0000-4000-8000-0000000000a1', 'RH sintético 037', null),
  ('37000000-0000-4000-8000-0000000000a2', 'Marketing sintético 037', null)
on conflict (id) do nothing;
insert into public.profiles (user_id, role, display_name, area_id) values
  ('00000000-0000-0000-0000-0000000037a1', 'analyst', 'Analista 037 (fictício)', null),
  ('00000000-0000-0000-0000-0000000037d1', 'dpo', 'Encarregado 037 (fictício)', null),
  ('00000000-0000-0000-0000-0000000037ad', 'admin', 'Admin 037 (fictício)', null),
  ('00000000-0000-0000-0000-0000000037c1', 'ciso', 'CISO 037 (fictício)', null),
  ('00000000-0000-0000-0000-0000000037c2', 'committee', 'Comitê 037 (fictício)', null),
  ('00000000-0000-0000-0000-0000000037b1', 'risk_owner', 'Gestor RH 037 (fictício)', '37000000-0000-4000-8000-0000000000a1')
on conflict (user_id) do update set role = excluded.role, area_id = excluded.area_id, is_active = true;
update public.business_areas set manager_id = '00000000-0000-0000-0000-0000000037b1'
 where id = '37000000-0000-4000-8000-0000000000a1';
insert into public.vendors (id, name, service_category, is_demo, t_data_type, privacy_role) values
  ('37000000-0000-4000-8000-0000000000f1', 'Benefícios Sintéticos 037', 'SaaS', true, 'sensivel', 'operador')
on conflict (id) do nothing;
insert into public.processing_activities (id, code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention, is_demo) values
  ('37000000-0000-4000-8000-0000000000c1', 'x', 'Plano de saúde 037', 'Administrar o plano de saúde dos colaboradores', 'exercicio_direitos',
   '37000000-0000-4000-8000-0000000000a1', '{colaboradores}', '{identificacao,saude}', '5 anos', true),
  ('37000000-0000-4000-8000-0000000000c2', 'x', 'Newsletter 037', 'Enviar novidades a clientes que aceitaram', 'consentimento',
   '37000000-0000-4000-8000-0000000000a2', '{clientes}', '{contato}', '2 anos', true)
on conflict (id) do nothing;

\echo '=== 1. Vínculo: só analista e Encarregado encerram, com motivo; ninguém apaga'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037d1"}',false) \g /dev/null
insert into public.processing_activity_vendors (activity_id, vendor_id, shared_data)
values ('37000000-0000-4000-8000-0000000000c1', '37000000-0000-4000-8000-0000000000f1', 'Nome e dependentes');
\echo 'expected: INSERT 0 1'
delete from public.processing_activity_vendors where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: ERROR permission denied (sem DELETE)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037ad',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037ad"}',false) \g /dev/null
update public.processing_activity_vendors set ended_at = now(), end_reason = 'admin tentando encerrar'
 where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: UPDATE 0 (admin só lê)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037c1"}',false) \g /dev/null
update public.processing_activity_vendors set ended_at = now(), end_reason = 'CISO tentando encerrar'
 where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: UPDATE 0 (CISO não vê o ROPA)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037c2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037c2"}',false) \g /dev/null
update public.processing_activity_vendors set ended_at = now(), end_reason = 'Comitê tentando encerrar'
 where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: UPDATE 0 (comitê não vê o ROPA)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037b1"}',false) \g /dev/null
update public.processing_activity_vendors set ended_at = now(), end_reason = 'Dono tentando encerrar'
 where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: UPDATE 0 (dono de risco lê a própria área, não edita)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037a1"}',false) \g /dev/null
update public.processing_activity_vendors set ended_at = now(), end_reason = 'curto'
 where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: ERROR check constraint ou motivo (mínimo 10)'
update public.processing_activity_vendors set shared_data = 'mudando o dado'
 where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: ERROR permission denied (só ended_at e end_reason são editáveis)'
update public.processing_activity_vendors set ended_at = now(), end_reason = 'Contrato de benefícios encerrado (fictício)'
 where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: UPDATE 1'
update public.processing_activity_vendors set ended_at = now(), end_reason = 'Encerrando de novo, não pode'
 where activity_id = '37000000-0000-4000-8000-0000000000c1';
\echo 'expected: ERROR este vínculo já foi encerrado'
insert into public.processing_activity_vendors (activity_id, vendor_id)
values ('37000000-0000-4000-8000-0000000000c1', '37000000-0000-4000-8000-0000000000f1');
\echo 'expected: INSERT 0 1 (o fornecedor pode voltar; o encerrado fica no histórico)'

\echo '=== 2. Triagem: quem preenche'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037c1"}',false) \g /dev/null
insert into public.ripd_screenings (code, activity_id, activity_code, activity_name, area_id, s_sensitive_or_vulnerable, justification)
values ('x', '37000000-0000-4000-8000-0000000000c1', 'x', 'x', '37000000-0000-4000-8000-0000000000a1', true, 'CISO tentando preencher a triagem');
\echo 'expected: ERROR row-level security (CISO não preenche)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037b1"}',false) \g /dev/null
insert into public.ripd_screenings (code, activity_id, activity_code, activity_name, area_id, justification)
values ('x', '37000000-0000-4000-8000-0000000000c2', 'x', 'x', '37000000-0000-4000-8000-0000000000a2', 'Dono de RH tentando triar operação do Marketing');
\echo 'expected: ERROR row-level security (outra área)'
insert into public.ripd_screenings (code, activity_id, activity_code, activity_name, area_id, g_large_scale, s_sensitive_or_vulnerable, justification)
values ('x', '37000000-0000-4000-8000-0000000000c1', 'x', 'x', '37000000-0000-4000-8000-0000000000a2', true, false, 'Esquecendo que a operação tem dado de saúde');
\echo 'expected: ERROR marque o critério específico (d)'
insert into public.ripd_screenings (code, activity_id, activity_code, activity_name, area_id, g_large_scale, s_sensitive_or_vulnerable, justification)
values ('x', '37000000-0000-4000-8000-0000000000c1', 'x', 'x', '37000000-0000-4000-8000-0000000000a2', true, true,
        'Toda a base de colaboradores e dado de saúde (fictício)')
returning code like 'RIPD-%' as codigo_do_banco, activity_name, result, area_id = '37000000-0000-4000-8000-0000000000a1' as area_da_operacao;
\echo 'expected: t | Plano de saúde 037 | alto_risco | t (snapshot vem do banco, não do formulário)'
insert into public.ripd_screenings (code, activity_id, activity_code, activity_name, area_id, s_sensitive_or_vulnerable, justification)
values ('x', '37000000-0000-4000-8000-0000000000c1', 'x', 'x', '37000000-0000-4000-8000-0000000000a1', true, 'Segundo rascunho na mesma operação');
\echo 'expected: ERROR duplicate key (um rascunho por operação)'

\echo '=== 3. Leitura: CISO e comitê leem a triagem sem ler o ROPA'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037c2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037c2"}',false) \g /dev/null
select (select count(*) from public.ripd_screenings where activity_code like 'ROPA-%' and activity_name = 'Plano de saúde 037') as comite_le_triagem,
       (select count(*) from public.processing_activities) as comite_le_ropa;
\echo 'expected: 1 | 0'
update public.ripd_screenings set justification = 'Comitê tentando editar a triagem' where activity_name = 'Plano de saúde 037';
\echo 'expected: UPDATE 0'

\echo '=== 4. Conclusão: só o Encarregado; alto risco abre risco no registro'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037a1"}',false) \g /dev/null
select public.conclude_ripd_screening((select id from public.ripd_screenings where activity_name = 'Plano de saúde 037' and status = 'rascunho'),
       'Analista tentando concluir a triagem no lugar do Encarregado', 3, 4);
\echo 'expected: ERROR só o Encarregado'
update public.ripd_screenings set status = 'concluida' where activity_name = 'Plano de saúde 037';
\echo 'expected: ERROR permission denied (status só pela função)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000037d1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000037d1"}',false) \g /dev/null
select public.conclude_ripd_screening((select id from public.ripd_screenings where activity_name = 'Plano de saúde 037' and status = 'rascunho'),
       'Encarregado sem MFA tentando concluir', 3, 4);
\echo 'expected: ERROR só o Encarregado (com MFA)'
select set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000037d1"}',false) \g /dev/null
select public.conclude_ripd_screening((select id from public.ripd_screenings where activity_name = 'Plano de saúde 037' and status = 'rascunho'),
       'curto', 3, 4);
\echo 'expected: ERROR escreva o parecer'
select public.conclude_ripd_screening((select id from public.ripd_screenings where activity_name = 'Plano de saúde 037' and status = 'rascunho'),
       'Alto risco: dado de saúde de toda a base. Elaborar RIPD antes de renovar o contrato.', null, null);
\echo 'expected: ERROR informe probabilidade e impacto'
select public.conclude_ripd_screening((select id from public.ripd_screenings where activity_name = 'Plano de saúde 037' and status = 'rascunho'),
       'Alto risco: dado de saúde de toda a base. Elaborar RIPD antes de renovar o contrato.', 3, 4) is not null as risco_aberto;
\echo 'expected: t'
select r.source, r.category, r.source_ref like 'RIPD-%' as ref, r.risk_owner_id = '00000000-0000-0000-0000-0000000037b1' as dono_gestor_da_area,
       r.inherent_score, r.vendor_id is null as sem_fornecedor
from public.ripd_screenings s join public.vendor_risks r on r.id = s.risk_id
where s.activity_name = 'Plano de saúde 037';
\echo 'expected: privacidade | privacidade | t | t | 12 | t'
update public.ripd_screenings set justification = 'Mudando depois de concluída a triagem' where activity_name = 'Plano de saúde 037';
\echo 'expected: UPDATE 0 (concluída sai da política de update)'
delete from public.ripd_screenings;
\echo 'expected: ERROR permission denied (sem DELETE)'

\echo '=== 5. Sem alto risco: conclui sem abrir risco'
insert into public.ripd_screenings (code, activity_id, activity_code, activity_name, area_id, justification)
values ('x', '37000000-0000-4000-8000-0000000000c2', 'x', 'x', '37000000-0000-4000-8000-0000000000a2', 'Só e-mail de clientes que aceitaram; base pequena');
select public.conclude_ripd_screening((select id from public.ripd_screenings where activity_name = 'Newsletter 037'),
       'Sem critério geral: RIPD não exigido agora. Revisar se a base crescer.', null, null) is null as sem_risco;
\echo 'expected: t'

\echo '=== 6. Trilha'
reset role;
select entity, action, actor_role from public.audit_log
where at >= :'t0' and entity in ('ripd_screenings', 'processing_activity_vendors', 'vendor_risks')
order by at, entity;
\echo 'expected: link INSERT dpo; link UPDATE analyst; link INSERT analyst; ripd INSERT risk_owner; vendor_risks INSERT dpo; ripd UPDATE dpo; ripd INSERT dpo; ripd UPDATE dpo'

\echo '=== Limpeza (como dono do banco; na homologação nada disso roda)'
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
alter table public.ripd_screenings disable trigger ripd_screenings_guard;
update public.ripd_screenings set risk_id = null where activity_id::text like '37000000-%';
delete from public.ripd_screenings where activity_id::text like '37000000-%';
alter table public.ripd_screenings enable trigger ripd_screenings_guard;
delete from public.vendor_risks where source = 'privacidade' and title like '%037%';
delete from public.processing_activity_vendors where activity_id::text like '37000000-%';
delete from public.processing_activities where id::text like '37000000-%';
delete from public.vendors where id::text like '37000000-%';
update public.profiles set area_id = null where user_id::text like '00000000-0000-0000-0000-0000000037%';
delete from public.business_areas where id::text like '37000000-%';
