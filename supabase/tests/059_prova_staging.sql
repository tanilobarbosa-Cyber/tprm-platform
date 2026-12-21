-- Prova da migração 059 (fatia C2.2) na homologação. Um único SELECT, só leitura.
-- Esperado: todas as linhas com ok = true. As linhas 6 e 7 são contagens para conferência.
select item, valor, ok from (
  select 1 as ord, 'decisão tem validade e papel de quem aprovou (colunas)' as item,
         (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'vendor_decisions'
            and column_name in ('valid_until', 'approved_role')) as valor,
         (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'vendor_decisions'
            and column_name in ('valid_until', 'approved_role')) = 2 as ok
  union all
  select 2, 'travas do ciclo de vida no fornecedor (gatilhos)',
         (select count(*)::text from pg_trigger where tgrelid = 'public.vendors'::regclass
            and tgname in ('vendors_lifecycle_guard', 'vendors_critical_decision_check')),
         (select count(*) from pg_trigger where tgrelid = 'public.vendors'::regclass
            and tgname in ('vendors_lifecycle_guard', 'vendors_critical_decision_check')) = 2
  union all
  select 3, 'desmarcar crítico só pela função (liberada para quem entra)',
         has_function_privilege('authenticated', 'public.uncheck_vendor_critical(uuid,text)', 'execute')::text,
         has_function_privilege('authenticated', 'public.uncheck_vendor_critical(uuid,text)', 'execute')
           and not has_function_privilege('authenticated', 'public.expire_vendor_decisions_due()', 'execute')
  union all
  select 4, 'decisões vigentes sem validade',
         (select count(*)::text from public.vendor_decisions where status = 'vigente' and valid_until is null),
         not exists (select 1 from public.vendor_decisions where status = 'vigente' and valid_until is null)
  union all
  select 5, 'decisões vigentes fora da validade (deve ser 0)',
         (select count(*)::text from public.vendor_decisions where status = 'vigente' and valid_until < current_date),
         not exists (select 1 from public.vendor_decisions where status = 'vigente' and valid_until < current_date)
  union all
  select 6, 'fornecedores ativos ou em contratação sem decisão válida',
         (select count(*)::text from public.vendors v where v.status in ('ativo', 'em_contratacao')
            and not public.vendor_has_valid_decision(v.id)),
         true
  union all
  select 7, 'vencimento diário agendado (pg_cron)',
         coalesce((select 'sim' from pg_extension where extname = 'pg_cron'), 'pg_cron inativo'),
         true
) t order by ord;
