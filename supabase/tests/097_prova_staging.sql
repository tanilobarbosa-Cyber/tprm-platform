-- Prova da migração 097 (encerramento e nota do risco) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Encerrar risco registra pedido, com prova' as item,
       pg_get_functiondef('private.close_vendor_risk(uuid,text,text,text,text,text)'::regprocedure) like '%insert into public.risk_closure_requests%'
       and pg_get_functiondef('private.close_vendor_risk(uuid,text,text,text,text,text)'::regprocedure) not like '%app.risk_close%' as ok
union all
select 2, 'Pedido e assinatura só por função, com trilha',
       not has_table_privilege('authenticated', 'public.risk_closure_requests', 'insert,update,delete')
       and not has_table_privilege('authenticated', 'public.risk_closure_approvals', 'insert,update,delete')
       and not has_function_privilege('anon', 'public.decide_risk_closure(uuid,text,boolean,text)', 'execute')
       and (select count(*) = 2 from pg_trigger where tgname in ('risk_closure_requests_audit', 'risk_closure_approvals_audit') and tgenabled <> 'D')
union all
select 3, 'A mesma alçada no aceite e no encerramento (' || count(*) || ' riscos abertos conferidos)',
       coalesce(bool_and('owner' = any (private.risk_required_levels(r.id))
         and ('committee' = any (private.risk_required_levels(r.id)))
             = (r.residual_score >= 20 or coalesce(v.is_critical, false) or r.residual_score > coalesce(public.appetite_for(r.category), 25))), true)
       and pg_get_functiondef('public.risk_acceptances_guard()'::regprocedure) like '%risk_required_levels%'
  from public.vendor_risks r left join public.vendors v on v.id = r.vendor_id where r.status <> 'encerrado'
union all
select 4, 'Risco encerrado não recebe ação nem aceite',
       pg_get_functiondef('public.remediation_actions_guard()'::regprocedure) like '%Risco encerrado não recebe nova ação%'
       and pg_get_functiondef('public.risk_acceptances_guard()'::regprocedure) like '%Risco encerrado não recebe aceite%'
union all
select 5, 'Nota que entra no apetite pede segunda pessoa',
       pg_get_functiondef('public.review_risk(uuid,integer,integer,integer,integer,date,text,integer,integer,text,text)'::regprocedure) like '%enters_appetite%'
union all
select 6, 'Risco não nasce abaixo da gravidade nem com nota sem conferência',
       (select count(*) = 2 from pg_trigger where tgname in ('vendor_risks_a_birth_guard', 'vendor_risks_birth_request') and tgenabled <> 'D')
       and to_regprocedure('public.promote_finding(uuid,text,integer,integer)') is null
       and to_regprocedure('public.promote_finding(uuid,text,integer,integer,text)') is not null
order by 1;
