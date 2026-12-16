-- 048: foto diária por área, para o dono de risco ver a tendência do próprio escopo.
--
-- Pedido de Tanilo em 16/12/2026, depois do redesenho (docs/propostas/indicadores-redesenho.md).
-- A foto da 043 é da empresa inteira e, desde a 047, o dono de risco não a lê. Ferramentas de GRC
-- guardam a medição por unidade de negócio e somam para a empresa; cada gestor vê a série da
-- própria unidade. Aqui:
--   * indicator_area_snapshots: uma linha por indicador, área e dia. Append-only, como a 043.
--     Leitura: membros que não são dono de risco veem todas as áreas; o dono de risco só as áreas
--     que vê (in_my_areas: a do perfil e as que gere). Nunca item, só números.
--   * As funções internas de cálculo ganham p_area (opcional). Cada item conta numa área só:
--     operação e triagem pela própria área, fornecedor pela área do cadastro, achado, ação e
--     decisão pela área do fornecedor, risco pela área do fornecedor ou, sem fornecedor, pela área
--     do perfil do dono (_risk_area_id). Sem p_area, nada muda.
--   * privacy_indicators() e tprm_risk_indicators() gravam também a foto por área, na mesma
--     primeira leitura do dia (sem cron e sem chave nova). Visitante não grava.
--   * Ficam fora da foto por área os indicadores em dias (mediana não se soma) e os informativos.
--
-- Limite conhecido: a soma das áreas do dono de risco aproxima o escopo dele. Fornecedor de outra
-- área de que ele é dono do negócio, ou risco de outra área que ele possui, entram no número do
-- dia (função) e não na série (áreas). A tela diz isso.
--
-- Só dados sintéticos. Idempotente. Depende da 043, da 045 e da 047.

begin;

-- 1. Área do risco ------------------------------------------------------------------------------
create or replace function public._risk_area_id(p_risk uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(v.area_id, p.area_id)
    from public.vendor_risks r
    left join public.vendors v on v.id = r.vendor_id
    left join public.profiles p on p.user_id = r.risk_owner_id
   where r.id = p_risk;
$$;

revoke all on function public._risk_area_id(uuid) from public, anon, authenticated;

-- 2. Foto por área, append-only -----------------------------------------------------------------
create table if not exists public.indicator_area_snapshots (
  id              bigint generated always as identity primary key,
  code            text not null references public.indicator_targets (code) on delete restrict,
  area_id         uuid not null references public.business_areas (id) on delete restrict,
  ref_date        date not null,
  value           numeric,
  denominator     numeric,
  critical_value  numeric,
  formula_version smallint not null,
  taken_at        timestamptz not null default now(),
  unique (code, area_id, ref_date)
);

comment on table public.indicator_area_snapshots is
  'Foto diária dos indicadores por área (048). Append-only. O dono de risco lê só as áreas que vê.';

drop trigger if exists indicator_area_snapshots_append_only on public.indicator_area_snapshots;
create trigger indicator_area_snapshots_append_only
  before update or delete on public.indicator_area_snapshots
  for each row execute function public.indicator_snapshots_append_only();
drop trigger if exists indicator_area_snapshots_no_truncate on public.indicator_area_snapshots;
create trigger indicator_area_snapshots_no_truncate
  before truncate on public.indicator_area_snapshots
  for each statement execute function public.indicator_snapshots_append_only();

alter table public.indicator_area_snapshots enable row level security;
alter table public.indicator_area_snapshots force row level security;
drop policy if exists indicator_area_snapshots_select on public.indicator_area_snapshots;
create policy indicator_area_snapshots_select on public.indicator_area_snapshots
  for select to authenticated
  using ((select coalesce(public.is_member()
                          and (public.app_role() <> 'risk_owner' or public.in_my_areas(area_id)), false)));
revoke all on public.indicator_area_snapshots from anon, authenticated;
grant select on public.indicator_area_snapshots to authenticated;

-- 3. Cálculo com área (substitui as versões de um argumento) -----------------------------------
drop function if exists public._privacy_indicator_values(boolean);
drop function if exists public._tprm_risk_indicator_values(boolean);

create or replace function public._privacy_indicator_values(p_scoped boolean, p_area uuid default null)
returns table (code text, value numeric, denominator numeric, critical_value numeric)
language sql
stable
security definer
set search_path = ''
as $$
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
  -- PRIV-01: bases que dependem de prova fora do ROPA (informativo na v1)
  select 'PRIV-01', count(*) filter (where o.legal_basis in ('legitimo_interesse', 'consentimento'))::numeric,
         count(*)::numeric, null::numeric
    from ops o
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
$$;

revoke all on function public._privacy_indicator_values(boolean, uuid) from public, anon, authenticated;

create or replace function public._tprm_risk_indicator_values(p_scoped boolean, p_area uuid default null)
returns table (code text, value numeric, denominator numeric, critical_value numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with
  today as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  ven as (
    select v.* from public.vendors v
     where v.status <> 'encerrado'
       and (not p_scoped or public.can_see_vendor(v.id))
       and (p_area is null or v.area_id = p_area)
  ),
  -- Com p_area (foto por área, 048): fornecedor, achado, ação e decisão pela área do fornecedor;
  -- risco por public._risk_area_id(); área pela própria área.
  in_area as (select v.id from public.vendors v where p_area is null or v.area_id = p_area),
  risks as (
    select r.* from public.vendor_risks r
     where (not p_scoped or public.can_see_risk(r.id))
       and (p_area is null or public._risk_area_id(r.id) = p_area)
  ),
  open_risks as (select r.* from risks r where r.status in ('aberto', 'em_tratamento')),
  -- Apetite vigente mais recente de cada categoria (categoria sem apetite fica fora, como na 025).
  appetite as (
    select distinct on (a.category) a.category, a.max_residual
      from public.risk_appetite a
     where a.status = 'vigente'
     order by a.category, a.decided_at desc nulls last
  ),
  over_appetite as (
    select r.id, r.vendor_id, r.residual_score
      from open_risks r join appetite ap on ap.category = r.category
     where r.residual_score > ap.max_residual
       and not exists (select 1 from public.risk_acceptances ac
                        where ac.risk_id = r.id and ac.status = 'aprovado'
                          and ac.valid_until >= (select d from today))
  ),
  crit as (select v.* from ven v where v.is_critical or v.tier = 1),
  offb as (
    select v.id,
           coalesce((select max(l.at) from public.audit_log l
                      where l.entity = 'vendors' and l.entity_id = v.id::text
                        and l.after ->> 'status' = 'em_offboarding'
                        and l.before ->> 'status' is distinct from 'em_offboarding'),
                    v.updated_at) as since
      from ven v
     where v.status = 'em_offboarding'
       and exists (select 1 from public.vendor_risks r
                    where r.vendor_id = v.id and r.status in ('aberto', 'em_tratamento'))
  ),
  decisions as (
    select extract(epoch from (d.decided_at - a.created_at)) / 86400.0 as days
      from public.vendor_decisions d
      join public.assessments a on a.id = d.assessment_id
     where d.decided_at >= now() - interval '90 days'
       and (not p_scoped or public.can_see_vendor(d.vendor_id))
       and d.vendor_id in (select id from in_area)
  ),
  actions as (
    select ra.* from public.remediation_actions ra
     where ra.status = 'concluida' and ra.due_date is not null
       and ra.validated_at >= now() - interval '90 days'
       and (not p_scoped
            or (ra.risk_id is not null and public.can_see_risk(ra.risk_id))
            or (ra.risk_id is null and public.can_see_vendor(ra.vendor_id)))
       and ra.vendor_id in (select id from in_area)
  ),
  areas as (
    select a.id, a.name,
           exists (select 1 from public.processing_activities pa
                    where pa.area_id = a.id and pa.status in ('ativa', 'em_revisao')
                      and (pa.has_sensitive or pa.has_children))
           or exists (select 1 from public.ripd_screenings s
                       where s.area_id = a.id and s.status = 'rascunho') as sensitive
      from public.business_areas a
     where (a.manager_id is null
            or not exists (select 1 from public.profiles p where p.user_id = a.manager_id and p.is_active))
       and (exists (select 1 from public.processing_activities pa
                     where pa.area_id = a.id and pa.status in ('ativa', 'em_revisao'))
            or exists (select 1 from public.vendors v where v.area_id = a.id and v.status <> 'encerrado')
            or exists (select 1 from public.ripd_screenings s where s.area_id = a.id and s.status = 'rascunho'))
       and (not p_scoped or public.in_my_areas(a.id))
       and (p_area is null or a.id = p_area)
  )
  -- TPRM-01: crítico ou Tier 1 com decisão vigente (percentual em dia; crítico = os que faltam)
  select 'TPRM-01',
         count(*) filter (where exists (select 1 from public.vendor_decisions vd
                                         where vd.vendor_id = c.id and vd.status = 'vigente'))::numeric,
         count(*)::numeric,
         count(*) filter (where not exists (select 1 from public.vendor_decisions vd
                                             where vd.vendor_id = c.id and vd.status = 'vigente'))::numeric
    from crit c
  union all
  -- TPRM-02: ativo com reavaliação em dia; crítico = Tier 1 ou crítico com reavaliação vencida
  select 'TPRM-02',
         count(*) filter (where v.next_review_at >= (select d from today))::numeric,
         count(*)::numeric,
         count(*) filter (where v.next_review_at < (select d from today) and (v.is_critical or v.tier = 1))::numeric
    from ven v
   where v.status = 'ativo' and v.next_review_at is not null
  union all
  -- TPRM-03: fornecedor com pelo menos um risco acima do apetite, sem aceite válido
  select 'TPRM-03', n, null::numeric, n
    from (select count(distinct o.vendor_id)::numeric as n
            from over_appetite o join ven v on v.id = o.vendor_id) q
  union all
  -- TPRM-04: crítico sem dono do negócio elegível (dono de risco ativo)
  select 'TPRM-04', n, null::numeric, n
    from (select count(*)::numeric as n from ven v
           where v.is_critical
             and (v.business_owner_id is null or not public.is_eligible_owner(v.business_owner_id))) q
  union all
  -- TPRM-05: crítico sem alternativa (ou difícil de trocar) e sem plano de saída
  select 'TPRM-05', n, null::numeric, n
    from (select count(*)::numeric as n from ven v
           where v.is_critical and (v.c_no_alternative or v.c_hard_to_replace)
             and coalesce(btrim(v.exit_plan), '') = '') q
  union all
  -- TPRM-06: achados críticos e altos vencidos ÷ achados abertos; crítico = severidade crítica
  select 'TPRM-06',
         count(*) filter (where f.severity in ('critico', 'alto') and f.due_date < (select d from today))::numeric,
         count(*)::numeric,
         count(*) filter (where f.severity = 'critico' and f.due_date < (select d from today))::numeric
    from public.findings f
   where f.status in ('aberto', 'em_tratamento')
     and (not p_scoped or public.can_see_vendor(f.vendor_id))
     and f.vendor_id in (select id from in_area)
  union all
  -- TPRM-07: em offboarding com risco aberto; crítico = há mais de 30 dias (data da audit_log)
  select 'TPRM-07', count(*)::numeric, null::numeric,
         count(*) filter (where o.since < now() - interval '30 days')::numeric
    from offb o
  union all
  -- TPRM-08 (sentinela): encerrado com risco aberto. Olha todos os fornecedores, não só os vivos.
  select 'TPRM-08', n, null::numeric, n
    from (select count(*)::numeric as n from public.vendors v
           where v.status = 'encerrado'
             and exists (select 1 from public.vendor_risks r
                          where r.vendor_id = v.id and r.status in ('aberto', 'em_tratamento'))
             and (not p_scoped or public.can_see_vendor(v.id))
             and v.id in (select id from in_area)) q
  union all
  -- TPRM-09: exceção vencida sem decisão mais nova para o mesmo fornecedor
  select 'TPRM-09', n, null::numeric, n
    from (select count(*)::numeric as n from public.vendor_decisions vd
           where vd.is_exception
             and (vd.status = 'vencida' or (vd.status = 'vigente' and vd.exception_valid_until < (select d from today)))
             and not exists (select 1 from public.vendor_decisions d2
                              where d2.vendor_id = vd.vendor_id and d2.id <> vd.id
                                and d2.decided_at > vd.decided_at and d2.status in ('vigente', 'pendente'))
             and (not p_scoped or public.can_see_vendor(vd.vendor_id))
             and vd.vendor_id in (select id from in_area)) q
  union all
  -- TPRM-10: mediana, em dias, da criação da avaliação até a decisão (últimos 90 dias)
  select 'TPRM-10', round((percentile_cont(0.5) within group (order by x.days))::numeric, 1),
         count(*)::numeric, null::numeric
    from decisions x
  union all
  -- RISK-01: alto ou crítico (inerente >= 10) com revisão em dia; crítico = inerente >= 20 vencido
  select 'RISK-01',
         count(*) filter (where r.next_review_at >= (select d from today))::numeric,
         count(*)::numeric,
         count(*) filter (where r.inherent_score >= 20
                            and (r.next_review_at is null or r.next_review_at < (select d from today)))::numeric
    from open_risks r
   where r.inherent_score >= 10
  union all
  -- RISK-02: ações concluídas nos últimos 90 dias validadas até o prazo
  select 'RISK-02',
         count(*) filter (where (a.validated_at at time zone 'America/Sao_Paulo')::date <= a.due_date)::numeric,
         count(*)::numeric, null::numeric
    from actions a
  union all
  -- RISK-03: risco aberto acima do apetite da categoria, sem aceite válido
  select 'RISK-03', n, null::numeric, n
    from (select case when not exists (select 1 from appetite) then null
                      else (select count(*) from over_appetite)::numeric end as n) q
  union all
  -- RISK-04 (aproximação): aberto há 30 dias, nunca revisado, sem alvo e residual = inerente
  select 'RISK-04', count(*)::numeric, null::numeric, null::numeric
    from open_risks r
   where r.created_at < now() - interval '30 days'
     and r.last_reviewed_at is null and r.target_score is null
     and r.residual_score is not distinct from r.inherent_score
  union all
  -- RISK-05: aberto sem dono elegível
  select 'RISK-05', n, null::numeric, n
    from (select count(*)::numeric as n from open_risks r
           where r.risk_owner_id is null or not public.is_eligible_owner(r.risk_owner_id)) q
  union all
  -- RISK-06 (sentinela): aceite aprovado sem todas as assinaturas da alçada, ou autoaprovado
  select 'RISK-06', n, null::numeric, n
    from (select count(*)::numeric as n from public.risk_acceptances ac
           where ac.status = 'aprovado'
             and (exists (select 1 from unnest(ac.required_levels) lv(level)
                           where not exists (select 1 from public.acceptance_approvals ap
                                              where ap.acceptance_id = ac.id and ap.level = lv.level
                                                and ap.decision = 'aprovado'))
                  or exists (select 1 from public.acceptance_approvals ap
                              where ap.acceptance_id = ac.id and ap.approver_id = ac.requested_by))
             and (not p_scoped or public.can_see_risk(ac.risk_id))
             and (p_area is null or public._risk_area_id(ac.risk_id) = p_area)) q
  union all
  -- RISK-07: fonte ainda não existe (vínculo risco x controle e teste de controle)
  select 'RISK-07', null::numeric, null::numeric, null::numeric
  union all
  -- RISK-08 (aproximação): alto ou crítico sem controle descrito e residual = inerente
  select 'RISK-08', count(*)::numeric, null::numeric,
         count(*) filter (where r.inherent_score >= 20)::numeric
    from open_risks r
   where r.inherent_score >= 10 and coalesce(btrim(r.existing_controls), '') = ''
     and r.residual_score is not distinct from r.inherent_score
  union all
  -- RISK-09: risco ainda "aceito" sem aceite aprovado válido hoje (a rotina diária não rodou)
  select 'RISK-09', n, null::numeric, n
    from (select count(*)::numeric as n from risks r
           where r.status = 'aceito'
             and not exists (select 1 from public.risk_acceptances ac
                              where ac.risk_id = r.id and ac.status = 'aprovado'
                                and ac.valid_until >= (select d from today))) q
  union all
  -- RISK-10: área com operação, fornecedor ou triagem e sem gestor ativo; crítico = sensível
  select 'RISK-10', count(*)::numeric, null::numeric, count(*) filter (where a.sensitive)::numeric
    from areas a;
$$;

revoke all on function public._tprm_risk_indicator_values(boolean, uuid) from public, anon, authenticated;

-- 4. Leitura: grava também a foto por área ---------------------------------------------------
create or replace function public.privacy_indicators()
returns table (
  code text, name text, unit text, direction text, value numeric, denominator numeric,
  critical_value numeric, target numeric, target_critical numeric, status text,
  formula_version smallint, ref_date date, scope text)
language plpgsql
security definer
set search_path = ''
as $$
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
  if v_role <> 'visitante' then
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
  if v_role <> 'visitante' then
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
$$;

create or replace function public.tprm_risk_indicators()
returns table (
  code text, grp text, name text, unit text, direction text, value numeric, denominator numeric,
  critical_value numeric, target numeric, target_critical numeric, status text,
  formula_version smallint, ref_date date, scope text)
language plpgsql
security definer
set search_path = ''
as $$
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
  if v_role <> 'visitante' then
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
  if v_role <> 'visitante' then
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
$$;

commit;
