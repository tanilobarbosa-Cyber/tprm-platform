-- Prova de homologação da migração 052 (etapa 1b, fatia C1.1), para colar no SQL Editor do Supabase.
-- Só leitura: um único SELECT; nada é gravado. Pode rodar ANTES da 052 (prévia: linhas "MUDA" são os
-- fornecedores que vão subir para Tier 1) e DEPOIS (esperado: coluna "ok" sempre 'ok').
-- "avaliacoes_desatualizadas": avaliações concluídas ou abertas feitas com questionário de tier menos exigente.
select v.name as fornecedor, v.tier as tier_atual, v.tier_score as pontos,
       v.t_data_type as dado, v.t_volume as volume, v.effective_access_level as acesso,
       x.tier_esperado,
       case when v.tier is not distinct from x.tier_esperado then 'ok' else 'MUDA' end as ok,
       (select count(*) from public.assessments a join public.questionnaires q on q.id = a.questionnaire_id
         where a.vendor_id = v.id and q.tier is not null and x.tier_esperado < q.tier) as avaliacoes_desatualizadas
from public.vendors v
cross join lateral (select case
    when v.tier is null then null
    when (v.t_data_type = 'sensivel' and v.t_volume in ('medio', 'alto')) or v.effective_access_level = 'logico' then 1
    else v.tier end as tier_esperado) x
order by (v.tier is not distinct from x.tier_esperado), fornecedor;  -- "MUDA" primeiro
