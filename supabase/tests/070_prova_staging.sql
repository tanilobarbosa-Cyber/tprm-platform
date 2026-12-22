-- Prova da migração 070 (D1 2.6: parâmetros do modelo no fluxo de proposta) na homologação.
-- Só lê; um único SELECT. Esperado: todas as linhas com ok = true.
select item, valor, ok from (
  select 1 as ord, 'proposta aceita os parâmetros, com limites' as item,
         (pg_get_functiondef('private.scorecard_model_overlay(jsonb,jsonb)'::regprocedure) like '%''params''%')::text as valor,
         pg_get_functiondef('private.scorecard_model_overlay(jsonb,jsonb)'::regprocedure) like '%between 0 and 75%'
           and pg_get_functiondef('private.scorecard_model_check(jsonb)'::regprocedure) like '%between 50 and 100%' as ok
  union all
  select 2, 'aprovação do comitê aplica os parâmetros, dentro da trava',
         (pg_get_functiondef('public.decide_scorecard_model(uuid,boolean,text)'::regprocedure) like '%update public.org_settings%')::text,
         pg_get_functiondef('public.decide_scorecard_model(uuid,boolean,text)'::regprocedure) ~ 'op_set\(''app.model_change'', ''proposta ''.*update public.org_settings.*op_set\(''app.model_change'', ''off'''
  union all
  select 3, 'parâmetros de hoje dentro dos limites ("Sim" sem evidência, mínimo de evidência, cobertura)',
         (select sim_sem_evidencia_score || ', ' || evidence_min_pct || ', ' || coverage_min_pct from public.org_settings where id),
         (select sim_sem_evidencia_score between 0 and 75 and evidence_min_pct between 50 and 100 and coverage_min_pct between 50 and 100
            from public.org_settings where id)
  union all
  select 4, 'o modelo em uso confere com a versão vigente',
         (select version from public.scorecard_models where status = 'vigente'),
         (select config_sha256 = public.scorecard_model_sha256(private.scorecard_model_config())
            from public.scorecard_models where status = 'vigente')
) t order by ord;
