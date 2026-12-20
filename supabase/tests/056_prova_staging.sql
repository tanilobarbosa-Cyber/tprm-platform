-- Prova da migração 056 (fatia C1.4) na homologação. Um único SELECT (o SQL Editor mostra
-- só o resultado do último comando). Só lê: não muda nenhum dado. Esperado: todas as linhas com ok = true.
select item, valor, ok from (
  select 1 as ord, 'versão da regra' as item, public.scorecard_rule_version() as valor,
         public.scorecard_rule_version() = 'I3-v2.4' as ok
  union all
  select 2, 'valor de Sim sem evidência (padrão 50)',
         (select sim_sem_evidencia_score::text from public.org_settings where id),
         (select sim_sem_evidencia_score = 50 from public.org_settings where id)
  union all
  select 3, 'cobertura mínima (padrão 70%)',
         (select coverage_min_pct::text from public.org_settings where id),
         (select coverage_min_pct = 70 from public.org_settings where id)
  union all
  select 4, 'domínios críticos',
         (select string_agg(id, ', ' order by id) from public.score_domains where critical),
         (select string_agg(id, ', ' order by id) from public.score_domains where critical) = 'acesso, criptografia, incidentes, privacidade'
  union all
  select 5, 'ninguém muda os parâmetros pela API',
         has_column_privilege('authenticated', 'public.org_settings', 'coverage_min_pct', 'update')::text,
         not has_column_privilege('authenticated', 'public.org_settings', 'coverage_min_pct', 'update')
           and not has_column_privilege('authenticated', 'public.org_settings', 'sim_sem_evidencia_score', 'update')
  union all
  select 6, 'avaliações concluídas hoje inconclusivas pela regra nova',
         (select count(*)::text from public.assessments a
           where a.status = 'concluido' and public.scorecard_compute(a.id) ->> 'computed_verdict' = 'inconclusivo'),
         true
) t order by ord;
