-- Prova da migração 106 (risco de privacidade) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Todo risco de privacidade aberto que veio da triagem tem prazo' as item,
       not exists (select 1 from public.vendor_risks r join public.ripd_screenings s on s.risk_id = r.id
                    where r.status in ('aberto', 'em_tratamento') and r.due_date is null) as ok
union all
select 2, 'Prazo pelo nível: 15, 30, 90 e 180 dias (Configurações)',
       private.risk_due(20) = (now() at time zone 'America/Sao_Paulo')::date + public.finding_sla_days('critico')::int
       and private.risk_due(1) = (now() at time zone 'America/Sao_Paulo')::date + public.finding_sla_days('baixo')::int
union all
select 3, 'Ação sem fornecedor só existe ligada a um risco, interna e fora do portal',
       exists (select 1 from pg_constraint where conrelid = 'public.remediation_actions'::regclass and conname = 'remediation_actions_vendor_or_risk' and convalidated)
       and exists (select 1 from pg_policies where tablename = 'remediation_actions' and policyname = 'remediation_actions_select_scoped' and qual like '%can_see_risk%')
union all
select 4, 'O risco da operação no fornecedor: só com login, e só para quem vê o fornecedor',
       has_function_privilege('authenticated', 'public.vendor_privacy_risks(uuid)', 'execute')
       and not has_function_privilege('anon', 'public.vendor_privacy_risks(uuid)', 'execute')
       and pg_get_functiondef('public.vendor_privacy_risks(uuid)'::regprocedure) like '%can_see_vendor%'
union all
select 5, 'Sem papel no tratamento, só dá para vetar',
       exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'decide_vendor' and pg_get_functiondef(p.oid) like '%Papel no tratamento não definido%')
union all
select 6, 'O aviso "Um risco está em seu nome" existe no sino',
       exists (select 1 from pg_constraint where conrelid = 'public.notifications'::regclass and conname = 'notifications_kind_check' and pg_get_constraintdef(oid) like '%risco_novo%')
order by 1;
