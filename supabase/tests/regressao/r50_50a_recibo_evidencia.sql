-- Etapa 5.0a aplicação (migração 073): recibo assinado da evidência e link interno seguro.
-- Falha sem a 073 (as funções aceitavam SHA e tipo inventados) e passa com ela. Só dados sintéticos.
\set ON_ERROR_STOP 1

-- HMAC confere com o vetor 2 da RFC 4231 (mesmo cálculo do createHmac do Node)
select t_ok(encode(private.hmac_sha256(convert_to('Jefe', 'UTF8'), convert_to('what do ya want for nothing?', 'UTF8')), 'hex')
            = '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843', 'HMAC-SHA256 igual à RFC 4231');

-- Cenário: risco aberto de um fornecedor, arquivo do analista no Storage
set role authenticated; select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type,t_access_level,t_business_crit,t_volume, integration_answer_analyst, business_owner_id, created_by)
values ('Vend Recibo Ltda','SaaS','saas','pessoal','dados','media','medio','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id,existing_controls,created_by)
select id,'Risco para encerrar (sint)','seguranca',3,3,2,2,'00000000-0000-0000-0000-00000000000f','Controle sintético descrito','00000000-0000-0000-0000-00000000000b'
  from vendors where name='Vend Recibo Ltda' returning id as r \gset
reset role;
select 'r/' || :'r' || '/' || gen_random_uuid() || '.pdf' as p \gset
insert into storage.objects(bucket_id, name, owner, owner_id, metadata)
values ('evidencias', :'p', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', '{"mimetype":"application/pdf","size":1200}');
select encode(sha256('pdf sintetico'::bytea), 'hex') as sha \gset

-- Sem chave cadastrada: envio fechado (falha segura)
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format($q$select close_vendor_risk(%L, 'Dados devolvidos e apagados pelo operador', null, %L, 'cert.pdf', %L, %L)$q$,
              :'r', :'p', :'sha', repeat('0', 64))) like 'Envio de evidência indisponível%', 'Sem chave: recusa');

-- Chave: só pelo SQL Editor
select t_ok(t_err('select rotate_evidence_receipt_key()'), 'Chave: analista não gera pela API');
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false) \g /dev/null
select rotate_evidence_receipt_key() as k \gset
select t_ok(:'k' ~ '^[0-9a-f]{64}$', 'Chave: 64 hex, gerada pelo dono do banco');
select t_ok((select count(*) from audit_log where entity = 'evidence_receipt_keys') = 1, 'Chave: troca fica na trilha (sem o valor)');
select t_ok((select after::text not like '%' || :'k' || '%' from audit_log where entity = 'evidence_receipt_keys'), 'Chave: valor não vai para a trilha');
select encode(private.hmac_sha256(decode(:'k', 'hex'), convert_to(:'p' || '|' || :'sha' || '|pdf', 'UTF8')), 'hex') as rc \gset

-- Recibo inventado ou de outro arquivo: recusa
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format($q$select close_vendor_risk(%L, 'Dados devolvidos e apagados pelo operador', null, %L, 'cert.pdf', %L, %L)$q$,
              :'r', :'p', repeat('a', 64), :'rc')) like '%recibo do servidor não confere%', 'G-05: SHA inventado com recibo de outro valor recusa');
select t_ok(t_errmsg(format($q$select close_vendor_risk(%L, 'Dados devolvidos e apagados pelo operador', null, %L, 'cert.pdf', %L, null)$q$,
              :'r', :'p', :'sha')) like '%recibo do servidor não confere%', 'G-05: sem recibo recusa');
-- A função antiga (sem recibo) saiu da API
select t_ok(t_err(format($q$select private.close_vendor_risk(%L, 'Dados devolvidos e apagados pelo operador', null, %L, 'cert.pdf', %L)$q$,
              :'r', :'p', :'sha')), 'G-05: versão antiga fora da API');
select t_ok(not has_function_privilege('authenticated', 'private.register_evidence_file(text,text,text)', 'execute')
            and not has_function_privilege('authenticated', 'private.register_answer_evidence(text,text,text)', 'execute')
            and not has_function_privilege('anon', 'public.register_evidence_file(text,text,text,text)', 'execute'),
            'G-05: registros antigos fora da API; novos fora do anônimo');

-- Tipo declarado diferente do tipo conferido: recusa
reset role;
update storage.objects set metadata = '{"mimetype":"image/png","size":1200}' where name = :'p';
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format($q$select close_vendor_risk(%L, 'Dados devolvidos e apagados pelo operador', null, %L, 'cert.pdf', %L, %L)$q$,
              :'r', :'p', :'sha', :'rc')) like '%tipo declarado não é o tipo do arquivo%', 'G-05: tipo declarado pelo navegador diferente recusa');
reset role;
update storage.objects set metadata = '{"mimetype":"application/pdf","size":1200}' where name = :'p';

-- Recibo certo: encerra e grava o SHA conferido
set role authenticated; select t_as('0b');
select close_vendor_risk(:'r', 'Dados devolvidos e apagados pelo operador', null, :'p', 'cert.pdf', :'sha', :'rc');
-- 097 (R1): encerra quando o dono assina; o arquivo fica preso ao pedido
select id as q from risk_closure_requests where risk_id = :'r' and status = 'pendente' \gset
select t_as('0f');
select decide_risk_closure(:'q', 'owner', true, 'Certificado sintético conferido');
reset role;
select t_ok((select r.status = 'encerrado' and f.request_id = :'q' and f.sha256 = :'sha' and f.mime = 'application/pdf'
               from vendor_risks r join risk_closure_files f on f.risk_id = r.id where r.id = :'r'), 'G-05: com recibo válido encerra com o SHA do servidor');

-- G-11: link de notificação não sai do site
select t_ok(t_err($q$insert into notifications(kind, title, link, user_id) values ('acao_nova', 'teste', '//evil.example', '00000000-0000-0000-0000-00000000000b')$q$),
            'G-11: link "//host" recusado');
select t_ok(t_err($q$insert into notifications(kind, title, link, user_id) values ('acao_nova', 'teste', '/\evil.example', '00000000-0000-0000-0000-00000000000b')$q$),
            'G-11: link "/\host" recusado');
