-- Manual test for migration 038 (RBAC: quem lê os contatos do portal do fornecedor). Throwaway
-- database only, synthetic data only: migrations up to 038, then
--   psql -f supabase/tests/038_rbac_contatos_test.sql
-- Each block prints the expected result right below it.
\set ON_ERROR_STOP 0

reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000038a1', 'analista38@example.com'),
  ('00000000-0000-0000-0000-0000000038ad', 'admin38@example.com'),
  ('00000000-0000-0000-0000-0000000038d1', 'encarregado38@example.com'),
  ('00000000-0000-0000-0000-0000000038b1', 'dono38@example.com'),
  ('00000000-0000-0000-0000-0000000038c1', 'ciso38@example.com'),
  ('00000000-0000-0000-0000-0000000038c2', 'comite38@example.com'),
  ('00000000-0000-0000-0000-0000000038e1', 'visitante38@example.com')
on conflict do nothing;
insert into public.profiles (user_id, role, display_name, access_expires_at) values
  ('00000000-0000-0000-0000-0000000038a1', 'analyst',    'Analista 038 (fictício)', null),
  ('00000000-0000-0000-0000-0000000038ad', 'admin',      'Admin 038 (fictício)', null),
  ('00000000-0000-0000-0000-0000000038d1', 'dpo',        'Encarregado 038 (fictício)', null),
  ('00000000-0000-0000-0000-0000000038b1', 'risk_owner', 'Dono 038 (fictício)', null),
  ('00000000-0000-0000-0000-0000000038c1', 'ciso',       'CISO 038 (fictício)', null),
  ('00000000-0000-0000-0000-0000000038c2', 'committee',  'Comitê 038 (fictício)', null),
  ('00000000-0000-0000-0000-0000000038e1', 'visitante',  'Visitante 038 (fictício)', now() + interval '1 day')
on conflict (user_id) do update set role = excluded.role, access_expires_at = excluded.access_expires_at, is_active = true;
insert into public.vendors (id, name, service_category, is_demo) values
  ('38000000-0000-4000-8000-0000000000f1', 'Contatos Sintéticos 038', 'SaaS', true)
on conflict (id) do nothing;
insert into public.vendor_contacts (vendor_id, name, email) values
  ('38000000-0000-4000-8000-0000000000f1', 'Contato 038', 'contato38@example.com');

set role authenticated;
\echo '=== 1. Leem os contatos (com MFA): analista, admin e Encarregado'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038a1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000038a1"}',false) \g /dev/null
select count(*) as analista from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: 1'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038ad',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000038ad"}',false) \g /dev/null
select count(*) as admin from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: 1'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000038d1"}',false) \g /dev/null
select count(*) as encarregado from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: 1'

\echo '=== 2. Não leem: dono de risco, CISO, comitê e visitante (nem pelo embed de vendors)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038b1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000038b1"}',false) \g /dev/null
select count(*) as dono from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: 0'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038c1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000038c1"}',false) \g /dev/null
select count(*) as ciso from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: 0'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038c2',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000038c2"}',false) \g /dev/null
select count(*) as comite from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: 0'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038e1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000038e1"}',false) \g /dev/null
select count(*) as visitante from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: 0'
select v.name, (select count(*) from public.vendor_contacts c where c.vendor_id = v.id) as contatos
from public.vendors v where v.id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: o visitante vê o fornecedor, com 0 contatos'

\echo '=== 3. Sem MFA (aal1) ninguém lê, nem o analista'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038a1',false),
       set_config('request.jwt.claims','{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000038a1"}',false) \g /dev/null
select count(*) as analista_aal1 from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: 0'

\echo '=== 4. Escrita sem mudança: o Encarregado lê, mas não cadastra contato'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000038d1',false),
       set_config('request.jwt.claims','{"aal":"aal2","sub":"00000000-0000-0000-0000-0000000038d1"}',false) \g /dev/null
insert into public.vendor_contacts (vendor_id, name, email)
values ('38000000-0000-4000-8000-0000000000f1', 'Outro 038', 'outro38@example.com');
\echo 'expected: ERROR new row violates row-level security policy'
update public.vendor_contacts set active = false where vendor_id = '38000000-0000-4000-8000-0000000000f1';
\echo 'expected: UPDATE 0'

\echo '=== Limpeza (como dono do banco; na homologação nada disso roda)'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false) \g /dev/null
delete from public.vendor_contacts where vendor_id = '38000000-0000-4000-8000-0000000000f1';
delete from public.vendors where id = '38000000-0000-4000-8000-0000000000f1';
delete from public.profiles where user_id::text like '00000000-0000-0000-0000-0000000038%';
delete from auth.users where id::text like '00000000-0000-0000-0000-0000000038%';
