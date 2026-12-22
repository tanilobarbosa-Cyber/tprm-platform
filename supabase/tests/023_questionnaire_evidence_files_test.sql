-- Manual test for migration 023. Throwaway database with the storage shim. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
\set V '23232323-0000-4000-8000-000000000001'
\set V2 '23232323-0000-4000-8000-000000000002'
\set Q '23232323-0000-4000-8000-0000000000a1'
\set A '23232323-0000-4000-8000-0000000000b1'
\set U1 '00000000-0000-0000-0000-0000000023f1'
\set U2 '00000000-0000-0000-0000-0000000023f2'
\set AN '00000000-0000-0000-0000-0000000023a1'
insert into auth.users (id, email, email_confirmed_at) values (:'U1','c1@example.com',now()),(:'U2','c2@example.com',now()),(:'AN','an@example.com',now()) on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values (:'AN','analyst','Analista 023') on conflict do nothing;
insert into public.vendors (id, name, service_category, is_demo) values (:'V','Fornecedor 023','SaaS', true),(:'V2','Outro 023','SaaS', true);
insert into public.vendor_contacts (vendor_id, name, email) values (:'V','Contato 023','c1@example.com'),(:'V2','Contato Outro','c2@example.com');
-- link like the first OTP login does (vendor_session)
begin; -- 063: marca de operação vale só na transação e só o dono grava
select private.op_set('app.vendor_link', 'on');
update public.vendor_contacts set user_id = :'U1' where email='c1@example.com';
update public.vendor_contacts set user_id = :'U2' where email='c2@example.com';
select private.op_set('app.vendor_link', 'off');
commit;
insert into public.questionnaires (id, name, vendor_id, framework_ids) values (:'Q','Q 023',:'V', array[gen_random_uuid()]);
insert into public.questionnaire_items (questionnaire_id, position, code, domain, title, question, weight, refs, requirement_ids) values
 (:'Q',1,'T-1','governanca','Pol','Tem política?',3,'{}','{}'),(:'Q',2,'T-2','acesso','MFA','Usa MFA?',3,'{}','{}');
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, is_demo)
 values (:'A',:'Q',:'V','Contato 023','c1@example.com', current_date+10,'enviado', true);

set role authenticated;
select set_config('request.jwt.claim.sub',:'U1',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
\echo '--- contact opens: 2 items, editable t'
select jsonb_array_length(public.vendor_assessment_open(:'A')->'items') as itens, public.vendor_assessment_open(:'A')->>'editable' as editavel;
\echo '--- saves Sim on 1 and N/A on 2'
select public.vendor_assessment_save(:'A',1,'sim','','Política aprovada 2026','');
select public.vendor_assessment_save(:'A',2,'na','','','Não há acesso remoto ao serviço');
\echo 'question 9 (error: Pergunta inexistente)'
select public.vendor_assessment_save(:'A',9,'sim','','x','');
\echo '--- submit without file (error: 1 resposta(s) Sim/Parcial sem arquivo)'
select public.vendor_assessment_submit(:'A');
\echo '--- upload: bad path (error), question 9 (error), ok x3, 4th (error)'
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias','q/'||:'A'||'/1/politica.pdf',:'U1','{"mimetype":"application/pdf","size":10}');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias','q/'||:'A'||'/9/11111111-aaaa-4aaa-8aaa-000000000001.pdf',:'U1','{"mimetype":"application/pdf","size":10}');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias','q/'||:'A'||'/1/11111111-aaaa-4aaa-8aaa-000000000001.pdf',:'U1','{"mimetype":"application/pdf","size":10}');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias','q/'||:'A'||'/1/11111111-aaaa-4aaa-8aaa-000000000002.png',:'U1','{"mimetype":"image/png","size":10}');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias','q/'||:'A'||'/1/11111111-aaaa-4aaa-8aaa-000000000003.png',:'U1','{"mimetype":"image/png","size":10}');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias','q/'||:'A'||'/1/11111111-aaaa-4aaa-8aaa-000000000004.png',:'U1','{"mimetype":"image/png","size":10}');
\echo '--- register: bad hash (error), ok'
select public.register_answer_evidence('q/'||:'A'||'/1/11111111-aaaa-4aaa-8aaa-000000000001.pdf','x.pdf','zz');
select public.register_answer_evidence('q/'||:'A'||'/1/11111111-aaaa-4aaa-8aaa-000000000001.pdf',E'../Política\n.pdf',repeat('a',64)) is not null as registrado;
select jsonb_array_length(public.vendor_assessment_open(:'A')->'files') as arquivos, public.vendor_assessment_open(:'A')->'files'->0->>'file_name' as nome;
select public.evidence_file_path((public.vendor_assessment_open(:'A')->'files'->0->>'id')::uuid)->>'name' as contato_baixa;

\echo '--- other vendor contact: cannot open, save, upload, register, read'
select set_config('request.jwt.claim.sub',:'U2',false);
select public.vendor_assessment_open(:'A') is null as nao_abre;
select public.vendor_assessment_save(:'A',1,'nao','','','');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias','q/'||:'A'||'/2/11111111-aaaa-4aaa-8aaa-000000000005.pdf',:'U2','{"mimetype":"application/pdf","size":10}');
select public.register_answer_evidence('q/'||:'A'||'/1/11111111-aaaa-4aaa-8aaa-000000000002.png','y.png',repeat('b',64));
select count(*) as objetos_visiveis from storage.objects where name like 'q/%';
reset role;
select id as fid from public.answer_evidence_files limit 1 \gset
set role authenticated;
select public.evidence_file_path(:'fid') is null as outro_sem_acesso;

\echo '--- anon link: portal_submit also blocks when Sim has no file (after a Parcial without file on 2)'
select set_config('request.jwt.claim.sub',:'U1',false);
select public.vendor_assessment_save(:'A',2,'parcial','','MFA em 80% das contas','');
select public.vendor_assessment_submit(:'A');
\echo 'expected above: error 1 resposta(s) Sim/Parcial sem arquivo'
select public.vendor_assessment_save(:'A',2,'na','','','Não há acesso remoto ao serviço');
\echo '--- submit ok'
select public.vendor_assessment_submit(:'A');
select public.vendor_assessment_open(:'A')->>'status' as status, public.vendor_assessment_open(:'A')->>'editable' as editavel;
\echo 'after submit: save (error), upload (error)'
select public.vendor_assessment_save(:'A',1,'nao','','','');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias','q/'||:'A'||'/2/11111111-aaaa-4aaa-8aaa-000000000006.pdf',:'U1','{"mimetype":"application/pdf","size":10}');

\echo '--- staff reads files; cannot change them'
select set_config('request.jwt.claim.sub',:'AN',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
select position, file_name, mime from public.answer_evidence_files;
select public.evidence_file_path(:'fid')->>'path' like 'q/%' as staff_path;
update public.answer_evidence_files set file_name='x';
delete from public.answer_evidence_files;
\echo 'staff is not a contact: cannot use vendor functions (error / null)'
select public.vendor_assessment_open(:'A') is null as staff_null;
reset role;
\echo 'even SQL Editor cannot change a registered file (error)'
update public.answer_evidence_files set file_name='x';
select action, entity from public.audit_log where entity='answer_evidence_files';
set role anon;
\echo 'anon (errors)'
select public.vendor_assessment_open(:'A');
select public.register_answer_evidence('a','b','c');
reset role;
