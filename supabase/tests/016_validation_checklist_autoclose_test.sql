-- Manual test for migration 016. Run on a THROWAWAY database AFTER the 008-015 tests. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into public.findings (id, vendor_id, title, severity, created_by)
values ('16161616-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','Teste 016 backup sem restauração','alto','00000000-0000-0000-0000-00000000000a');
insert into public.finding_risks (finding_id, risk_id) values ('16161616-0000-4000-8000-000000000001','ae1d931d-c69b-4e92-a70e-ca15b92974cc');
insert into public.remediation_actions (id, finding_id, title, owner_party) values
 ('16161616-0000-4000-8000-0000000000a1','16161616-0000-4000-8000-000000000001','Ação A 016','interno'),
 ('16161616-0000-4000-8000-0000000000a2','16161616-0000-4000-8000-000000000001','Ação B 016','interno');
set role authenticated;
\echo '--- analyst B submits evidence on both actions'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
update public.remediation_actions set status='aguardando_validacao', evidence_note='Relatório sintético de restauração' where id in ('16161616-0000-4000-8000-0000000000a1','16161616-0000-4000-8000-0000000000a2');
\echo '--- admin D validates A: no checklist (error), partial (error), no note (error), ok'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
update public.remediation_actions set status='concluida', validation_note='Evidência conferida e suficiente' where id='16161616-0000-4000-8000-0000000000a1';
update public.remediation_actions set status='concluida', validation_note='Evidência conferida e suficiente', validation_checklist='{"matches":true,"readable":true,"scope":false}' where id='16161616-0000-4000-8000-0000000000a1';
update public.remediation_actions set status='concluida', validation_checklist='{"matches":true,"readable":true,"scope":true}' where id='16161616-0000-4000-8000-0000000000a1';
update public.remediation_actions set status='concluida', validation_note='Evidência conferida e suficiente', validation_checklist='{"matches":true,"readable":true,"scope":true}' where id='16161616-0000-4000-8000-0000000000a1';
reset role;
\echo 'finding still open (action B pending)'
select status from public.findings where id='16161616-0000-4000-8000-000000000001';
select validation_checklist ? 'at' as checklist_gravado from public.remediation_actions where id='16161616-0000-4000-8000-0000000000a1';
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
\echo 'checklist cannot be edited outside validation (kept)'
update public.remediation_actions set validation_checklist='{"x":1}' where id='16161616-0000-4000-8000-0000000000a1';
\echo '--- validate B -> finding auto-closed'
update public.remediation_actions set status='concluida', validation_note='Segunda evidência conferida', validation_checklist='{"matches":true,"readable":true,"scope":true}' where id='16161616-0000-4000-8000-0000000000a2';
reset role;
select validation_checklist ? 'x' as editado from public.remediation_actions where id='16161616-0000-4000-8000-0000000000a1';
select status, closed_by, closure_note from public.findings where id='16161616-0000-4000-8000-000000000001';
\echo 'risk creator notified'
select user_id, kind, title, link from public.notifications where kind='revisar_risco';
\echo 'audit trail of the finding'
select action, after->>'status' from public.audit_log where entity='findings' and entity_id='16161616-0000-4000-8000-000000000001' order by at;
