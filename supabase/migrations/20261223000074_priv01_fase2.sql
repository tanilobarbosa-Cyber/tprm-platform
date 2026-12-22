-- Migração 074 (etapa 3, PRIV-01 fase 2): referência da prova da base legal no ROPA e PRIV-01 v2.
--
-- LGPD art. 10 e Guia da ANPD sobre legítimo interesse (fev/2024): o teste de balanceamento fica
-- registrado antes do tratamento. LGPD art. 8º: o controlador prova o consentimento e a revogação é fácil.
--   * processing_activities.lia_ref: referência ao teste de balanceamento (código, versão, data), até 200.
--   * processing_activities.consent_evidence: como o consentimento é coletado e revogado, até 500.
--   Só referência ao documento, nunca dado de titular. Valem só para a base correspondente.
--   * PRIV-01 v2: operações com legítimo interesse ou consentimento sem a referência ÷ operações com essas
--     bases; meta 0 (antes era só contagem informativa). O detalhe lista só as que faltam.
-- O banco não bloqueia salvar sem a referência: a lacuna aparece no indicador (proposta aprovada em 09/12).

begin;

alter table public.processing_activities
  add column if not exists lia_ref text check (char_length(lia_ref) <= 200),
  add column if not exists consent_evidence text check (char_length(consent_evidence) <= 500);
comment on column public.processing_activities.lia_ref is
  'Referência ao teste de balanceamento do legítimo interesse (LGPD art. 10; Guia ANPD 2024). Só referência, sem dado de titular (074).';
comment on column public.processing_activities.consent_evidence is
  'Como o consentimento é coletado e revogado (LGPD art. 8º). Só referência, sem dado de titular (074).';

-- Campo da base errada não fica gravado: a referência acompanha a base escolhida.
create or replace function public.processing_activities_basis_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.lia_ref := case when new.legal_basis = 'legitimo_interesse' then nullif(btrim(new.lia_ref), '') end;
  new.consent_evidence := case when new.legal_basis = 'consentimento' then nullif(btrim(new.consent_evidence), '') end;
  return new;
end;
$$;
drop trigger if exists processing_activities_basis_refs on public.processing_activities;
create trigger processing_activities_basis_refs before insert or update on public.processing_activities
  for each row execute function public.processing_activities_basis_refs();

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
  -- PRIV-04: operador sem vínculo ativo em operação viva
  select 'PRIV-04', count(*)::numeric, null::numeric, null::numeric
    from ven v
   where v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
     and not exists (select 1 from links_scope lk where lk.vendor_id = v.id)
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

CREATE OR REPLACE FUNCTION public.privacy_indicator_detail(p_code text)
 RETURNS TABLE(item_ref text, item_name text, area_name text, note text, critical boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role   text := public.app_role();
  v_scoped boolean;
  v_today  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not coalesce(public.is_member() and v_role in ('admin', 'analyst', 'dpo', 'risk_owner', 'visitante', 'auditor'), false) then
    raise exception 'Indicadores: o detalhe é só para Encarregado, analista, admin e dono de risco (CISO e comitê veem os números)';
  end if;
  v_scoped := v_role = 'risk_owner';

  if p_code = 'PRIV-01' then
    return query
    select pa.code, pa.name, a.name,
           case pa.legal_basis when 'legitimo_interesse' then 'Legítimo interesse: registrar o teste de balanceamento'
                               else 'Consentimento: registrar forma de coleta e de revogação' end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao') and pa.legal_basis in ('legitimo_interesse', 'consentimento')
       and case pa.legal_basis when 'legitimo_interesse' then nullif(btrim(pa.lia_ref), '') is null
                               else nullif(btrim(pa.consent_evidence), '') is null end  -- 074: só o que falta
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by pa.code;

  elsif p_code = 'PRIV-02' then
    return query
    select pa.code, pa.name, a.name,
           case when exists (select 1 from public.ripd_screenings s where s.activity_id = pa.id and s.status = 'rascunho')
                then 'Triagem em rascunho' else 'Sem triagem' end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao')
       and not exists (select 1 from public.ripd_screenings s where s.activity_id = pa.id and s.status = 'concluida')
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by (pa.has_sensitive or pa.has_children) desc, pa.code;

  elsif p_code = 'PRIV-03' then
    return query
    select s.code, s.activity_code || ' ' || s.activity_name, a.name,
           'Alto risco há ' || (v_today - (s.concluded_at at time zone 'America/Sao_Paulo')::date) || ' dias; risco ' || r.status,
           s.concluded_at < now() - interval '90 days'
      from public.ripd_screenings s
      join public.vendor_risks r on r.id = s.risk_id
      join public.business_areas a on a.id = s.area_id
     where s.status = 'concluida' and s.result = 'alto_risco' and r.status in ('aberto', 'em_tratamento')
       and (not v_scoped or public.in_my_areas(s.area_id))
     order by s.concluded_at;

  elsif p_code = 'PRIV-04' then
    return query
    select null::text, v.name, a.name, 'Papel: ' || v.privacy_role || '; nenhuma operação viva no ROPA', false
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
       and not exists (select 1 from public.processing_activity_vendors l
                         join public.processing_activities pa on pa.id = l.activity_id
                        where l.vendor_id = v.id and l.ended_at is null and pa.status in ('ativa', 'em_revisao'))
       and (not v_scoped or public.can_see_vendor(v.id))
     order by v.name;

  elsif p_code = 'PRIV-05' then
    return query
    select null::text, v.name, a.name, 'Dado ' || v.t_data_type || '; papel no tratamento não classificado',
           v.tier = 1 or v.is_critical
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null
       and (not v_scoped or public.can_see_vendor(v.id))
     order by (v.tier = 1 or v.is_critical) desc, v.name;

  elsif p_code = 'PRIV-06' then
    return query
    select pa.code, v.name, a.name,
           'Operação com dado sensível; tiering do fornecedor: ' || coalesce(v.t_data_type, 'não informado'), true
      from public.processing_activity_vendors l
      join public.processing_activities pa on pa.id = l.activity_id
      join public.vendors v on v.id = l.vendor_id
      join public.business_areas a on a.id = pa.area_id
     where l.ended_at is null and pa.status in ('ativa', 'em_revisao') and v.status <> 'encerrado'
       and pa.has_sensitive and v.t_data_type is distinct from 'sensivel'
       and (not v_scoped or (public.in_my_areas(pa.area_id) and public.can_see_vendor(v.id)))
     order by pa.code, v.name;

  elsif p_code = 'PRIV-07' then
    return query
    select pa.code, pa.name, a.name,
           case when pa.reviewed_at is null then 'Nunca revisada' else 'Última revisão em ' || to_char(pa.reviewed_at, 'DD/MM/YYYY') end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao')
       and (pa.reviewed_at is null or pa.reviewed_at < v_today - interval '12 months')
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by (pa.has_sensitive or pa.has_children) desc, pa.code;

  elsif p_code = 'PRIV-08' then
    return query
    select left(r.id::text, 8), r.title, null::text,
           'Residual ' || r.residual_score || ' acima do apetite ' || ap.max_residual, true
      from public.vendor_risks r
      cross join (select x.max_residual from public.risk_appetite x
                   where x.category = 'privacidade' and x.status = 'vigente'
                   order by x.decided_at desc nulls last limit 1) ap
     where r.category = 'privacidade' and r.status in ('aberto', 'em_tratamento')
       and r.residual_score > ap.max_residual
       and not exists (select 1 from public.risk_acceptances ac
                        where ac.risk_id = r.id and ac.status = 'aprovado' and ac.valid_until >= v_today)
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.residual_score desc;

  elsif p_code = 'PRIV-09' then
    return query
    select null::text, v.name, a.name,
           case when not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
                then 'Sem decisão vigente' else 'Reavaliação vencida em ' || to_char(v.next_review_at, 'DD/MM/YYYY') end,
           bool_or(pa.has_sensitive)
      from public.vendors v
      join public.processing_activity_vendors l on l.vendor_id = v.id and l.ended_at is null
      join public.processing_activities pa on pa.id = l.activity_id and pa.status in ('ativa', 'em_revisao')
      left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.privacy_role in ('operador', 'suboperador')
       and (not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
            or v.next_review_at < v_today)
       and (not v_scoped or (public.can_see_vendor(v.id) and public.in_my_areas(pa.area_id)))
     group by v.id, v.name, a.name, v.next_review_at
     order by bool_or(pa.has_sensitive) desc, v.name;

  elsif p_code = 'PRIV-10' then
    return query
    select s.code, s.activity_code || ' ' || s.activity_name, a.name,
           round((extract(epoch from (s.concluded_at - s.created_at)) / 86400.0)::numeric, 1) || ' dias',
           (s.concluded_at - s.created_at) > interval '15 days'
      from public.ripd_screenings s join public.business_areas a on a.id = s.area_id
     where s.status = 'concluida' and s.concluded_at >= now() - interval '90 days'
       and (not v_scoped or public.in_my_areas(s.area_id))
     order by s.concluded_at desc;

  else
    raise exception 'Indicadores: código % não existe no módulo de Privacidade', p_code;
  end if;
end;
$function$;

-- Ficha do indicador: v2 com meta 0 (SQL Editor é caminho confiável; vai para a trilha).
update public.indicator_targets
   set name = 'Base legal sem registro da prova', unit = 'percentual', direction = 'max',
       target = 0, target_critical = 0, formula_version = 2,
       change_reason = '074: PRIV-01 v2 (referência ao teste de balanceamento e ao registro do consentimento)'
 where code = 'PRIV-01';

commit;

