-- Prova da migração 096 (travas de integridade) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Origem do risco só pelo banco' as item,
       pg_get_functiondef('public.vendor_risks_core_guard()'::regprocedure) like '%app.risk_origin%'
       and pg_get_functiondef('public.open_mandatory_risk(uuid,smallint)'::regprocedure) like '%app.risk_origin%'
       and pg_get_functiondef('public.conclude_ripd_screening(uuid,text,integer,integer)'::regprocedure) like '%app.risk_origin%' as ok
union all
select 2, 'Nenhum risco de controle obrigatório com origem fora do padrão (' || count(*) || ' conferidos)',
       coalesce(bool_and(r.title like 'Controle obrigatório não atendido:%'), true)
  from public.vendor_risks r where r.source_ref like 'controle_obrigatorio:%'
union all
select 3, 'Marca de demonstração travada, e fornecedor real não se apaga',
       exists (select 1 from pg_trigger where tgname = 'vendors_demo_guard' and tgenabled <> 'D')
       and exists (select 1 from pg_policies where tablename = 'vendors' and policyname = 'vendors_delete_admin' and qual like '%is_demo%')
union all
select 4, 'Prova e parecer da ação congelados; aceite nasce sem nota',
       pg_get_functiondef('public.remediation_actions_guard()'::regprocedure) like '%A evidência enviada não muda%'
       and pg_get_functiondef('public.risk_acceptances_guard()'::regprocedure) like '%new.decision_note := null%'
union all
select 5, 'Complemento lido só no escopo',
       (select bool_and(qual like '%can_see_assessment%') from pg_policies where tablename = 'assessment_complements' and cmd = 'SELECT')
       and not has_function_privilege('authenticated', 'public.complement_missing_positions(uuid)', 'execute')
union all
select 6, 'Decisão vigente só responde no escopo',
       pg_get_functiondef('public.vendor_has_valid_decision(uuid)'::regprocedure) like '%can_see_vendor%'
order by 1;
