-- Manual test for migration 046 (arquivo de evidência no encerramento, motivo com conteúdo,
-- gestor novo assume quem está sem dono). Throwaway database only, synthetic data only:
-- migrations up to 046, then
--   psql -f supabase/tests/046_encerramento_evidencia_test.sql
-- Each block prints the expected result right below it.
\set ON_ERROR_STOP 0

reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
-- Base descartável: no Supabase o papel authenticated já tem estes privilégios em storage.objects.
grant select, insert on storage.objects to authenticated;
alter table storage.objects add column if not exists owner_id text;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000046a1', 'admin46@example.com'),
  ('00000000-0000-0000-0000-0000000046a2', 'analista46@example.com'),
  ('00000000-0000-0000-0000-0000000046b1', 'gestor46@example.com'),
  ('00000000-0000-0000-0000-0000000046b2', 'outro46@example.com')
on conflict do nothing;
insert into public.business_areas (id, name) values ('46000000-0000-4000-8000-0000000000a1', 'TI sintética 046')
on conflict (id) do nothing;
insert into public.profiles (user_id, role, display_name, area_id) values
  ('00000000-0000-0000-0000-0000000046a1', 'admin',      'Admin 046 (fictício)', null),
  ('00000000-0000-0000-0000-0000000046a2', 'analyst',    'Analista 046 (fictício)', null),
  ('00000000-0000-0000-0000-0000000046b1', 'risk_owner', 'Gestor TI 046 (fictício)', '46000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000046b2', 'risk_owner', 'Outro 046 (fictício)', null)
on conflict (user_id) do update set role = excluded.role, area_id = excluded.area_id, is_active = true;
-- F1: em offboarding, área sem gestor (fica sem dono). Risco R1 aberto sem dono.
insert into public.vendors (id, name, service_category, is_demo, area_id, status) values
  ('46000000-0000-4000-8000-0000000000f1', 'Data Center Sintético 046', 'SaaS', true, '46000000-0000-4000-8000-0000000000a1', 'em_offboarding')
on conflict (id) do nothing;
insert into public.vendor_risks (id, vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact, is_demo) values
  ('46000000-0000-4000-8000-0000000000e1', '46000000-0000-4000-8000-0000000000f1', 'Dados retidos 046', 'privacidade', 4, 4, 4, 4, true),
  ('46000000-0000-4000-8000-0000000000e2', '46000000-0000-4000-8000-0000000000f1', 'Acesso não revogado 046', 'seguranca', 3, 3, 3, 3, true)
on conflict (id) do nothing;
select (select business_owner_id from public.vendors where id = '46000000-0000-4000-8000-0000000000f1') is null as fornecedor_sem_dono,
       (select count(*) from public.vendor_risks where id::text like '46000000-0000-4000-8000-0000000000e%' and risk_owner_id is null) as riscos_sem_dono;
\echo 'expected: t | 2'

\echo '=== 1. Motivo com conteúdo'
select public.reason_ok('TESTE TESTE') as teste_teste, public.reason_ok('curto') as curto,
       public.reason_ok('Gestor próprio de TI (fictício)') as bom;
\echo 'expected: f | f | t'

set role authenticated;
\echo '=== 2. Troca de gestor: motivo repetido é recusado; motivo bom adota quem está sem dono'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000046a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000046a1"}',false) \g /dev/null
select public.set_area_manager('46000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-0000000046b1', 'TESTE TESTE');
\echo 'expected: ERROR Informe o motivo da troca de gestor (mínimo 10 caracteres e duas palavras diferentes)'
select public.set_area_manager('46000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-0000000046b1', 'Gestor próprio de TI (fictício)') as assumidos;
\echo 'expected: 3 (1 fornecedor + 2 riscos abertos)'
select business_owner_id = '00000000-0000-0000-0000-0000000046b1' as dono_gestor, owner_transferred_at is not null as alerta_confirmar
  from public.vendors where id = '46000000-0000-4000-8000-0000000000f1';
\echo 'expected: t | t'

\echo '=== 3. Upload: só analista ou admin, só risco aberto, só caminho r/<risco>/'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000046b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000046b1"}',false) \g /dev/null
insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
  ('evidencias', 'r/46000000-0000-4000-8000-0000000000e1/46000000-0000-4000-8000-0000000000c9.pdf',
   '00000000-0000-0000-0000-0000000046b1', '00000000-0000-0000-0000-0000000046b1', '{"mimetype":"application/pdf","size":1200}');
\echo 'expected: ERROR row-level security (dono de risco não envia)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000046a2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000046a2"}',false) \g /dev/null
insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
  ('evidencias', 'riscos/46000000-0000-4000-8000-0000000000e1/qualquer.pdf',
   '00000000-0000-0000-0000-0000000046a2', '00000000-0000-0000-0000-0000000046a2', '{"mimetype":"application/pdf","size":1200}');
\echo 'expected: ERROR row-level security (caminho fora do padrão)'
insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
  ('evidencias', 'r/46000000-0000-4000-8000-0000000000e1/46000000-0000-4000-8000-0000000000c1.pdf',
   '00000000-0000-0000-0000-0000000046a2', '00000000-0000-0000-0000-0000000046a2', '{"mimetype":"application/pdf","size":1200}');
\echo 'expected: INSERT 0 1'

\echo '=== 4. Encerrar em offboarding: sem evidência recusa; com arquivo de outra pessoa recusa; com o próprio arquivo passa'
select public.close_vendor_risk('46000000-0000-4000-8000-0000000000e1', 'Dados devolvidos e apagados pelo operador');
\echo 'expected: ERROR Informe a evidência do encerramento: anexe o arquivo ou escreva a referência'
select public.close_vendor_risk('46000000-0000-4000-8000-0000000000e1', 'TESTE TESTE', null,
  'r/46000000-0000-4000-8000-0000000000e1/46000000-0000-4000-8000-0000000000c1.pdf', 'certificado.pdf', repeat('a', 64));
\echo 'expected: ERROR Informe o motivo do encerramento (mínimo 10 caracteres e duas palavras diferentes)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000046a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000046a1"}',false) \g /dev/null
select public.close_vendor_risk('46000000-0000-4000-8000-0000000000e1', 'Dados devolvidos e apagados pelo operador', null,
  'r/46000000-0000-4000-8000-0000000000e1/46000000-0000-4000-8000-0000000000c1.pdf', 'certificado.pdf', repeat('a', 64));
\echo 'expected: ERROR Arquivo de evidência inválido (o arquivo é do analista, não do admin)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000046a2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000046a2"}',false) \g /dev/null
select public.close_vendor_risk('46000000-0000-4000-8000-0000000000e1', 'Dados devolvidos e apagados pelo operador', null,
  'r/46000000-0000-4000-8000-0000000000e1/46000000-0000-4000-8000-0000000000c1.pdf', 'certificado.pdf', repeat('a', 64));
select r.status, r.closure_evidence, f.file_name, f.mime, f.size_bytes
  from public.vendor_risks r join public.risk_closure_files f on f.risk_id = r.id
 where r.id = '46000000-0000-4000-8000-0000000000e1';
\echo 'expected: encerrado | Arquivo anexado | certificado.pdf | application/pdf | 1200'

\echo '=== 5. Risco encerrado não recebe mais arquivo; texto continua valendo como evidência'
insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
  ('evidencias', 'r/46000000-0000-4000-8000-0000000000e1/46000000-0000-4000-8000-0000000000c2.pdf',
   '00000000-0000-0000-0000-0000000046a2', '00000000-0000-0000-0000-0000000046a2', '{"mimetype":"application/pdf","size":1200}');
\echo 'expected: ERROR row-level security'
select public.close_vendor_risk('46000000-0000-4000-8000-0000000000e2', 'Acessos revogados pelo time de TI', 'Chamado TI-046 (fictício)');
select status, closure_evidence from public.vendor_risks where id = '46000000-0000-4000-8000-0000000000e2';
\echo 'expected: encerrado | Chamado TI-046 (fictício)'

\echo '=== 6. Download: analista acha o arquivo; dono de risco de fora não'
select (public.evidence_file_path((select id from public.risk_closure_files where risk_id = '46000000-0000-4000-8000-0000000000e1')) ->> 'name') as analista;
\echo 'expected: certificado.pdf'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000046b2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000046b2"}',false) \g /dev/null
select public.evidence_file_path((select id from public.risk_closure_files limit 1)) is null as outro_nao_ve,
       (select count(*) from public.risk_closure_files where risk_id = '46000000-0000-4000-8000-0000000000e1') as linhas_visiveis;
\echo 'expected: t | 0'

\echo '=== 7. Arquivo registrado é imutável'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
update public.risk_closure_files set file_name = 'trocado.pdf' where risk_id = '46000000-0000-4000-8000-0000000000e1';
\echo 'expected: ERROR Evidência registrada não pode ser alterada nem apagada'
select count(*) as encerrados_sem_motivo from public.vendor_risks where status = 'encerrado' and closure_reason is null;
\echo 'expected: 0 (riscos antigos receberam "motivo não registrado")'

\echo '=== Limpeza (como dono do banco; na homologação nada disso roda)'
alter table public.risk_closure_files disable trigger risk_closure_files_immutable;
delete from public.risk_closure_files where risk_id::text like '46000000-0000-4000-8000-0000000000%';
alter table public.risk_closure_files enable trigger risk_closure_files_immutable;
delete from storage.objects where name like 'r/46000000-0000-4000-8000-0000000000%';
delete from public.vendor_risks where id::text like '46000000-0000-4000-8000-0000000000%';
delete from public.vendors where id::text like '46000000-0000-4000-8000-0000000000%';
update public.business_areas set manager_id = null where id = '46000000-0000-4000-8000-0000000000a1';
delete from public.profiles where user_id::text like '00000000-0000-0000-0000-0000000046%';
delete from public.business_areas where id = '46000000-0000-4000-8000-0000000000a1';
delete from auth.users where id::text like '00000000-0000-0000-0000-0000000046%';
