-- Prova da migração 071 (D1 2.7: revisão periódica do modelo e indicador TPRM-11) na homologação.
-- Só lê; um único SELECT. Esperado: todas as linhas com ok = true.
select item, valor, ok from (
  select 1 as ord, 'registro de revisão append-only, com trilha e RLS forçado' as item,
         (select string_agg(tgname, ', ' order by tgname) from pg_trigger
           where tgrelid = 'public.scorecard_model_reviews'::regclass and not tgisinternal) as valor,
         (select count(*) = 4 from pg_trigger where tgrelid = 'public.scorecard_model_reviews'::regclass and not tgisinternal)
           and (select relforcerowsecurity from pg_class where oid = 'public.scorecard_model_reviews'::regclass)
           and not has_table_privilege('authenticated', 'public.scorecard_model_reviews', 'insert') as ok
  union all
  select 2, 'só o comitê com MFA registra a revisão',
         (pg_get_functiondef('public.review_scorecard_model(text)'::regprocedure) like '%app_role() = ''committee''%')::text,
         pg_get_functiondef('public.review_scorecard_model(text)'::regprocedure) like '%has_mfa() and public.app_role() = ''committee''%'
           and not has_function_privilege('anon', 'public.review_scorecard_model(text)', 'execute')
  union all
  select 3, 'TPRM-11 na ficha dos indicadores',
         (select name from public.indicator_targets where code = 'TPRM-11'),
         exists (select 1 from public.indicator_targets where code = 'TPRM-11' and target = 0)
  union all
  select 4, 'cálculo dos indicadores mantém os 20 e soma o TPRM-11',
         (select count(*)::text from public._tprm_risk_indicator_values(false)),
         (select count(*) = 21 from public._tprm_risk_indicator_values(false))
  union all
  select 5, 'última revisão do modelo vigente (TPRM-11 = 0 enquanto em dia)',
         to_char(public.scorecard_model_last_review() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'),
         (select value = 0 from public._tprm_risk_indicator_values(false) where code = 'TPRM-11')
  union all
  select 6, 'funções base fora do alcance da API',
         has_function_privilege('authenticated', 'public._tprm_risk_indicator_values_base(boolean,uuid)', 'execute')::text,
         not has_function_privilege('authenticated', 'public._tprm_risk_indicator_values_base(boolean,uuid)', 'execute')
           and not has_function_privilege('authenticated', 'public.tprm_risk_indicator_detail_base(text)', 'execute')
) t order by ord;
