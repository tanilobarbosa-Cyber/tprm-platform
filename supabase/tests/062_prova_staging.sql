-- Prova da migração 062 (fatia U2.1) na homologação. Um único SELECT, só leitura.
-- Esperado: todas as linhas com ok = true. A linha 3 é contagem para conferência.
select item, valor, ok from (
  select 1 as ord, 'nota trata N/A da pergunta de entrada aceito como "não se aplica"' as item,
         (pg_get_functiondef('public.scorecard_compute(uuid)'::regprocedure) like '%gate_na < total%')::text as valor,
         pg_get_functiondef('public.scorecard_compute(uuid)'::regprocedure) like '%gate_na < total%'
           and pg_get_functiondef('public.scorecard_compute(uuid)'::regprocedure) like '%gate_na_accepted%' as ok
  union all
  select 2, 'cálculo da nota segue fechado à API',
         has_function_privilege('authenticated', 'public.scorecard_compute(uuid)', 'execute')::text,
         not has_function_privilege('authenticated', 'public.scorecard_compute(uuid)', 'execute')
  union all
  select 3, 'decisões vigentes que a 062 pode mudar (N/A de entrada aceito na avaliação)',
         (select count(*)::text from public.vendor_decisions d
            join public.assessment_answers x on x.assessment_id = d.assessment_id and x.gate_answer = 'nao'
           where d.status = 'vigente'),
         true
) t order by ord;
