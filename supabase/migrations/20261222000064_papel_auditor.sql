-- Fatia U19 da etapa 1b (revisão independente de 19/12/2026, achado B2: só o admin lê a trilha).
-- Decisão do Tanilo em 21/12/2026: papel novo "auditor", independente do programa de TPRM.
-- O auditor:
--   - lê o mesmo que o visitante (todos os fornecedores, riscos, avaliações, ROPA, RIPD, indicadores),
--     sempre com MFA;
--   - lê a trilha de auditoria (audit_log), que antes era só do admin;
--   - não grava nada: o mesmo gatilho que barra o visitante barra o auditor, agora também nas tabelas
--     que ainda não tinham o gatilho (exceto access_log, que registra o próprio acesso);
--   - não decide, não aprova, não assina: nenhuma função de ação o aceita (as listas de papéis delas
--     não mudam).
-- Corpos das funções copiados da 063; só mudam as listas de papéis (marcadas "auditor") e a trava de
-- escrita. O auditor é criado pelo SQL Editor, como os outros papéis (ver demo_roles.sql).
begin;

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role = any (array['admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'dpo', 'visitante', 'auditor']));

create or replace function public.is_auditor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'auditor');
$$;
revoke all on function public.is_auditor() from public;
grant execute on function public.is_auditor() to authenticated;

-- Trilha de auditoria: admin ou auditor, os dois com MFA.
drop policy if exists audit_log_select_admin on public.audit_log;
create policy audit_log_select_admin_auditor on public.audit_log
  for select to authenticated
  using ((select public.is_admin()) or ((select public.has_mfa()) and (select public.app_role()) = 'auditor'));

-- Solicitações de fornecedor: o auditor lê como o visitante.
create policy vendor_requests_select_auditor on public.vendor_requests
  for select to authenticated
  using ((select public.has_mfa()) and (select public.app_role()) = 'auditor');

-- Trava de escrita nas tabelas que ainda não tinham (visitante e auditor).
-- access_log fica de fora: é onde log_access registra a entrada de quem lê.
do $$
declare t text;
begin
  foreach t in array array['decision_rule_reviews', 'indicator_area_snapshots', 'indicator_snapshots',
                           'indicator_targets', 'risk_closure_files', 'risk_review_requests'] loop
    execute format('drop trigger if exists zz_block_visitor_writes on public.%I', t);
    execute format('create trigger zz_block_visitor_writes before insert or update or delete on public.%I
                    for each statement execute function public.block_visitor_writes()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------
-- Funções com lista de papéis de leitura (corpo vigente na 063)
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_member()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'dpo', 'visitante', 'auditor'),
    false);
$function$;

CREATE OR REPLACE FUNCTION public.block_visitor_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.trusted_backend() and public.is_visitor() then
    raise exception 'Somente leitura: visitante não altera dados';
  end if;
  if not private.trusted_backend() and public.is_auditor() then
    raise exception 'Somente leitura: auditor não altera dados';
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_read_ripd_all()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() in ('admin', 'analyst', 'dpo', 'ciso', 'committee', 'visitante', 'auditor'),
    false);
$function$;

CREATE OR REPLACE FUNCTION public.can_read_ropa_all()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    public.has_mfa() and public.app_role() in ('admin', 'analyst', 'dpo', 'visitante', 'auditor'),
    false);
$function$;

CREATE OR REPLACE FUNCTION public.privacy_indicators()
 RETURNS TABLE(code text, name text, unit text, direction text, value numeric, denominator numeric, critical_value numeric, target numeric, target_critical numeric, status text, formula_version smallint, ref_date date, scope text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role   text := public.app_role();
  v_scoped boolean;
  v_today  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if v_role is null or not coalesce(public.is_member(), false) then
    raise exception 'Indicadores: acesso restrito à equipe do programa (com MFA)';
  end if;
  v_scoped := v_role = 'risk_owner';

  -- Foto do dia (visão da empresa inteira), na primeira leitura de alguém da equipe.
  -- Visitante não grava (a demo pública não escreve), e o dono de risco também grava a visão
  -- inteira, não a dele, para a série não depender de quem abriu o painel primeiro.
  if v_role not in ('visitante', 'auditor') then  -- 064: auditor também não grava a foto
    insert into public.indicator_snapshots
      (code, ref_date, value, denominator, critical_value, status, formula_version)
    select t.code, v_today, x.value, x.denominator, x.critical_value,
           public._indicator_status(t.direction, t.unit, x.value, x.denominator, x.critical_value,
                                    t.target, t.target_critical),
           t.formula_version
      from public._privacy_indicator_values(false) x
      join public.indicator_targets t on t.code = x.code
    on conflict on constraint indicator_snapshots_code_ref_date_key do nothing;
  end if;

  -- Foto do dia por área (048), na mesma primeira leitura. Só contagem e percentual: mediana
  -- (dias) não se soma entre áreas, e informativo não tem meta.
  if v_role not in ('visitante', 'auditor') then  -- 064: auditor também não grava a foto
    insert into public.indicator_area_snapshots
      (code, area_id, ref_date, value, denominator, critical_value, formula_version)
    select t.code, a.id, v_today, x.value, x.denominator, x.critical_value, t.formula_version
      from public.business_areas a
      cross join lateral public._privacy_indicator_values(false, a.id) x
      join public.indicator_targets t on t.code = x.code
     where t.unit <> 'dias' and t.direction <> 'info'
    on conflict on constraint indicator_area_snapshots_code_area_id_ref_date_key do nothing;
  end if;

  return query
  select t.code, t.name, t.unit, t.direction, x.value, x.denominator, x.critical_value,
         t.target, t.target_critical,
         public._indicator_status(t.direction, t.unit, x.value, x.denominator, x.critical_value,
                                  t.target, t.target_critical),
         t.formula_version, v_today,
         case when v_scoped then 'minhas_areas' else 'empresa' end
    from public._privacy_indicator_values(v_scoped) x
    join public.indicator_targets t on t.code = x.code
   order by t.code;
end;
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

CREATE OR REPLACE FUNCTION public.tprm_risk_indicators()
 RETURNS TABLE(code text, grp text, name text, unit text, direction text, value numeric, denominator numeric, critical_value numeric, target numeric, target_critical numeric, status text, formula_version smallint, ref_date date, scope text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role   text := public.app_role();
  v_scoped boolean;
  v_today  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  -- coalesce: sem perfil ativo, app_role() é nulo e a checagem não pode passar (lição da 044).
  if v_role is null or not coalesce(public.is_member(), false) then
    raise exception 'Indicadores: acesso restrito à equipe do programa (com MFA)';
  end if;
  v_scoped := v_role = 'risk_owner';

  -- Foto do dia (empresa inteira), como na 043: visitante não grava.
  if v_role not in ('visitante', 'auditor') then  -- 064: auditor também não grava a foto
    insert into public.indicator_snapshots
      (code, ref_date, value, denominator, critical_value, status, formula_version)
    select t.code, v_today, x.value, x.denominator, x.critical_value,
           public._indicator_status(t.direction, t.unit, x.value, x.denominator, x.critical_value,
                                    t.target, t.target_critical),
           t.formula_version
      from public._tprm_risk_indicator_values(false) x
      join public.indicator_targets t on t.code = x.code
    on conflict on constraint indicator_snapshots_code_ref_date_key do nothing;
  end if;

  -- Foto do dia por área (048), na mesma primeira leitura. Só contagem e percentual: mediana
  -- (dias) não se soma entre áreas, e informativo não tem meta.
  if v_role not in ('visitante', 'auditor') then  -- 064: auditor também não grava a foto
    insert into public.indicator_area_snapshots
      (code, area_id, ref_date, value, denominator, critical_value, formula_version)
    select t.code, a.id, v_today, x.value, x.denominator, x.critical_value, t.formula_version
      from public.business_areas a
      cross join lateral public._tprm_risk_indicator_values(false, a.id) x
      join public.indicator_targets t on t.code = x.code
     where t.unit <> 'dias' and t.direction <> 'info'
    on conflict on constraint indicator_area_snapshots_code_area_id_ref_date_key do nothing;
  end if;

  return query
  select t.code, t.grp, t.name, t.unit, t.direction, x.value, x.denominator, x.critical_value,
         t.target, t.target_critical,
         public._indicator_status(t.direction, t.unit, x.value, x.denominator, x.critical_value,
                                  t.target, t.target_critical),
         t.formula_version, v_today,
         case when v_scoped then 'minhas_areas' else 'empresa' end
    from public._tprm_risk_indicator_values(v_scoped) x
    join public.indicator_targets t on t.code = x.code
   order by t.code;
end;
$function$;

commit;
