-- Prova da migração 093 (simulação da proposta do modelo) no SQL Editor da homologação.
-- Esperado: 4 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'A nota de verdade usa o modelo em uso, pela mesma função da simulação' as item,
       pg_get_functiondef('public.scorecard_compute(uuid)'::regprocedure)
         like '%private.scorecard_compute_with(p_assessment, private.scorecard_model_config())%' as ok
union all
select 2, 'Toda decisão vigente segue com cálculo (' || count(*) || ' conferidas) e o modelo confere com a versão',
       coalesce(bool_and(c.r ->> 'computed_verdict' is not null), true)
       and not exists (select 1 from public.scorecard_models m
                        where m.status = 'vigente' and m.config_sha256 <> public.scorecard_model_sha256(private.scorecard_model_config()))
  from public.vendor_decisions d
  cross join lateral (select public.scorecard_compute(d.assessment_id) as r) c
 where d.status = 'vigente'
union all
select 3, 'O cálculo com modelo livre fica fora da API',
       not has_function_privilege('authenticated', 'private.scorecard_compute_with(uuid,jsonb)', 'execute')
       and not has_function_privilege('anon', 'private.scorecard_compute_with(uuid,jsonb)', 'execute')
union all
select 4, 'Só quem entra na plataforma simula',
       has_function_privilege('authenticated', 'public.simulate_scorecard_proposal(uuid)', 'execute')
       and not has_function_privilege('anon', 'public.simulate_scorecard_proposal(uuid)', 'execute')
order by 1;
