-- Prova da migração 101 (validade da decisão e veto) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Tarefa do veto: só função grava, anônimo sem acesso' as item,
       (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.vendor_veto_tasks'::regclass)
       and not has_table_privilege('authenticated', 'public.vendor_veto_tasks', 'insert, update, delete')
       and not has_table_privilege('anon', 'public.vendor_veto_tasks', 'select')
       and not has_function_privilege('anon', 'public.close_veto_task(uuid,text,text)', 'execute')
       and has_function_privilege('authenticated', 'public.close_veto_task(uuid,text,text)', 'execute') as ok
union all
select 2, 'Todo veto em vigor tem tarefa (' || (select count(*) from public.vendor_veto_tasks where status = 'aberta') || ' abertas)',
       not exists (select 1 from public.vendor_decisions d join public.vendors v on v.id = d.vendor_id
                    where d.status = 'vigente' and d.verdict = 'vetado' and v.status <> 'encerrado'
                      and not exists (select 1 from public.vendor_veto_tasks t where t.vendor_id = d.vendor_id and t.status <> 'cancelada'))
union all
select 3, 'A decisão vale até a data que chega primeiro (plano, aceite, exceção ou reavaliação)',
       pg_get_functiondef('public.decision_activate(uuid)'::regprocedure) like '%validity_basis = v_basis%'
       and not has_function_privilege('authenticated', 'public.decision_activate(uuid)', 'execute')
union all
select 4, 'Quem decide vê as datas e o aviso de concentração sem plano de saída',
       pg_get_functiondef('public.decision_context(uuid)'::regprocedure) like '%vendor_exit_gaps%'
       and pg_get_functiondef('public.decide_vendor(uuid,text,text)'::regprocedure) like '%vendor_exit_gaps%'
union all
select 5, 'Texto e número do limite de privacidade combinam',
       (select statement not like '%acima de baixo exige%' from public.risk_appetite where category = 'privacidade' and status = 'vigente')
union all
select 6, 'A tarefa do veto entra na trilha de auditoria',
       exists (select 1 from pg_trigger where tgrelid = 'public.vendor_veto_tasks'::regclass and tgname = 'vendor_veto_tasks_audit' and tgenabled <> 'D')
order by 1;
