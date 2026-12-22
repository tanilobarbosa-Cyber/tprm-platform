-- UX-1 (migração 076): devolver ao fornecedor exige motivo; o motivo vai para a trilha,
-- para o aviso do fornecedor e para o questionário dele. Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001']) as a \gset
select t_fill(:'a','sim');
insert into vendor_contacts(vendor_id, name, email, active)
select vendor_id, 'Contato Sint', 'contato.r53@example.com', true from assessments where id = :'a';

set role authenticated; select t_as('0b');
select t_ok(t_errmsg($$select review_assessment('$$||:'a'||$$', 'devolver')$$) like 'Para devolver ao fornecedor%',
            'Devolver sem motivo pelo caminho antigo é recusado');
select t_ok(t_errmsg($$select return_assessment('$$||:'a'||$$', 'curto')$$) like 'Motivo da devolução%',
            'Motivo com menos de 10 caracteres é recusado');
select return_assessment(:'a', '  Falta a evidência do controle de backup (sintético).  ');
reset role;

select t_ok((select status = 'em_andamento' and submitted_at is null and returned_by = '00000000-0000-0000-0000-00000000000b'
               and return_reason = 'Falta a evidência do controle de backup (sintético).' from assessments where id = :'a'),
            'Devolução grava status, motivo sem espaços nas pontas e quem devolveu');
select t_ok((select count(*) from audit_log where entity = 'assessments' and entity_id = :'a' and action = 'UPDATE'
               and after->>'return_reason' like 'Falta a evidência%') = 1,
            'O motivo da devolução fica na trilha de auditoria');
select t_ok((select count(*) from notifications where ref_id = :'a' and kind = 'questionario_devolvido'
               and body like 'Motivo: Falta a evidência%') >= 1,
            'O fornecedor recebe o aviso com o motivo');

set role authenticated; select t_as('0f');
select t_ok(t_errmsg($$select return_assessment('$$||:'a'||$$', 'motivo sintetico longo')$$) like 'Somente analista%',
            'Dono do negócio não devolve questionário');
reset role;
set role anon;
select t_ok(t_err($$select return_assessment('$$||:'a'||$$', 'motivo sintetico longo')$$), 'Anônimo não chama a função');
reset role;
set role authenticated; select t_as('0b');
select t_ok(t_errmsg($$select return_assessment('$$||:'a'||$$', 'motivo sintetico longo')$$) like 'Esta avaliação não está no status certo%',
            'Devolver de novo com o questionário em andamento é recusado');
reset role;
select t_ok(pg_get_functiondef('vendor_assessment_open(uuid)'::regprocedure) like '%return_reason%',
            'O questionário do fornecedor traz o motivo da devolução');
