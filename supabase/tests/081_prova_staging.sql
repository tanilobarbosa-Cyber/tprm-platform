-- Prova da migração 081 na homologação (só leitura, um SELECT). Esperado: ok = true nas 6 linhas.
select 1 as linha, 'Tabela de pedidos de complemento com RLS forçada e trilha' as item,
       (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.assessment_complements'::regclass)
       and exists (select 1 from pg_trigger where tgrelid = 'public.assessment_complements'::regclass and tgname = 'assessment_complements_audit') as ok
union all
select 2, 'Pedir complemento existe e não abre para anônimo',
       to_regprocedure('public.request_complement(uuid, int[], text, date)') is not null
       and not has_function_privilege('anon', 'public.request_complement(uuid, int[], text, date)', 'execute')
union all
select 3, 'Trava no banco: respostas e arquivos fora do pedido são recusados',
       exists (select 1 from pg_trigger where tgrelid = 'public.assessment_answers'::regclass and tgname = 'assessment_answers_complement_lock')
       and exists (select 1 from pg_trigger where tgrelid = 'public.answer_evidence_files'::regclass and tgname = 'answer_evidence_files_complement_lock')
union all
select 4, 'Integração travada e limite de arquivos maior na pergunta pedida',
       pg_get_functiondef('public.vendor_set_integration(text, text[])'::regprocedure) like '%assessment_complements%'
       and pg_get_functiondef('public.can_upload_evidence(text)'::regprocedure) like '%answer_file_limit%'
union all
select 5, 'Questionário do fornecedor traz o pedido aberto',
       pg_get_functiondef('public.vendor_assessment_open(uuid)'::regprocedure) like '%''complement''%'
union all
select 6, 'Sino separa visto de lido',
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'notifications' and column_name = 'seen_at')
       and to_regprocedure('public.mark_notifications_seen()') is not null
       and pg_get_functiondef('public.my_notifications()'::regprocedure) like '%''new''%'
order by 1;
