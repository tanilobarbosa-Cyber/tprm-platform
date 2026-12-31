-- Prova da migração 109 (resultado no portal) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Contestações: ninguém grava direto' as item,
       has_table_privilege('authenticated', 'public.action_disputes', 'select')
       and not has_table_privilege('authenticated', 'public.action_disputes', 'insert')
       and not has_table_privilege('authenticated', 'public.action_disputes', 'update')
       and not has_table_privilege('authenticated', 'public.action_disputes', 'delete')
       and not has_table_privilege('anon', 'public.action_disputes', 'select')
       and (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.action_disputes'::regclass) as ok
union all
select 2, 'Contestar, responder e retirar só com login',
       has_function_privilege('authenticated', 'public.vendor_action_dispute(uuid,text)', 'execute')
       and has_function_privilege('authenticated', 'public.decide_action_dispute(uuid,boolean,text)', 'execute')
       and has_function_privilege('authenticated', 'public.vendor_action_withdraw(uuid)', 'execute')
       and not has_function_privilege('anon', 'public.vendor_action_dispute(uuid,text)', 'execute')
       and not has_function_privilege('anon', 'public.decide_action_dispute(uuid,boolean,text)', 'execute')
       and not has_function_privilege('anon', 'public.vendor_action_withdraw(uuid)', 'execute')
union all
select 3, 'O resultado do portal só traz o combinado (sem nota, parecer ou exceção)',
       not exists (select 1 from public.vendor_decisions d, lateral jsonb_object_keys(private.vendor_result(d.assessment_id)) k
                    where d.assessment_id is not null and k not in ('outcome', 'decided_at', 'valid_until', 'current'))
union all
select 4, 'Decisão avisa o contato, e a contestação fecha com a ação',
       (select count(*) = 2 from pg_trigger where tgname in ('vendor_decisions_tell_vendor', 'remediation_actions_close_dispute') and tgenabled <> 'D')
union all
select 5, 'O pedido ao fornecedor é escrito só na criação da ação',
       has_column_privilege('authenticated', 'public.remediation_actions', 'vendor_brief', 'insert')
       and not has_column_privilege('authenticated', 'public.remediation_actions', 'vendor_brief', 'update')
union all
select 6, 'Cada contestação entra na trilha, e só uma fica aberta por correção',
       exists (select 1 from pg_trigger where tgrelid = 'public.action_disputes'::regclass and tgname = 'action_disputes_audit' and tgenabled <> 'D')
       and to_regclass('public.action_disputes_one_open') is not null
order by 1;
