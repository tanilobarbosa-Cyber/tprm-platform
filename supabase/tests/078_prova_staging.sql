-- Prova da migração 078 na homologação (só leitura, um SELECT). Esperado: ok = true nas 4 linhas.
select 1 as linha, 'Tipo de aviso novo: aprovação pendente' as item,
       pg_get_constraintdef((select oid from pg_constraint where conname = 'notifications_kind_check')) like '%aprovacao_pendente%' as ok
union all
select 2, 'Seis gatilhos avisam quem aprova',
       (select count(*) from pg_trigger where tgname like '%_notify_approvers' and not tgisinternal) = 6
union all
select 3, 'A fila de e-mail devolve tipo e prazo',
       pg_get_function_result('public.claim_email_outbox(text,int)'::regprocedure) like '%kind text, due date%'
union all
select 4, 'A função de aviso não abre para o app',
       not has_function_privilege('authenticated', 'private.notify_approvers(text[],uuid,uuid,text,text,text,uuid)', 'execute')
       and not has_function_privilege('anon', 'private.notify_approvers(text[],uuid,uuid,text,text,text,uuid)', 'execute')
order by 1;
