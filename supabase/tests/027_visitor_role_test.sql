-- Manual test for migration 027 (invite-only visitor). Throwaway database only,
-- with migrations up to 027. Lines marked "expected: ERROR" must fail. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
create or replace function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p::text, false), set_config('request.jwt.claims', '{"aal":"aal2","sub":"'||p::text||'"}', false); $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000027a1','analista027@example.com') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values ('00000000-0000-0000-0000-0000000027a1','analyst','Analista 027') on conflict do nothing;
insert into public.vendors (id, name, service_category, is_demo) values ('27272727-0000-4000-8000-000000000001','Fornecedor Visitante Sintético','SaaS', true);

\echo '=== 1. Invite (SQL Editor) and first sign-in creates the visitor profile'
select public.invite_visitor('Visitante027@Example.com', 'Visitante Sintético', 30) is not null as convite;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000027b1','visitante027@example.com');
select role, access_expires_at > now() + interval '29 days' as expira_em_30d from public.profiles where user_id = '00000000-0000-0000-0000-0000000027b1';
\echo 'expected: visitante | t'
\echo 'expected: ERROR Este e-mail já tem conta'
select public.invite_visitor('visitante027@example.com', 'De novo', 30);
\echo 'expected: ERROR Acesso de visitante: de 1 a 30 dias'
select public.invite_visitor('outro027@example.com', 'Outro', 90);

\echo '=== 2. Visitor reads with MFA, nothing without MFA'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000027b1');
select count(*) as fornecedores from public.vendors where id = '27272727-0000-4000-8000-000000000001';
\echo 'expected: 1'
select set_config('request.jwt.claims', '{"aal":"aal1","sub":"00000000-0000-0000-0000-0000000027b1"}', false);
select count(*) as sem_mfa from public.vendors;
\echo 'expected: 0'
select pg_temp.as_user('00000000-0000-0000-0000-0000000027b1');

\echo '=== 3. Visitor never writes'
\echo 'expected: ERROR (insert vendor)'
insert into public.vendors (name, service_category, is_demo, created_by) values ('Tentativa', 'SaaS', true, '00000000-0000-0000-0000-0000000027b1');
\echo 'expected: ERROR Somente leitura (update via is_member policy path)'
insert into public.vendor_requests (area_id, vendor_name, service_description, business_need) select id, 'Tentativa', 'Descrição sintética longa', 'Necessidade sintética' from public.business_areas limit 1;
\echo 'expected: ERROR Somente admin convida visitante'
select public.invite_visitor('x027@example.com', 'X', 5);

\echo '=== 4. Access log: one row per 30 min, visitor cannot read it'
select public.log_access(); select public.log_access();
select count(*) as linhas_visiveis from public.access_log;
\echo 'expected: 0 (admin only)'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
select count(*) as registros from public.access_log where user_id = '00000000-0000-0000-0000-0000000027b1';
\echo 'expected: 1'

\echo '=== 5. Visitors are hidden from other members; analyst still sees analyst'
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000027a1');
select count(*) filter (where role = 'visitante') as visitantes_vistos from public.list_members();
\echo 'expected: 0'

\echo '=== 6. Expired access sees nothing'
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
select public.extend_visitor('visitante027@example.com', 0) is not null as encerrado;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000027b1');
select count(*) as apos_expirar from public.vendors;
\echo 'expected: 0'
\echo 'expected: ERROR Somente leitura (expired visitor still blocked)'
update public.vendors set name = 'X' where id = '27272727-0000-4000-8000-000000000001';

\echo '=== 7. Anonymous reads nothing'
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
set role anon;
\echo 'expected: ERROR permission denied'
select count(*) from public.vendors;
reset role;
