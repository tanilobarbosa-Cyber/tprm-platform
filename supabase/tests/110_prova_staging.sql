-- Prova da migração 110 (indicadores) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
     v as (select * from public._tprm_risk_indicator_values_base(false))
select 1 as linha, 'A medida do dia está agendada para 00h10' as item,
       exists (select 1 from cron.job where jobname = 'indicator-daily-snapshot' and active and schedule = '10 3 * * *') as ok
union all
select 2, 'Só a rotina grava a medida: ninguém chama direto',
       not has_function_privilege('authenticated', 'private.take_indicator_snapshots()', 'execute')
       and not has_function_privilege('anon', 'private.take_indicator_snapshots()', 'execute')
union all
select 3, 'Tratamento vencido em aberto conta como fora do prazo',
       (select v.denominator from v where v.code = 'RISK-02')
       = (select count(*) from public.remediation_actions a, hoje
           where (a.status = 'concluida' and a.validated_at >= now() - interval '90 days')
              or (a.status in ('aberta', 'em_andamento', 'aguardando_validacao') and a.due_date < hoje.d))
union all
select 4, 'Achados vencidos: só críticos e altos dos dois lados',
       (select v.denominator from v where v.code = 'TPRM-06')
       = (select count(*) from public.findings f where f.status in ('aberto', 'em_tratamento') and f.severity in ('critico', 'alto'))
union all
select 5, 'Tempo até a decisão: só a que entrou em vigor',
       (select v.denominator from v where v.code = 'TPRM-10')
       = (select count(*) from public.vendor_decisions d
           where d.status in ('vigente', 'substituida', 'vencida') and coalesce(d.approved_at, d.decided_at) >= now() - interval '90 days')
union all
select 6, 'Aceite sem alçada registrada conta, e as 4 contas estão na versão 2',
       (select v.value from v where v.code = 'RISK-06')
       >= (select count(*) from public.risk_acceptances a where a.status = 'aprovado' and cardinality(a.required_levels) = 0)
       and (select count(*) = 4 from public.indicator_targets where code in ('TPRM-06', 'TPRM-10', 'RISK-02', 'RISK-06') and formula_version = 2)
order by 1;
