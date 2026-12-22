-- Prova da migração 069 (D1 2.4b: régua única de conceito e veredito) na homologação.
-- Só lê; um único SELECT. Esperado: linhas 1 a 3 com ok = true. A linha 4 mostra se a versão vigente
-- já está na régua única: false até o comitê aprovar a M-2026-03, true depois.
select item, valor, ok from (
  select 1 as ord, 'conferência do modelo exige a régua única' as item,
         (pg_get_functiondef('private.scorecard_model_check(jsonb)'::regprocedure) like '%régua única%')::text as valor,
         pg_get_functiondef('private.scorecard_model_check(jsonb)'::regprocedure) like '%régua única%' as ok
  union all
  select 2, 'conferência fora do alcance da API',
         has_function_privilege('authenticated', 'private.scorecard_model_check(jsonb)', 'execute')::text,
         not has_function_privilege('authenticated', 'private.scorecard_model_check(jsonb)', 'execute')
           and not has_function_privilege('anon', 'private.scorecard_model_check(jsonb)', 'execute')
  union all
  select 3, 'o modelo em uso confere com a versão vigente',
         (select version from public.scorecard_models where status = 'vigente'),
         (select config_sha256 = public.scorecard_model_sha256(private.scorecard_model_config())
            from public.scorecard_models where status = 'vigente')
  union all
  select 4, 'versão vigente já na régua única (A, B, C x aprovado, condicional B, condicional A)',
         (select string_agg(id || ' ' || min_score, ', ' order by id) from public.score_grades where id in ('A','B','C')),
         (select (select min_score from public.score_grades where id = 'A') = (select min_score from public.score_verdicts where id = 'aprovado')
             and (select min_score from public.score_grades where id = 'B') = (select min_score from public.score_verdicts where id = 'condicional_b')
             and (select min_score from public.score_grades where id = 'C') = (select min_score from public.score_verdicts where id = 'condicional_a'))
) t order by ord;
