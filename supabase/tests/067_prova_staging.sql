-- Prova da migração 067 (D1 2.4: o CISO propõe, o comitê aprova a versão nova do modelo) na homologação.
-- Só lê; um único SELECT. Esperado: todas as linhas com ok = true. A linha 7 só mostra (informativa).
select item, valor, ok from (
  select 1 as ord, 'tabela de propostas com RLS forçado e só leitura pela API' as item,
         (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.scorecard_model_proposals'::regclass)::text as valor,
         (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.scorecard_model_proposals'::regclass)
           and has_table_privilege('authenticated', 'public.scorecard_model_proposals', 'select')
           and not has_table_privilege('authenticated', 'public.scorecard_model_proposals', 'insert')
           and not has_table_privilege('authenticated', 'public.scorecard_model_proposals', 'update')
           and not has_table_privilege('authenticated', 'public.scorecard_model_proposals', 'delete')
           and not has_table_privilege('anon', 'public.scorecard_model_proposals', 'select') as ok
  union all
  select 2, 'proposta não muda nem some, vai para a trilha e visitante não grava',
         (select string_agg(tgname, ', ' order by tgname) from pg_trigger
           where tgrelid = 'public.scorecard_model_proposals'::regclass and not tgisinternal),
         (select count(*) = 3 from pg_trigger where tgrelid = 'public.scorecard_model_proposals'::regclass and not tgisinternal
             and tgname in ('scorecard_model_proposals_guard', 'scorecard_model_proposals_audit', 'zz_block_visitor_writes'))
  union all
  select 3, 'só uma proposta pendente por vez; quem propôs não decide',
         (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'scorecard_model_proposals_one_pending')::text,
         exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'scorecard_model_proposals_one_pending')
           and exists (select 1 from pg_constraint where conname = 'scorecard_model_proposals_sod')
  union all
  select 4, 'propor só pelo CISO e decidir só pelo comitê, com MFA',
         (pg_get_functiondef('public.propose_scorecard_model(jsonb,text)'::regprocedure) like '%''ciso''%'
          and pg_get_functiondef('public.decide_scorecard_model(uuid,boolean,text)'::regprocedure) like '%''committee''%')::text,
         pg_get_functiondef('public.propose_scorecard_model(jsonb,text)'::regprocedure) like '%has_mfa() and public.app_role() = ''ciso''%'
           and pg_get_functiondef('public.decide_scorecard_model(uuid,boolean,text)'::regprocedure) like '%has_mfa() and public.app_role() = ''committee''%'
  union all
  select 5, 'funções liberadas para a equipe, não para anônimo',
         (has_function_privilege('authenticated', 'public.propose_scorecard_model(jsonb,text)', 'execute'))::text,
         has_function_privilege('authenticated', 'public.propose_scorecard_model(jsonb,text)', 'execute')
           and has_function_privilege('authenticated', 'public.decide_scorecard_model(uuid,boolean,text)', 'execute')
           and has_function_privilege('authenticated', 'public.cancel_scorecard_model_proposal(uuid,text)', 'execute')
           and not has_function_privilege('anon', 'public.propose_scorecard_model(jsonb,text)', 'execute')
           and not has_function_privilege('anon', 'public.decide_scorecard_model(uuid,boolean,text)', 'execute')
           and not has_function_privilege('anon', 'public.cancel_scorecard_model_proposal(uuid,text)', 'execute')
  union all
  select 6, 'o modelo em uso confere com a versão vigente (pronto para propor)',
         (select version from public.scorecard_models where status = 'vigente'),
         (select config_sha256 = public.scorecard_model_sha256(private.scorecard_model_config())
            from public.scorecard_models where status = 'vigente')
  union all
  select 7, 'propostas gravadas até agora',
         (select count(*) from public.scorecard_model_proposals)::text,
         true
) t order by ord;
