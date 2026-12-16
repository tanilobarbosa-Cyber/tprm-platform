-- 045: Indicadores de TPRM e do núcleo de Riscos (passo 3 da proposta de indicadores).
--
-- Proposta aprovada por Tanilo em 09/12/2026: docs/propostas/indicadores-privacidade.md, seções
-- 5.2 (TPRM-01 a TPRM-10) e 5.3 (RISK-01 a RISK-10). Reaproveita a ficha (indicator_targets), a
-- foto diária append-only (indicator_snapshots) e a regra de faixa (_indicator_status) da 043.
--
--   * tprm_risk_indicators(): valores agregados dos 20. Leem todos os membros com MFA; o dono de
--     risco vê só os fornecedores e riscos que já vê (can_see_vendor, can_see_risk, in_my_areas).
--   * tprm_risk_indicator_detail(code): lista de itens (nome de fornecedor, título de risco,
--     área; nunca dado pessoal). Diferente da Privacidade, CISO e comitê LEEM o detalhe, porque
--     já leem fornecedores e riscos hoje (seção 6 da proposta, decisão de 09/12/2026).
--   * RISK-07 (controles críticos com falha) fica na ficha, mas sem valor ("sem_dados"): a
--     fonte (vínculo risco x controle e teste de controle) ainda não existe.
--
-- Sentinelas (TPRM-08 e RISK-06): meta 0 sempre. O app barra; só o SQL Editor passa. Um valor
-- acima de 0 é vermelho e pede investigação pela audit_log.
--
-- Aproximações registradas na ficha: RISK-04 (risco esquecido = sem revisão, sem alvo e com
-- residual igual ao inerente há 30 dias) e RISK-08 (existing_controls é texto livre).
-- Faixas por score (iguais à 002): crítico >= 20, alto >= 10.
--
-- Só dados sintéticos. Idempotente. Depende da 043 e da 044.

begin;

-- 1. Fichas -------------------------------------------------------------------------------------
-- Percentual "min": value = itens em dia, denominator = universo, critical_value = itens do
-- recorte crítico fora da meta. Contagem "max": value = itens fora, critical_value = recorte.
insert into public.indicator_targets (code, grp, name, unit, direction, target, target_critical) values
  ('TPRM-01', 'tprm',   'Fornecedores críticos com decisão vigente',    'percentual', 'min', 100, 0),
  ('TPRM-02', 'tprm',   'Reavaliações no prazo',                        'percentual', 'min', 90,  0),
  ('TPRM-03', 'tprm',   'Fornecedores acima do apetite',                'contagem',   'max', 0,   0),
  ('TPRM-04', 'tprm',   'Fornecedor crítico sem dono válido',           'contagem',   'max', 0,   0),
  ('TPRM-05', 'tprm',   'Crítico sem alternativa e sem plano de saída', 'contagem',   'max', 0,   0),
  ('TPRM-06', 'tprm',   'Achados críticos e altos vencidos',            'percentual', 'max', 5,   0),
  ('TPRM-07', 'tprm',   'Offboarding com risco aberto',                 'contagem',   'max', 0,   0),
  ('TPRM-08', 'tprm',   'Sentinela: encerrado com risco aberto',        'contagem',   'max', 0,   0),
  ('TPRM-09', 'tprm',   'Exceções de scorecard vencidas',               'contagem',   'max', 0,   0),
  ('TPRM-10', 'tprm',   'Tempo até a decisão do fornecedor (mediana)',  'dias',       'max', 15,  null),
  ('RISK-01', 'riscos', 'Riscos materiais com revisão em dia',          'percentual', 'min', 95,  0),
  ('RISK-02', 'riscos', 'Tratamentos entregues no prazo',               'percentual', 'min', 85,  null),
  ('RISK-03', 'riscos', 'Riscos residuais acima do apetite',            'contagem',   'max', 0,   0),
  ('RISK-04', 'riscos', 'Riscos registrados sem avaliação',             'contagem',   'max', 0,   null),
  ('RISK-05', 'riscos', 'Riscos sem dono válido',                       'contagem',   'max', 0,   0),
  ('RISK-06', 'riscos', 'Sentinela: aceite fora da alçada',             'contagem',   'max', 0,   0),
  ('RISK-07', 'riscos', 'Controles críticos com falha',                 'contagem',   'max', 0,   null),
  ('RISK-08', 'riscos', 'Exposição sem controle registrado',            'contagem',   'max', 0,   0),
  ('RISK-09', 'riscos', 'Aceites de risco vencidos',                    'contagem',   'max', 0,   0),
  ('RISK-10', 'riscos', 'Área sem gestor',                              'contagem',   'max', 0,   0)
on conflict (code) do nothing;

-- 2. Cálculo (interno) --------------------------------------------------------------------------
-- Universo: fornecedor vivo = não encerrado; risco aberto = aberto ou em tratamento; achado
-- aberto = aberto ou em tratamento. Data de referência em America/Sao_Paulo.
create or replace function public._tprm_risk_indicator_values(p_scoped boolean)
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
  ),
  risks as (
    select r.* from public.vendor_risks r
     where (not p_scoped or public.can_see_risk(r.id))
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
  ),
  actions as (
    select ra.* from public.remediation_actions ra
     where ra.status = 'concluida' and ra.due_date is not null
       and ra.validated_at >= now() - interval '90 days'
       and (not p_scoped
            or (ra.risk_id is not null and public.can_see_risk(ra.risk_id))
            or (ra.risk_id is null and public.can_see_vendor(ra.vendor_id)))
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
             and (not p_scoped or public.can_see_vendor(v.id))) q
  union all
  -- TPRM-09: exceção vencida sem decisão mais nova para o mesmo fornecedor
  select 'TPRM-09', n, null::numeric, n
    from (select count(*)::numeric as n from public.vendor_decisions vd
           where vd.is_exception
             and (vd.status = 'vencida' or (vd.status = 'vigente' and vd.exception_valid_until < (select d from today)))
             and not exists (select 1 from public.vendor_decisions d2
                              where d2.vendor_id = vd.vendor_id and d2.id <> vd.id
                                and d2.decided_at > vd.decided_at and d2.status in ('vigente', 'pendente'))
             and (not p_scoped or public.can_see_vendor(vd.vendor_id))) q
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
             and (not p_scoped or public.can_see_risk(ac.risk_id))) q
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

revoke all on function public._tprm_risk_indicator_values(boolean) from public, anon, authenticated;

-- 3. Leitura dos valores (agregados) ------------------------------------------------------------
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

revoke all on function public.tprm_risk_indicators() from public, anon;
grant execute on function public.tprm_risk_indicators() to authenticated;

-- 4. Detalhe (lista de itens) -------------------------------------------------------------------
-- Nome de fornecedor (sintético), título de risco, código de achado e área. Nunca dado pessoal:
-- dono aparece só como "sem dono" ou "inativo", nunca pelo nome ou e-mail.
create or replace function public.tprm_risk_indicator_detail(p_code text)
returns table (item_ref text, item_name text, area_name text, note text, critical boolean)
language plpgsql
stable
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

  if p_code = 'TPRM-01' then
    return query
    select null::text, v.name, a.name, 'Sem decisão vigente (' || case when v.is_critical then 'crítico' else 'Tier 1' end || ')', true
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and (v.is_critical or v.tier = 1)
       and not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
       and (not v_scoped or public.can_see_vendor(v.id))
     order by v.name;

  elsif p_code = 'TPRM-02' then
    return query
    select null::text, v.name, a.name, 'Reavaliação vencida em ' || to_char(v.next_review_at, 'DD/MM/YYYY'),
           v.is_critical or v.tier = 1
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status = 'ativo' and v.next_review_at < v_today
       and (not v_scoped or public.can_see_vendor(v.id))
     order by (v.is_critical or v.tier = 1) desc, v.next_review_at;

  elsif p_code in ('TPRM-03', 'RISK-03') then
    return query
    select left(r.id::text, 8), case when p_code = 'TPRM-03' then v.name || ': ' || r.title else r.title end,
           a.name, 'Categoria ' || r.category || ': residual ' || r.residual_score || ' acima do apetite ' || ap.max_residual, true
      from public.vendor_risks r
      join lateral (select x.max_residual from public.risk_appetite x
                     where x.category = r.category and x.status = 'vigente'
                     order by x.decided_at desc nulls last limit 1) ap on true
      left join public.vendors v on v.id = r.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where r.status in ('aberto', 'em_tratamento') and r.residual_score > ap.max_residual
       and not exists (select 1 from public.risk_acceptances ac
                        where ac.risk_id = r.id and ac.status = 'aprovado' and ac.valid_until >= v_today)
       and (p_code = 'RISK-03' or (v.id is not null and v.status <> 'encerrado'))
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.residual_score desc;

  elsif p_code = 'TPRM-04' then
    return query
    select null::text, v.name, a.name,
           case when v.business_owner_id is null then 'Sem dono do negócio' else 'Dono inativo ou sem papel de dono de risco' end, true
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.is_critical
       and (v.business_owner_id is null or not public.is_eligible_owner(v.business_owner_id))
       and (not v_scoped or public.can_see_vendor(v.id))
     order by v.name;

  elsif p_code = 'TPRM-05' then
    return query
    select null::text, v.name, a.name,
           case when v.c_no_alternative then 'Sem alternativa' else 'Difícil de trocar' end || '; plano de saída vazio', true
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.is_critical and (v.c_no_alternative or v.c_hard_to_replace)
       and coalesce(btrim(v.exit_plan), '') = ''
       and (not v_scoped or public.can_see_vendor(v.id))
     order by v.name;

  elsif p_code = 'TPRM-06' then
    return query
    select f.control_code, v.name || ': ' || f.title, a.name,
           'Severidade ' || f.severity || '; venceu há ' || (v_today - f.due_date) || ' dias', f.severity = 'critico'
      from public.findings f
      join public.vendors v on v.id = f.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where f.status in ('aberto', 'em_tratamento') and f.severity in ('critico', 'alto') and f.due_date < v_today
       and (not v_scoped or public.can_see_vendor(f.vendor_id))
     order by (f.severity = 'critico') desc, f.due_date;

  elsif p_code = 'TPRM-07' then
    return query
    select null::text, x.name, x.area, 'Em offboarding desde ' || to_char(x.since, 'DD/MM/YYYY') || ' com '
           || x.n || ' risco(s) aberto(s)', x.since < now() - interval '30 days'
      from (select v.name, a.name as area,
                   coalesce((select max(l.at) from public.audit_log l
                              where l.entity = 'vendors' and l.entity_id = v.id::text
                                and l.after ->> 'status' = 'em_offboarding'
                                and l.before ->> 'status' is distinct from 'em_offboarding'), v.updated_at) as since,
                   (select count(*) from public.vendor_risks r
                     where r.vendor_id = v.id and r.status in ('aberto', 'em_tratamento')) as n
              from public.vendors v left join public.business_areas a on a.id = v.area_id
             where v.status = 'em_offboarding'
               and (not v_scoped or public.can_see_vendor(v.id))) x
     where x.n > 0
     order by x.since;

  elsif p_code = 'TPRM-08' then
    return query
    select left(r.id::text, 8), v.name || ': ' || r.title, a.name,
           'Fornecedor encerrado com risco ' || r.status || '; investigar na trilha de auditoria', true
      from public.vendors v
      join public.vendor_risks r on r.vendor_id = v.id and r.status in ('aberto', 'em_tratamento')
      left join public.business_areas a on a.id = v.area_id
     where v.status = 'encerrado'
       and (not v_scoped or public.can_see_vendor(v.id))
     order by v.name;

  elsif p_code = 'TPRM-09' then
    return query
    select left(d.id::text, 8), v.name, a.name,
           'Exceção válida até ' || to_char(d.exception_valid_until, 'DD/MM/YYYY') || '; sem nova decisão', true
      from public.vendor_decisions d
      join public.vendors v on v.id = d.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where d.is_exception
       and (d.status = 'vencida' or (d.status = 'vigente' and d.exception_valid_until < v_today))
       and not exists (select 1 from public.vendor_decisions d2
                        where d2.vendor_id = d.vendor_id and d2.id <> d.id
                          and d2.decided_at > d.decided_at and d2.status in ('vigente', 'pendente'))
       and (not v_scoped or public.can_see_vendor(d.vendor_id))
     order by d.exception_valid_until;

  elsif p_code = 'TPRM-10' then
    return query
    select left(d.id::text, 8), v.name, a.name,
           round((extract(epoch from (d.decided_at - s.created_at)) / 86400.0)::numeric, 1) || ' dias',
           (d.decided_at - s.created_at) > interval '15 days'
      from public.vendor_decisions d
      join public.assessments s on s.id = d.assessment_id
      join public.vendors v on v.id = d.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where d.decided_at >= now() - interval '90 days'
       and (not v_scoped or public.can_see_vendor(d.vendor_id))
     order by d.decided_at desc;

  elsif p_code = 'RISK-01' then
    return query
    select left(r.id::text, 8), r.title, a.name,
           'Inerente ' || r.inherent_score || '; ' || case when r.next_review_at is null then 'sem data de revisão'
                                                          else 'revisão vencida em ' || to_char(r.next_review_at, 'DD/MM/YYYY') end,
           r.inherent_score >= 20
      from public.vendor_risks r
      left join public.vendors v on v.id = r.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where r.status in ('aberto', 'em_tratamento') and r.inherent_score >= 10
       and (r.next_review_at is null or r.next_review_at < v_today)
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.inherent_score desc, r.next_review_at nulls first;

  elsif p_code = 'RISK-02' then
    return query
    select left(ra.id::text, 8), ra.title, a.name,
           'Prazo ' || to_char(ra.due_date, 'DD/MM/YYYY') || '; validada em '
           || to_char(ra.validated_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'),
           false
      from public.remediation_actions ra
      left join public.vendors v on v.id = ra.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where ra.status = 'concluida' and ra.due_date is not null
       and ra.validated_at >= now() - interval '90 days'
       and (ra.validated_at at time zone 'America/Sao_Paulo')::date > ra.due_date
       and (not v_scoped
            or (ra.risk_id is not null and public.can_see_risk(ra.risk_id))
            or (ra.risk_id is null and public.can_see_vendor(ra.vendor_id)))
     order by ra.validated_at desc;

  elsif p_code = 'RISK-04' then
    return query
    select left(r.id::text, 8), r.title, a.name,
           'Registrado em ' || to_char(r.created_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '; sem revisão nem alvo',
           false
      from public.vendor_risks r
      left join public.vendors v on v.id = r.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where r.status in ('aberto', 'em_tratamento') and r.created_at < now() - interval '30 days'
       and r.last_reviewed_at is null and r.target_score is null
       and r.residual_score is not distinct from r.inherent_score
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.created_at;

  elsif p_code = 'RISK-05' then
    return query
    select left(r.id::text, 8), r.title, a.name,
           case when r.risk_owner_id is null then 'Sem dono' else 'Dono inativo ou sem papel de dono de risco' end, true
      from public.vendor_risks r
      left join public.vendors v on v.id = r.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where r.status in ('aberto', 'em_tratamento')
       and (r.risk_owner_id is null or not public.is_eligible_owner(r.risk_owner_id))
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.residual_score desc nulls last;

  elsif p_code = 'RISK-06' then
    return query
    select left(ac.id::text, 8), r.title, null::text,
           case when exists (select 1 from public.acceptance_approvals ap
                              where ap.acceptance_id = ac.id and ap.approver_id = ac.requested_by)
                then 'Quem pediu também aprovou' else 'Falta assinatura exigida pela alçada' end
           || '; investigar na trilha de auditoria', true
      from public.risk_acceptances ac
      join public.vendor_risks r on r.id = ac.risk_id
     where ac.status = 'aprovado'
       and (exists (select 1 from unnest(ac.required_levels) lv(level)
                     where not exists (select 1 from public.acceptance_approvals ap
                                        where ap.acceptance_id = ac.id and ap.level = lv.level
                                          and ap.decision = 'aprovado'))
            or exists (select 1 from public.acceptance_approvals ap
                        where ap.acceptance_id = ac.id and ap.approver_id = ac.requested_by))
       and (not v_scoped or public.can_see_risk(ac.risk_id))
     order by ac.decided_at desc nulls last;

  elsif p_code = 'RISK-07' then
    return; -- fonte ainda não existe (vínculo risco x controle e teste de controle)

  elsif p_code = 'RISK-08' then
    return query
    select left(r.id::text, 8), r.title, a.name,
           'Inerente ' || r.inherent_score || '; nenhum controle descrito e residual igual ao inerente',
           r.inherent_score >= 20
      from public.vendor_risks r
      left join public.vendors v on v.id = r.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where r.status in ('aberto', 'em_tratamento') and r.inherent_score >= 10
       and coalesce(btrim(r.existing_controls), '') = ''
       and r.residual_score is not distinct from r.inherent_score
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.inherent_score desc;

  elsif p_code = 'RISK-09' then
    return query
    select left(r.id::text, 8), r.title, a.name,
           coalesce('Aceite venceu em ' || to_char(
             (select max(ac.valid_until) from public.risk_acceptances ac where ac.risk_id = r.id), 'DD/MM/YYYY'),
             'Sem aceite registrado') || '; risco segue como aceito', true
      from public.vendor_risks r
      left join public.vendors v on v.id = r.vendor_id
      left join public.business_areas a on a.id = v.area_id
     where r.status = 'aceito'
       and not exists (select 1 from public.risk_acceptances ac
                        where ac.risk_id = r.id and ac.status = 'aprovado' and ac.valid_until >= v_today)
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.title;

  elsif p_code = 'RISK-10' then
    return query
    select null::text, 'Área ' || a.name, a.name,
           case when a.manager_id is null then 'Sem gestor' else 'Gestor inativo' end
           || '; ' || (select count(*) from public.processing_activities pa
                        where pa.area_id = a.id and pa.status in ('ativa', 'em_revisao')) || ' operação(ões), '
           || (select count(*) from public.vendors v where v.area_id = a.id and v.status <> 'encerrado') || ' fornecedor(es)',
           exists (select 1 from public.processing_activities pa
                    where pa.area_id = a.id and pa.status in ('ativa', 'em_revisao') and (pa.has_sensitive or pa.has_children))
           or exists (select 1 from public.ripd_screenings s where s.area_id = a.id and s.status = 'rascunho')
      from public.business_areas a
     where (a.manager_id is null
            or not exists (select 1 from public.profiles p where p.user_id = a.manager_id and p.is_active))
       and (exists (select 1 from public.processing_activities pa
                     where pa.area_id = a.id and pa.status in ('ativa', 'em_revisao'))
            or exists (select 1 from public.vendors v where v.area_id = a.id and v.status <> 'encerrado')
            or exists (select 1 from public.ripd_screenings s where s.area_id = a.id and s.status = 'rascunho'))
       and (not v_scoped or public.in_my_areas(a.id))
     order by a.name;

  else
    raise exception 'Indicadores: código % não existe em TPRM nem em Riscos', p_code;
  end if;
end;
$$;

revoke all on function public.tprm_risk_indicator_detail(text) from public, anon;
grant execute on function public.tprm_risk_indicator_detail(text) to authenticated;

commit;
