-- Manual test for migration 019. Run on a THROWAWAY database AFTER migration 018,
-- the 018 test, and then migration 019. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
\echo '=== 0. Exception approved under 018 got 90 days of validity'
select status, is_exception, exception_valid_until - current_date as dias from public.vendor_decisions where is_exception;
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000019e1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values ('00000000-0000-0000-0000-0000000019e1','committee','Comitê 019') on conflict do nothing;

\echo '=== 1. Expired exception frees a new decision (old one -> vencida)'
update public.vendor_decisions set exception_valid_until = current_date - 1 where is_exception and status = 'vigente';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000018a1',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
select public.decide_vendor('18181818-0000-4000-8000-0000000000b1','aprovado','Nova exceção sintética após vencimento') as dec \gset
select status, is_exception from public.vendor_decisions order by decided_at;
\echo 'expected: substituida(f), vencida(t), pendente(t)'

\echo '=== 2. Admin can no longer approve (error)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000018d1',false);
select public.approve_vendor_decision(:'dec', true, 'Admin tentando aprovar', current_date + 90);
\echo '=== 3. CISO: no validity (error); > 12 months (error); critical vendor (error)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000018c1',false);
select public.approve_vendor_decision(:'dec', true, 'Aprovo a exceção sintética');
select public.approve_vendor_decision(:'dec', true, 'Aprovo a exceção sintética', current_date + 400);
reset role;
update public.vendors set is_critical = true, critical_justification = 'Crítico sintético para o teste 019' where id = '18181818-0000-4000-8000-000000000001';
set role authenticated;
select public.approve_vendor_decision(:'dec', true, 'Aprovo a exceção sintética', current_date + 90);
\echo '=== 4. Committee approves with 6 months'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000019e1',false);
select public.approve_vendor_decision(:'dec', true, 'Comitê aprova a exceção sintética por 6 meses', (current_date + interval '6 months')::date);
reset role;
select status, is_exception, exception_valid_until is not null as tem_validade from public.vendor_decisions where id = :'dec';
select action, count(*) from public.audit_log where entity = 'vendor_decisions' group by 1 order by 1;
