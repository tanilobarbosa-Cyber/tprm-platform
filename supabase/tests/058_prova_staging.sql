-- Prova da migração 058 (fatia C2.1) na homologação. Um único SELECT, só leitura.
-- Esperado: todas as linhas com ok = true. A linha 7 é contagem para conferência.
select item, valor, ok from (
  select 1 as ord, 'residual, inerente, categoria e resposta sem UPDATE direto' as item,
         (has_column_privilege('authenticated', 'public.vendor_risks', 'residual_likelihood', 'update')
          or has_column_privilege('authenticated', 'public.vendor_risks', 'likelihood', 'update')
          or has_column_privilege('authenticated', 'public.vendor_risks', 'category', 'update')
          or has_column_privilege('authenticated', 'public.vendor_risks', 'response', 'update')
          or has_column_privilege('authenticated', 'public.vendor_risks', 'status', 'update'))::text as valor,
         not (has_column_privilege('authenticated', 'public.vendor_risks', 'residual_likelihood', 'update')
          or has_column_privilege('authenticated', 'public.vendor_risks', 'likelihood', 'update')
          or has_column_privilege('authenticated', 'public.vendor_risks', 'category', 'update')
          or has_column_privilege('authenticated', 'public.vendor_risks', 'response', 'update')
          or has_column_privilege('authenticated', 'public.vendor_risks', 'status', 'update')) as ok
  union all
  select 2, 'troca de dono continua por UPDATE (com motivo)',
         has_column_privilege('authenticated', 'public.vendor_risks', 'risk_owner_id', 'update')::text,
         has_column_privilege('authenticated', 'public.vendor_risks', 'risk_owner_id', 'update')
           and has_column_privilege('authenticated', 'public.vendor_risks', 'owner_change_reason', 'update')
  union all
  select 3, 'pedidos de queda grande sem INSERT ou UPDATE direto',
         (has_table_privilege('authenticated', 'public.risk_review_requests', 'insert')
          or has_table_privilege('authenticated', 'public.risk_review_requests', 'update'))::text,
         not (has_table_privilege('authenticated', 'public.risk_review_requests', 'insert')
          or has_table_privilege('authenticated', 'public.risk_review_requests', 'update'))
  union all
  select 4, 'revisão nova e aprovação liberadas só pelas funções',
         (has_function_privilege('authenticated', 'public.review_risk(uuid,int,int,int,int,date,text,int,int,text,text)', 'execute')
          and has_function_privilege('authenticated', 'public.approve_risk_review(uuid,boolean,text)', 'execute'))::text,
         has_function_privilege('authenticated', 'public.review_risk(uuid,int,int,int,int,date,text,int,int,text,text)', 'execute')
           and has_function_privilege('authenticated', 'public.approve_risk_review(uuid,boolean,text)', 'execute')
           and not has_function_privilege('authenticated', 'public.risk_review_apply(uuid,int,int,int,int,int,int,date,text,text,text,uuid)', 'execute')
  union all
  select 5, 'assinatura antiga de review_risk removida',
         (select count(*)::text from pg_proc where proname = 'review_risk' and pronamespace = 'public'::regnamespace),
         (select count(*) from pg_proc where proname = 'review_risk' and pronamespace = 'public'::regnamespace) = 1
  union all
  select 6, 'queda grande: crítico 20 para médio 6 pede aprovação; 20 para 16 não',
         (public.risk_big_drop(20, 6)::text || ' / ' || public.risk_big_drop(20, 16)::text),
         public.risk_big_drop(20, 6) and not public.risk_big_drop(20, 16)
  union all
  select 7, 'pedidos pendentes hoje',
         (select count(*)::text from public.risk_review_requests where status = 'pendente'),
         true
) t order by ord;
