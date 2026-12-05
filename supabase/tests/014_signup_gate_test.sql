-- Manual test for migration 014. Run on a THROWAWAY database AFTER the 008-013 tests. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-00000000000d','admin@example.com', now());
insert into public.profiles (user_id, role, display_name) values ('00000000-0000-0000-0000-00000000000d','admin','Admin Sintético');
insert into public.vendor_contacts (vendor_id, name, email) values ('11111111-1111-1111-1111-111111111111','Contato Gate','gate@example.com');
\echo '--- hook as supabase_auth_admin'
set role supabase_auth_admin;
\echo 'active contact -> {}'
select public.hook_before_user_created('{"user":{"email":"Gate@Example.com"}}');
\echo 'unknown e-mail -> 403'
select public.hook_before_user_created('{"user":{"email":"intruso@gmail.com"}}')->'error'->>'http_code';
\echo 'no e-mail (phone) -> 403 ; anonymous -> 403'
select public.hook_before_user_created('{"user":{"phone":"+5511999999999"}}')->'error'->>'http_code';
select public.hook_before_user_created('{"user":{"email":"gate@example.com","is_anonymous":true}}')->'error'->>'http_code';
\echo 'supabase_auth_admin cannot read tables directly (error)'
select count(*) from public.vendor_contacts;
reset role;
\echo '--- deactivated contact -> 403'
update public.vendor_contacts set active=false where email='gate@example.com';
set role supabase_auth_admin;
select public.hook_before_user_created('{"user":{"email":"gate@example.com"}}')->'error'->>'http_code';
reset role;
\echo '--- anon / authenticated cannot call the hook (errors)'
set role anon;
select public.hook_before_user_created('{"user":{"email":"x@example.com"}}');
reset role;
set role authenticated;
select public.hook_before_user_created('{"user":{"email":"x@example.com"}}');
\echo '--- analyst cannot add allowlist (error); admin can'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
select public.app_role();
insert into public.signup_allowlist (email, reason) values ('novo.analista@example.com','Novo analista sintético');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select public.app_role();
insert into public.signup_allowlist (email, reason, expires_at) values ('Novo.Analista@Example.com','Novo analista sintético', now() + interval '90 days');
select email, expires_at <= now() + interval '7 days' as capped from public.signup_allowlist;
\echo 'admin deletes are allowed only via RLS delete (checked below by count)'
\echo 'admin cannot edit (error)'
update public.signup_allowlist set reason='mudado';
\echo 'admin aal1 sees nothing'
select set_config('request.jwt.claims','{"aal":"aal1"}',false);
select count(*) from public.signup_allowlist;
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
\echo '--- allowlisted staff: first ok, second 403 (single use)'
set role supabase_auth_admin;
select public.hook_before_user_created('{"user":{"email":"novo.analista@example.com"}}');
select public.hook_before_user_created('{"user":{"email":"novo.analista@example.com"}}')->'error'->>'http_code';
reset role;
select email, used_at is not null as used from public.signup_allowlist;
\echo '--- expired allowlist -> 403'
insert into public.signup_allowlist (email, reason) values ('expirado@example.com','Teste expiração');
alter table public.signup_allowlist disable trigger signup_allowlist_guard;
update public.signup_allowlist set expires_at = now() - interval '1 minute' where email='expirado@example.com';
alter table public.signup_allowlist enable trigger signup_allowlist_guard;
set role supabase_auth_admin;
select public.hook_before_user_created('{"user":{"email":"expirado@example.com"}}')->'error'->>'http_code';
reset role;
\echo '--- audit trail of allowlist'
select action, entity from public.audit_log where entity='signup_allowlist' order by 1;
\echo '--- orphan auth users: admin aal2 sees them; analyst sees none'
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000e1','orfao@gmail.com', now());
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
select email from public.orphan_auth_users();
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select count(*) from public.orphan_auth_users();
reset role;
