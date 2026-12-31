-- Prova da migração 108 (envio da correção) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Entregas: ninguém grava direto' as item,
       has_table_privilege('authenticated', 'public.action_submissions', 'select')
       and not has_table_privilege('authenticated', 'public.action_submissions', 'insert')
       and not has_table_privilege('authenticated', 'public.action_submissions', 'update')
       and not has_table_privilege('authenticated', 'public.action_submissions', 'delete')
       and not has_table_privilege('anon', 'public.action_submissions', 'select')
       and (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.action_submissions'::regclass) as ok
union all
select 2, 'Toda correção em análise tem a entrega guardada',
       not exists (select 1 from public.remediation_actions a where a.status = 'aguardando_validacao'
                    and not exists (select 1 from public.action_submissions s where s.action_id = a.id and s.outcome is null))
union all
select 3, 'Sem arquivo, só com o motivo de quem valida',
       pg_get_functiondef('public.remediation_actions_validation_check()'::regprocedure) like '%Correção sem arquivo%'
       and has_column_privilege('authenticated', 'public.remediation_actions', 'no_file_reason', 'update')
union all
select 4, 'A entrega parcial segue a mesma regra',
       has_function_privilege('authenticated', 'public.validate_action_partial(uuid,jsonb,text,text,date,text)', 'execute')
       and not has_function_privilege('anon', 'public.validate_action_partial(uuid,jsonb,text,text,date,text)', 'execute')
       and to_regprocedure('public.validate_action_partial(uuid,jsonb,text,text,date)') is null
union all
select 5, 'O texto devolvido não volta igual, e cada entrega é registrada',
       (select count(*) = 2 from pg_trigger where tgrelid = 'public.remediation_actions'::regclass
         and tgname in ('remediation_actions_resubmit', 'remediation_actions_log_submission') and tgenabled <> 'D')
union all
select 6, 'O portal mostra cada entrega, sem o parecer interno',
       pg_get_functiondef('public.vendor_action_open(uuid)'::regprocedure) like '%submissions%'
       and pg_get_functiondef('public.vendor_action_open(uuid)'::regprocedure) like '%when x.outcome = ''devolvida'' then x.decision_note%'
order by 1;
