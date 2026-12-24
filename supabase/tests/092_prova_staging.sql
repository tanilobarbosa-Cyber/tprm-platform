-- Prova da migração 092 (PRIV-04 do dono de risco igual à lista) no SQL Editor da homologação.
-- Esperado: 4 linhas, todas true. Só leitura (não grava nem a foto do dia), só dados sintéticos.
-- A linha 3 lê os indicadores como cada dono de risco e compara o número com a lista.
with donos as (
  select p.user_id, set_config('request.jwt.claims',
           json_build_object('sub', p.user_id, 'role', 'authenticated', 'aal', 'aal2')::text, true) as c,
         set_config('request.jwt.claim.sub', p.user_id::text, true) as s,
         (select sum((q.x).value) from (select public._privacy_indicator_values(p.user_id is not null) as x) q
           where (q.x).code = 'PRIV-04') as numero,
         (select count(q.x) from (select public.privacy_indicator_detail(case when p.user_id is not null then 'PRIV-04' end) as x) q) as lista
    from public.profiles p where p.role = 'risk_owner'
)
select 1 as linha, 'O PRIV-04 olha operações de qualquer área' as item,
       pg_get_functiondef('public._privacy_indicator_values(boolean,uuid)'::regprocedure) like '%viva de qualquer área (092)%' as ok
union all
select 2, 'O número da empresa segue igual à contagem direta',
       (select value from public._privacy_indicator_values(false) where code = 'PRIV-04')
       = (select count(*) from public.vendors v
           where v.status <> 'encerrado' and v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
             and not exists (select 1 from public.processing_activity_vendors l
                               join public.processing_activities pa on pa.id = l.activity_id
                              where l.vendor_id = v.id and l.ended_at is null and pa.status in ('ativa', 'em_revisao')))
union all
select 3, 'Número igual à lista para cada dono de risco (' || count(*) || ' conferidos)',
       coalesce(bool_and(numero = lista), false) from donos
union all
select 4, 'A função interna segue fora da API',
       not has_function_privilege('authenticated', 'public._privacy_indicator_values(boolean,uuid)', 'execute')
       and not has_function_privilege('anon', 'public._privacy_indicator_values(boolean,uuid)', 'execute')
order by 1;
