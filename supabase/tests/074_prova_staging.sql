-- Prova da migração 074 (etapa 3, PRIV-01 fase 2) na homologação. Só lê; um único SELECT.
-- Esperado: linhas 1 a 3 com ok = true. A linha 4 mostra o número atual (informativo: a meta é 0,
-- e as operações das cargas com legítimo interesse ou consentimento ainda sem referência aparecem aqui).
select item, valor, ok from (
  select 1 as ord, 'colunas de referência no ROPA, com limite de tamanho' as item,
         (select string_agg(column_name, ', ' order by column_name) from information_schema.columns
           where table_schema = 'public' and table_name = 'processing_activities' and column_name in ('lia_ref', 'consent_evidence')) as valor,
         (select count(*) = 2 from information_schema.columns
           where table_schema = 'public' and table_name = 'processing_activities' and column_name in ('lia_ref', 'consent_evidence')) as ok
  union all
  select 2, 'referência acompanha a base legal (gatilho)',
         (select count(*)::text from pg_trigger where tgname = 'processing_activities_basis_refs'),
         exists (select 1 from pg_trigger where tgname = 'processing_activities_basis_refs')
  union all
  select 3, 'PRIV-01 v2 na ficha: percentual, meta 0, fórmula 2',
         (select name || ' · v' || formula_version from public.indicator_targets where code = 'PRIV-01'),
         (select unit = 'percentual' and direction = 'max' and target = 0 and formula_version = 2
            from public.indicator_targets where code = 'PRIV-01')
  union all
  select 4, 'PRIV-01 agora (sem prova / com essas bases)',
         (select value::text || ' de ' || denominator::text from public._privacy_indicator_values(false) where code = 'PRIV-01'),
         null
) t order by ord;
