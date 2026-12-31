-- Prova da migração 098 (vida do achado) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Prorrogar de novo vira pedido ao CISO' as item,
       pg_get_function_result('public.extend_finding(uuid,date,text)'::regprocedure) = 'text'
       and pg_get_functiondef('public.decide_finding_extension(uuid,boolean,text)'::regprocedure) like '%app_role() = ''ciso''%' as ok
union all
select 2, 'Gravidade que sobe traz o menor prazo, contado de hoje',
       pg_get_functiondef('public.findings_guard()'::regprocedure) like '%least(old.due_date, v_today + public.finding_sla_days(new.severity))%'
union all
select 3, 'Risco ligado pede revisão, e achado não se liga a risco menor que ele',
       (select count(*) = 1 from pg_trigger where tgname = 'findings_severity_changed' and tgenabled <> 'D')
       and pg_get_functiondef('public.finding_risks_same_vendor()'::regprocedure) like '%severity_floor%'
union all
select 4, 'Achado fechado não muda; reabrir só por função (' || (select count(*) from public.findings where status in ('encerrado', 'descartado')) || ' fechados)',
       pg_get_functiondef('public.findings_guard()'::regprocedure) like '%Achado encerrado não muda%'
       and not has_function_privilege('anon', 'public.reopen_finding(uuid,text)', 'execute')
union all
select 5, 'Pedido e histórico só por função, com trilha',
       not has_table_privilege('authenticated', 'public.finding_events', 'insert,update,delete')
       and not has_table_privilege('authenticated', 'public.finding_extension_requests', 'insert,update,delete')
       and (select count(*) = 2 from pg_trigger where tgname in ('finding_events_audit', 'finding_extension_requests_audit') and tgenabled <> 'D')
union all
select 6, 'Motivo para achado grave sem risco só por função',
       not has_column_privilege('authenticated', 'public.findings', 'risk_waiver_reason', 'update')
       and not has_function_privilege('anon', 'public.waive_finding_risk(uuid,text)', 'execute')
order by 1;
