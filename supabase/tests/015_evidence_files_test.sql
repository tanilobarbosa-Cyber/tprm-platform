-- Manual test for migration 015. Run on a THROWAWAY database AFTER the 008-014 tests,
-- with a storage shim (schema storage, tables buckets/objects with RLS). Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
\echo '--- bucket is private with limits'
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id='evidencias';
\set act '4a07e6f8-0780-46ee-af7b-9533b7442a56'
\set done '5f7e34ab-a0fd-40ec-a967-792e30d49ac9'
set role authenticated;
\echo '--- vendor F4 (vendor 1) uploads to own open action: ok'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f4',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias', :'act' || '/11111111-aaaa-4aaa-8aaa-000000000001.pdf', '00000000-0000-0000-0000-0000000000f4', '{"mimetype":"application/pdf","size":12345}');
\echo 'bad path name (error)'
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias', :'act' || '/relatorio.pdf', '00000000-0000-0000-0000-0000000000f4', '{"mimetype":"application/pdf","size":1}');
\echo 'concluded action (error)'
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias', :'done' || '/11111111-aaaa-4aaa-8aaa-000000000002.pdf', '00000000-0000-0000-0000-0000000000f4', '{"mimetype":"application/pdf","size":1}');
\echo 'vendor cannot update / delete its file (0 rows)'
update storage.objects set name = name || 'x' where bucket_id='evidencias';
delete from storage.objects where bucket_id='evidencias';
\echo '--- register: bad hash (error), ok, again (error: unique)'
select public.register_evidence_file(:'act' || '/11111111-aaaa-4aaa-8aaa-000000000001.pdf', 'Relatório de teste.pdf', 'xyz');
select public.register_evidence_file(:'act' || '/11111111-aaaa-4aaa-8aaa-000000000001.pdf', E'../Relatório\nde teste.pdf', repeat('a',64)) is not null as registrado;
select public.register_evidence_file(:'act' || '/11111111-aaaa-4aaa-8aaa-000000000001.pdf', 'dup.pdf', repeat('a',64));
\echo 'vendor sees own files; cannot read table directly (0 or error)'
select jsonb_array_length(public.vendor_evidence_files()) as meus_arquivos, public.vendor_evidence_files()->0->>'file_name' as nome;
select count(*) from public.evidence_files;
select public.evidence_file_path((select (public.vendor_evidence_files()->0->>'id')::uuid))->>'name' as path_ok;
\echo '--- other vendor F2: cannot upload, read or register on vendor 1 action'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',false);
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias', :'act' || '/11111111-aaaa-4aaa-8aaa-000000000003.pdf', '00000000-0000-0000-0000-0000000000f2', '{"mimetype":"application/pdf","size":1}');
select count(*) as objetos_visiveis from storage.objects where bucket_id='evidencias';
select public.register_evidence_file(:'act' || '/11111111-aaaa-4aaa-8aaa-000000000001.pdf', 'x.pdf', repeat('b',64));
select jsonb_array_length(public.vendor_evidence_files()) as arquivos_vendor2;
reset role;
select f.id as fid from public.evidence_files f limit 1 \gset
set role authenticated;
select public.evidence_file_path(:'fid') is null as sem_acesso;
\echo '--- staff (aal2): reads table and path; cannot upload (not a contact)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
select file_name, mime, size_bytes, uploaded_via from public.evidence_files;
select public.evidence_file_path(:'fid')->>'path' is not null as staff_path;
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias', :'act' || '/11111111-aaaa-4aaa-8aaa-000000000004.pdf', '00000000-0000-0000-0000-00000000000a', '{"mimetype":"application/pdf","size":1}');
\echo 'staff cannot change / delete registered file (errors)'
update public.evidence_files set file_name='x';
delete from public.evidence_files;
reset role;
\echo 'even SQL Editor cannot change it (error)'
update public.evidence_files set file_name='x';
\echo '--- register with object owned by someone else (error)'
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('evidencias', :'act' || '/11111111-aaaa-4aaa-8aaa-000000000005.png', '00000000-0000-0000-0000-0000000000f2', '{"mimetype":"image/png","size":10}');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f4',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
select public.register_evidence_file(:'act' || '/11111111-aaaa-4aaa-8aaa-000000000005.png', 'x.png', repeat('c',64));
\echo '--- 5-file limit: 4 more uploads -> 5th object in folder blocks the next'
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('evidencias', :'act' || '/11111111-aaaa-4aaa-8aaa-000000000006.png', '00000000-0000-0000-0000-0000000000f4', '{"mimetype":"image/png","size":10}');
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('evidencias', :'act' || '/11111111-aaaa-4aaa-8aaa-000000000007.png', '00000000-0000-0000-0000-0000000000f4', '{"mimetype":"image/png","size":10}');
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('evidencias', :'act' || '/11111111-aaaa-4aaa-8aaa-000000000008.png', '00000000-0000-0000-0000-0000000000f4', '{"mimetype":"image/png","size":10}');
\echo 'sixth (error)'
insert into storage.objects (bucket_id, name, owner_id, metadata) values
 ('evidencias', :'act' || '/11111111-aaaa-4aaa-8aaa-000000000009.png', '00000000-0000-0000-0000-0000000000f4', '{"mimetype":"image/png","size":10}');
\echo '--- submit with comment; then uploads closed'
select public.vendor_action_submit(:'act', 'Teste de restauração executado em ambiente sintético', repeat('x', 1001));
select public.vendor_action_submit(:'act', 'Teste de restauração executado em ambiente sintético', 'Relatório anexo, página 2');
reset role;
select status, evidence_comment from public.remediation_actions where id = :'act';
select action, entity from public.audit_log where entity in ('evidence_files') order by 1;
