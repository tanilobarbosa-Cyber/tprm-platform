-- Prova da migração 068 (D1 2.5: trava no banco contra mudança direta do modelo) na homologação.
-- Só lê; um único SELECT. Esperado: todas as linhas com ok = true.
-- (Para ver a trava recusando de verdade, o passo seguinte da homologação tenta um UPDATE direto.)
select item, valor, ok from (
  select 1 as ord, 'trava nas quatro tabelas do modelo (linha e truncate)' as item,
         (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
           where c.relnamespace = 'public'::regnamespace
             and c.relname in ('score_domains', 'score_grades', 'score_verdicts', 'score_blockers')
             and t.tgname in ('scorecard_model_lock', 'scorecard_model_lock_truncate') and t.tgenabled = 'O')::text as valor,
         (select count(*) = 8 from pg_trigger t join pg_class c on c.oid = t.tgrelid
           where c.relnamespace = 'public'::regnamespace
             and c.relname in ('score_domains', 'score_grades', 'score_verdicts', 'score_blockers')
             and t.tgname in ('scorecard_model_lock', 'scorecard_model_lock_truncate') and t.tgenabled = 'O') as ok
  union all
  select 2, 'trava nos parâmetros do modelo em org_settings',
         (select tgenabled::text from pg_trigger where tgrelid = 'public.org_settings'::regclass and tgname = 'scorecard_model_lock'),
         exists (select 1 from pg_trigger where tgrelid = 'public.org_settings'::regclass and tgname = 'scorecard_model_lock' and tgenabled = 'O')
  union all
  select 3, 'só a aprovação do comitê abre a trava, e fecha logo depois',
         (pg_get_functiondef('public.decide_scorecard_model(uuid,boolean,text)'::regprocedure) like '%app.model_change%')::text,
         pg_get_functiondef('public.decide_scorecard_model(uuid,boolean,text)'::regprocedure) like '%op_set(''app.model_change'', ''proposta ''%'
           and pg_get_functiondef('public.decide_scorecard_model(uuid,boolean,text)'::regprocedure) like '%op_set(''app.model_change'', ''off''%'
  union all
  select 4, 'a marca não pode ser ligada pela API',
         (has_function_privilege('authenticated', 'private.op_set(text,text,boolean)', 'execute'))::text,
         not has_function_privilege('authenticated', 'private.op_set(text,text,boolean)', 'execute')
           and not has_function_privilege('anon', 'private.op_set(text,text,boolean)', 'execute')
  union all
  select 5, 'o modelo em uso confere com a versão vigente',
         (select version from public.scorecard_models where status = 'vigente'),
         (select config_sha256 = public.scorecard_model_sha256(private.scorecard_model_config())
            from public.scorecard_models where status = 'vigente')
) t order by ord;
