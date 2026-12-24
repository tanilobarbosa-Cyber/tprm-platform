-- 092: "Operadores fora do ROPA" (PRIV-04) com o mesmo número da lista para o dono de risco.
--
-- O número do dono de risco só olhava as operações das áreas dele. Um fornecedor dele ligado a uma
-- operação de outra área contava como fora do ROPA, e a lista do indicador abria sem ele.
-- Agora o número usa a regra da lista (privacy_indicator_detail): vínculo ativo em operação viva de
-- qualquer área. O número da empresa e as fotos por área não mudam (já olhavam todas as operações).
-- Partiu da versão da 074; só o PRIV-04 muda. Permissões da função continuam as mesmas.
begin;

CREATE OR REPLACE FUNCTION public._privacy_indicator_values(p_scoped boolean, p_area uuid DEFAULT NULL::uuid)
 RETURNS TABLE(code text, value numeric, denominator numeric, critical_value numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with
  today as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  ops_scope as (
    select pa.* from public.processing_activities pa
     where pa.status in ('ativa', 'em_revisao')
       and (not p_scoped or public.in_my_areas(pa.area_id))
  ),
  -- Com p_area (foto por área, 048), cada item conta na área dele: operação e triagem pela própria
  -- área, fornecedor pela área do cadastro, risco por public._risk_area_id().
  ops as (select o.* from ops_scope o where p_area is null or o.area_id = p_area),
  ven_scope as (
    select v.* from public.vendors v
     where v.status <> 'encerrado'
       and (not p_scoped or public.can_see_vendor(v.id))
  ),
  ven as (select v.* from ven_scope v where p_area is null or v.area_id = p_area),
  links_scope as (
    select l.activity_id, l.vendor_id, o.has_sensitive, o.area_id
      from public.processing_activity_vendors l
      join ops_scope o on o.id = l.activity_id
     where l.ended_at is null
  ),
  links as (select lk.* from links_scope lk where p_area is null or lk.area_id = p_area),
  appetite as (
    select a.max_residual from public.risk_appetite a
     where a.category = 'privacidade' and a.status = 'vigente'
     order by a.decided_at desc nulls last limit 1
  ),
  operators as (
    select v.id, bool_or(lk.has_sensitive) as sensitive,
           (not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
            or v.next_review_at < (select d from today)) as lacking
      from ven v join links_scope lk on lk.vendor_id = v.id
     where v.privacy_role in ('operador', 'suboperador')
     group by v.id, v.next_review_at
  ),
  triage as (
    select extract(epoch from (s.concluded_at - s.created_at)) / 86400.0 as days
      from public.ripd_screenings s
     where s.status = 'concluida'
       and s.concluded_at >= now() - interval '90 days'
       and (not p_scoped or public.in_my_areas(s.area_id))
       and (p_area is null or s.area_id = p_area)
  )
  -- PRIV-01 v2 (074): legítimo interesse sem referência ao teste de balanceamento ou consentimento sem
  -- registro de coleta e revogação, sobre as operações com essas bases; recorte crítico = sensível ou criança
  select 'PRIV-01', count(*) filter (where x.missing)::numeric, count(*)::numeric,
         count(*) filter (where x.missing and (x.has_sensitive or x.has_children))::numeric
    from (select o.has_sensitive, o.has_children,
                 case o.legal_basis when 'legitimo_interesse' then nullif(btrim(o.lia_ref), '') is null
                                    else nullif(btrim(o.consent_evidence), '') is null end as missing
            from ops o where o.legal_basis in ('legitimo_interesse', 'consentimento')) x
  union all
  -- PRIV-02: operação viva sem triagem concluída; recorte crítico = sensível ou criança
  select 'PRIV-02', count(*) filter (where not x.done)::numeric, count(*)::numeric,
         count(*) filter (where not x.done and (x.has_sensitive or x.has_children))::numeric
    from (select o.has_sensitive, o.has_children,
                 exists (select 1 from public.ripd_screenings s where s.activity_id = o.id and s.status = 'concluida') as done
            from ops o) x
  union all
  -- PRIV-03: triagem de alto risco com o risco ainda aberto há mais de 90 dias
  select 'PRIV-03',
         count(*) filter (where s.concluded_at < now() - interval '90 days')::numeric,
         count(*)::numeric, null::numeric
    from public.ripd_screenings s
    join public.vendor_risks r on r.id = s.risk_id
   where s.status = 'concluida' and s.result = 'alto_risco'
     and r.status in ('aberto', 'em_tratamento')
     and (not p_scoped or public.in_my_areas(s.area_id))
     and (p_area is null or s.area_id = p_area)
  union all
  -- PRIV-04: operador sem vínculo ativo em operação viva de qualquer área (092), igual ao detalhe
  select 'PRIV-04', count(*)::numeric, null::numeric, null::numeric
    from ven v
   where v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
     and not exists (select 1 from public.processing_activity_vendors l
                       join public.processing_activities pa on pa.id = l.activity_id
                      where l.vendor_id = v.id and l.ended_at is null and pa.status in ('ativa', 'em_revisao'))
  union all
  -- PRIV-05: dado pessoal sem papel; recorte crítico = Tier 1 ou crítico
  select 'PRIV-05', count(*)::numeric, null::numeric,
         count(*) filter (where v.tier = 1 or v.is_critical)::numeric
    from ven v
   where v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null
  union all
  -- PRIV-06: vínculo em operação sensível com fornecedor fora do tier de dado sensível
  select 'PRIV-06', count(*)::numeric, null::numeric, count(*)::numeric
    from links lk join ven_scope v on v.id = lk.vendor_id
   where lk.has_sensitive and v.t_data_type is distinct from 'sensivel'
  union all
  -- PRIV-07: operação viva sem revisão em 12 meses; recorte crítico = sensível ou criança
  select 'PRIV-07',
         count(*) filter (where o.reviewed_at is null or o.reviewed_at < (select d from today) - interval '12 months')::numeric,
         count(*)::numeric,
         count(*) filter (where (o.reviewed_at is null or o.reviewed_at < (select d from today) - interval '12 months')
                            and (o.has_sensitive or o.has_children))::numeric
    from ops o
  union all
  -- PRIV-08: risco de privacidade aberto acima do apetite vigente, sem aceite aprovado e válido
  select 'PRIV-08', n, null::numeric, n
    from (select case when not exists (select 1 from appetite) then null
                 else count(*) filter (where r.residual_score > (select max_residual from appetite)
                        and not exists (select 1 from public.risk_acceptances a
                                         where a.risk_id = r.id and a.status = 'aprovado'
                                           and a.valid_until >= (select d from today)))::numeric end as n
            from public.vendor_risks r
           where r.category = 'privacidade' and r.status in ('aberto', 'em_tratamento')
             and (not p_scoped or public.can_see_risk(r.id))
             and (p_area is null or public._risk_area_id(r.id) = p_area)) q
  union all
  -- PRIV-09: operador no ROPA sem decisão vigente ou com reavaliação vencida; crítico = sensível
  select 'PRIV-09', count(*) filter (where op.lacking)::numeric, count(*)::numeric,
         count(*) filter (where op.lacking and op.sensitive)::numeric
    from operators op
  union all
  -- PRIV-10: mediana, em dias, das triagens concluídas nos últimos 90 dias
  select 'PRIV-10', round((percentile_cont(0.5) within group (order by t.days))::numeric, 1),
         count(*)::numeric, null::numeric
    from triage t;
$function$;

commit;
