-- Prova da migração 088 (UX-17b, Solicitações) no SQL Editor da homologação.
-- Esperado: 4 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, '"Não sei" em dados pessoais é aceito (coluna pode ficar vazia)' as item,
       (select not attnotnull from pg_attribute
         where attrelid = 'public.vendor_requests'::regclass and attname = 'handles_personal_data') as ok
union all
select 2, 'Aceitar trata "Não sei" como dado pessoal',
       pg_get_functiondef('public.start_vendor_assessment(uuid)'::regprocedure) like '%coalesce(v_req.handles_personal_data, true)%'
union all
select 3, 'Recusar avisa quem pediu (gatilho e tipo de aviso novos)',
       exists (select 1 from pg_trigger where tgrelid = 'public.vendor_requests'::regclass and tgname = 'vendor_requests_notify_refused')
       and pg_get_constraintdef((select oid from pg_constraint where conname = 'notifications_kind_check')) like '%solicitacao_recusada%'
union all
select 4, 'O aviso só é criado pelo gatilho (função fechada para a equipe e para anônimo)',
       not has_function_privilege('authenticated', 'private.notify_request_refused()', 'execute')
       and not has_function_privilege('anon', 'private.notify_request_refused()', 'execute')
order by 1;
