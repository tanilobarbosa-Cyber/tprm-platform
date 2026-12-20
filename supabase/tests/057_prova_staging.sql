-- Prova da migração 057 (fatia C1.5) na homologação. Um único SELECT, só leitura.
-- Esperado: todas as linhas com ok = true. As linhas 5 e 6 são contagens para conferência.
select item, valor, ok from (
  select 1 as ord, 'avaliação guarda a versão da regra (coluna)' as item,
         (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'assessments' and column_name = 'rule_version') as valor,
         exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'assessments' and column_name = 'rule_version') as ok
  union all
  select 2, 'decisões sem versão da regra',
         (select count(*)::text from public.vendor_decisions where rule_version is null),
         not exists (select 1 from public.vendor_decisions where rule_version is null)
  union all
  select 3, 'ninguém grava a versão pela API',
         has_column_privilege('authenticated', 'public.assessments', 'rule_version', 'update')::text,
         not has_column_privilege('authenticated', 'public.assessments', 'rule_version', 'update')
  union all
  select 4, 'revisão por escrito só pela função (sem INSERT direto)',
         has_table_privilege('authenticated', 'public.decision_rule_reviews', 'insert')::text,
         not has_table_privilege('authenticated', 'public.decision_rule_reviews', 'insert')
           and has_function_privilege('authenticated', 'public.review_decision_rule(uuid,text,text)', 'execute')
  union all
  select 5, 'decisões vigentes tomadas em outra versão da regra',
         (select count(*)::text from public.vendor_decisions where status = 'vigente' and rule_version is distinct from public.scorecard_rule_version()),
         true
  union all
  select 6, 'dessas, com veredito calculado diferente hoje',
         (select count(*)::text from public.vendor_decisions d where d.status = 'vigente'
            and public.scorecard_compute(d.assessment_id) ->> 'computed_verdict' is distinct from d.computed_verdict),
         true
) t order by ord;
