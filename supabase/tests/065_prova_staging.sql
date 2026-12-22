-- Prova da migração 065 (D1 2.2: versão e hash do modelo do scorecard em cada decisão) na homologação. Só lê; um único SELECT.
-- Esperado: todas as linhas com ok = true. As linhas 6 e 7 só contam (informativas).
select item, valor, ok from (
  select 1 as ord, 'uma versão vigente do modelo, a M-2026-01' as item,
         (select string_agg(version || ' ' || status, ', ') from public.scorecard_models) as valor,
         (select count(*) = 1 and min(version) = 'M-2026-01' from public.scorecard_models where status = 'vigente') as ok
  union all
  select 2, 'hash registrado bate com o modelo em uso hoje',
         (select left(config_sha256, 12) from public.scorecard_models where status = 'vigente'),
         (select config_sha256 = public.scorecard_model_sha256(private.scorecard_model_config())
            from public.scorecard_models where status = 'vigente')
  union all
  select 3, 'decisão nova grava versão e hash pelo banco (gatilho antes de gravar)',
         (select string_agg(tgname, ', ' order by tgname) from pg_trigger
           where tgrelid = 'public.vendor_decisions'::regclass and tgname in ('vendor_decisions_stamp_model', 'vendor_decisions_immutable')),
         (select count(*) = 2 from pg_trigger
           where tgrelid = 'public.vendor_decisions'::regclass and tgname in ('vendor_decisions_stamp_model', 'vendor_decisions_immutable'))
  union all
  select 4, 'API só lê as versões do modelo (sem inserir, alterar ou apagar)',
         (has_table_privilege('authenticated', 'public.scorecard_models', 'select'))::text,
         has_table_privilege('authenticated', 'public.scorecard_models', 'select')
           and not has_table_privilege('authenticated', 'public.scorecard_models', 'insert')
           and not has_table_privilege('authenticated', 'public.scorecard_models', 'update')
           and not has_table_privilege('authenticated', 'public.scorecard_models', 'delete')
  union all
  select 5, 'versão gravada protegida contra mudança e exclusão',
         (select count(*) from pg_trigger where tgrelid = 'public.scorecard_models'::regclass and tgname = 'scorecard_models_guard')::text,
         exists (select 1 from pg_trigger where tgrelid = 'public.scorecard_models'::regclass and tgname = 'scorecard_models_guard')
  union all
  select 6, 'decisões anteriores ao versionamento (ficam sem versão)',
         (select count(*) from public.vendor_decisions where model_version is null)::text,
         true
  union all
  select 7, 'decisões com versão do modelo',
         (select count(*) from public.vendor_decisions where model_version is not null)::text,
         true
) t order by ord;
