-- Prova de homologação da migração 050 (etapa 1b, fatia C0.2), para colar no SQL Editor do Supabase.
-- Só leitura: um único SELECT (o SQL Editor mostra só o resultado do último comando).
-- set_config(..., true) vale só durante esta consulta; nada é gravado.
-- Simula o login do dono de risco do RH (dono.rh, aal2, áreas RH e Marketing) e, para cada avaliação,
-- compara o que ele vê pelas funções com o escopo esperado (can_see_vendor). Esperado: coluna "ok" sempre 'ok';
-- "ve_scorecard" true só nos fornecedores de RH e Marketing (ou de que ele é dono do negócio ou de algum risco).
select v.name as fornecedor, ar.name as area,
       public.can_see_vendor(v.id) as esperado,
       public.vendor_scorecard(av.id) is not null as ve_scorecard,
       (select count(*) from public.mandatory_status(av.id)) as obrigatorios_visiveis,
       (select count(*) from public.questionnaire_coverage(av.questionnaire_id)) as cobertura_visivel,
       case when public.can_see_vendor(v.id) = (public.vendor_scorecard(av.id) is not null)
             and (public.can_see_vendor(v.id) or (select count(*) from public.mandatory_status(av.id)) = 0)
            then 'ok' else 'FALHA' end as ok
from (select u.id,
             set_config('request.jwt.claim.sub', u.id::text, true),
             set_config('request.jwt.claims', json_build_object('sub', u.id, 'aal', 'aal2')::text, true)
      from auth.users u where u.email like 'dono.rh%' limit 1) s
cross join public.assessments av
join public.vendors v on v.id = av.vendor_id
left join public.business_areas ar on ar.id = v.area_id
order by esperado desc, fornecedor;
