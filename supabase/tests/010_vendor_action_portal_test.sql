-- Manual test for migration 010. Run on a THROWAWAY database AFTER the 008 and 009 tests
-- (local Postgres with an auth shim), never on production. Synthetic data only.
\set ON_ERROR_STOP 0
-- Runs after 008 and 009 tests on the same throwaway database.
\echo '--- existing vendor-owned actions became visible'
select title, owner_party, visible_to_vendor, status from public.remediation_actions order by title;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
\echo '--- risk owner C cannot generate link (expect error)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select public.send_action_link('11111111-1111-1111-1111-111111111111');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
\echo '--- analyst generates link twice: first is revoked'
select public.send_action_link('11111111-1111-1111-1111-111111111111') as t1 \gset
select public.send_action_link('11111111-1111-1111-1111-111111111111') as t2 \gset
\echo '--- analyst cannot read token_hash (expect permission denied)'
select token_hash from public.vendor_action_links;
select count(*) filter (where revoked_at is null) as ativos, count(*) as total from public.vendor_action_links;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','',false);
reset role; set role anon;
\echo '--- anon: old link returns null; new link returns only visible actions'
select public.portal_actions_open(:'t1') is null as old_link_dead;
select jsonb_pretty(public.portal_actions_open(:'t2'));
\echo '--- anon: direct table read denied'
select count(*) from public.remediation_actions;
select count(*) from public.vendor_action_links;
\echo '--- anon: short evidence (error), ok submit, resubmit (error)'
select public.portal_action_submit(:'t2', (select (public.portal_actions_open(:'t2')->'actions'->0->>'id')::uuid), 'curta');
select public.portal_action_submit(:'t2', (select (public.portal_actions_open(:'t2')->'actions'->0->>'id')::uuid), 'Relatório sintético de criptografia AES-256');
select public.portal_action_submit(:'t2', (select (public.portal_actions_open(:'t2')->'actions'->0->>'id')::uuid), 'Relatório sintético de criptografia AES-256');
\echo '--- anon: bad token (error)'
select public.portal_action_submit(repeat('a',64), gen_random_uuid(), 'qualquer evidência aqui');
reset role;
select title, status, submitted_via, submitted_by is null as by_vendor from public.remediation_actions order by title;
select actor_role, action from public.audit_log where entity='remediation_actions' order by id desc limit 1;
\echo '--- analyst B validates the vendor evidence'
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
update public.remediation_actions set status='concluida' where title='Criptografar base' returning status;
\echo '--- risk owner C (owner of the action) cannot change visibility (expect error)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
update public.remediation_actions set visible_to_vendor=true where title='Ativar MFA para admins';
reset role;
