-- Manual test for migration 009. Run on a THROWAWAY database AFTER 008_findings_sla_test.sql
-- (local Postgres with an auth shim), never on production. Synthetic data only.
\set ON_ERROR_STOP 0
-- Runs after 008_findings_sla_test.sql on the same throwaway database.
\echo '--- existing risk got next_review_at (residual 20 -> 3 months)'
select title, residual_score, next_review_at - (created_at at time zone 'America/Sao_Paulo')::date as dias from public.vendor_risks;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
\echo '--- close finding with no action (expect error)'
update public.findings set status='encerrado', closure_note='Corrigido pelo fornecedor' where control_code='TP-AC-01';
\echo '--- action due after finding SLA (expect error)'
insert into public.remediation_actions (finding_id, title, due_date) select id, 'Ativar MFA', current_date + 400 from public.findings where control_code='TP-AC-01';
\echo '--- action ok (A creates, owner C internal)'
insert into public.remediation_actions (finding_id, title, owner_party, owner_id) select id, 'Ativar MFA para admins', 'interno', '00000000-0000-0000-0000-00000000000c' from public.findings where control_code='TP-AC-01';
select a.status, a.due_date = f.due_date as due_from_finding, f.status as finding_status from public.remediation_actions a join public.findings f on f.id=a.finding_id;
\echo '--- owner C submits evidence'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
update public.remediation_actions set status='aguardando_validacao', evidence_note='Print sintético do MFA ativo' returning status;
\echo '--- owner C tries to validate (expect error: not staff)'
update public.remediation_actions set status='concluida';
\echo '--- owner C tries to change title (expect error)'
update public.remediation_actions set title='Outro título';
\echo '--- analyst A validates (ok: A did not submit, is not owner)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
update public.remediation_actions set status='concluida' returning status, validated_by is not null as v;
\echo '--- now close finding ok'
update public.findings set status='encerrado', closure_note='MFA ativo, validado por outra pessoa' where control_code='TP-AC-01' returning status;
\echo '--- second action: A submits, A validates (expect SoD error)'
insert into public.remediation_actions (finding_id, title, due_date) select id, 'Criptografar base', current_date + 30 from public.findings where control_code='TP-DA-01';
update public.remediation_actions set status='aguardando_validacao', evidence_note='Evidência sintética' where title='Criptografar base';
update public.remediation_actions set status='concluida' where title='Criptografar base';
\echo '--- B returns it without reason (error), then with reason (ok)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
update public.remediation_actions set status='em_andamento' where title='Criptografar base';
update public.remediation_actions set status='em_andamento', validation_note='Evidência não mostra a chave' where title='Criptografar base' returning status;
\echo '--- discard manual finding: creator A cannot (error); B can'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
update public.findings set status='descartado', closure_note='Falso positivo da reunião' where title='Achado manual sintético';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
update public.findings set status='descartado', closure_note='Falso positivo da reunião' where title='Achado manual sintético' returning status;
\echo '--- direct next_review_at change is ignored'
update public.vendor_risks set next_review_at = current_date + 999 returning next_review_at - current_date as dias;
\echo '--- review_risk: target above inherent (error), short note (error), ok'
select public.review_risk((select id from public.vendor_risks limit 1), 2, 5, 5, 5, null, 'Teste de alvo');
select public.review_risk((select id from public.vendor_risks limit 1), 2, 5, 1, 5, current_date + 60, 'curta');
select public.review_risk((select id from public.vendor_risks limit 1), 2, 5, 1, 5, current_date + 60, 'MFA validado reduz probabilidade') - current_date as dias_prox;
select residual_score, target_score, last_review_note from public.vendor_risks;
\echo '--- anon: no access'
reset role; set role anon;
select count(*) from public.remediation_actions;
reset role;
select entity, action, count(*) from public.audit_log where entity in ('remediation_actions','vendor_risks','findings') group by 1,2 order by 1,2;
