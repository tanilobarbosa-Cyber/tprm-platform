-- 043: Indicadores do módulo de Privacidade (passo 7 do I2b, parte 1).
--
-- Proposta aprovada por Tanilo em 09/12/2026: docs/propostas/indicadores-privacidade.md.
-- Esta migração entrega os 10 indicadores de Privacidade (PRIV-01 a PRIV-10). TPRM e Riscos
-- (núcleo) reaproveitam as mesmas tabelas e entram em migrações seguintes.
--
--   * indicator_targets: ficha de cada indicador (nome, unidade, direção, meta, meta do recorte
--     crítico e versão da fórmula). Só o admin muda a meta, pela função set_indicator_target(),
--     com motivo; tudo vai para a trilha.
--   * indicator_snapshots: foto diária, append-only (nem o admin altera ou apaga). A foto do dia é
--     gravada na primeira leitura do painel por alguém da equipe (sem cron e sem chave nova).
--   * privacy_indicators(): valores agregados. Leem todos os membros com MFA; o dono de risco vê
--     só as próprias áreas e os fornecedores que já vê (can_see_vendor, can_see_risk).
--   * privacy_indicator_detail(code): lista de itens (códigos e nomes, nunca dado de titular).
--     CISO e comitê NÃO leem o detalhe (decisão de Tanilo em 09/12/2026: só números agregados).
--
-- Faixas (v1): verde = dentro da meta; amarelo = fora da meta só fora do recorte crítico;
-- vermelho = recorte crítico fora da meta; "acompanhar" = indicador informativo; "sem_dados" =
-- não há base para calcular (ex.: nenhuma triagem concluída em 90 dias, nenhum apetite vigente).
-- O amarelo/vermelho por idade (30 dias fora da meta) depende de série de fotos e vem depois.
--
-- Normas: ISO/IEC 27004:2016 e NIST SP 800-55 Vol. 1 (formato da medida); referências de cada
-- indicador na proposta. Só dados sintéticos. Idempotente.

begin;

-- 1. Ficha e meta de cada indicador -----------------------------------------------------------
create table if not exists public.indicator_targets (
  code            text primary key check (code ~ '^(PRIV|TPRM|RISK)-[0-9]{2}$'),
  grp             text not null check (grp in ('privacidade', 'tprm', 'riscos')),
  name            text not null check (char_length(name) between 5 and 120),
  unit            text not null check (unit in ('contagem', 'percentual', 'dias')),
  direction       text not null check (direction in ('max', 'min', 'info')),
  target          numeric,
  target_critical numeric,
  formula_version smallint not null default 1 check (formula_version >= 1),
  change_reason   text check (change_reason is null or char_length(change_reason) between 10 and 500),
  updated_by      uuid references auth.users (id) on delete set null,
  updated_at      timestamptz not null default now(),
  constraint indicator_targets_target_needed check (direction = 'info' or target is not null)
);

comment on table public.indicator_targets is
  'Ficha dos indicadores (ISO/IEC 27004, NIST SP 800-55). Meta muda só por set_indicator_target(), com motivo.';

insert into public.indicator_targets (code, grp, name, unit, direction, target, target_critical) values
  ('PRIV-01', 'privacidade', 'Base legal que exige registro complementar', 'contagem',   'info', null, null),
  ('PRIV-02', 'privacidade', 'Operação sem triagem de RIPD concluída',     'percentual', 'max',  10,   0),
  ('PRIV-03', 'privacidade', 'Alto risco sem RIPD há mais de 90 dias',     'contagem',   'max',  0,    null),
  ('PRIV-04', 'privacidade', 'Operador fora do ROPA',                      'contagem',   'max',  0,    null),
  ('PRIV-05', 'privacidade', 'Papel no tratamento não classificado',       'contagem',   'max',  0,    0),
  ('PRIV-06', 'privacidade', 'Sensibilidade divergente ROPA x tiering',    'contagem',   'max',  0,    0),
  ('PRIV-07', 'privacidade', 'ROPA sem revisão há 12 meses',               'percentual', 'max',  10,   0),
  ('PRIV-08', 'privacidade', 'Risco de privacidade acima do apetite',      'contagem',   'max',  0,    0),
  ('PRIV-09', 'privacidade', 'Operador sem decisão vigente',               'percentual', 'max',  5,    0),
  ('PRIV-10', 'privacidade', 'Tempo de triagem de RIPD (mediana)',         'dias',       'max',  15,   null)
on conflict (code) do nothing;

-- Meta só muda pela função (motivo obrigatório); insert e delete só pelo SQL Editor.
create or replace function public.indicator_targets_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return coalesce(new, old); -- SQL Editor: caminho confiável, ainda na trilha
  end if;
  if tg_op <> 'UPDATE' or coalesce(current_setting('app.indicator_target', true), 'off') <> 'on' then
    raise exception 'Indicadores: a meta só muda pela função set_indicator_target (admin, com motivo)';
  end if;
  if new.code <> old.code or new.grp <> old.grp or new.unit <> old.unit then
    raise exception 'Indicadores: código, grupo e unidade não mudam';
  end if;
  return new;
end;
$$;

drop trigger if exists indicator_targets_guard on public.indicator_targets;
create trigger indicator_targets_guard
  before insert or update or delete on public.indicator_targets
  for each row execute function public.indicator_targets_guard();

drop trigger if exists indicator_targets_audit on public.indicator_targets;
create trigger indicator_targets_audit
  after insert or update or delete on public.indicator_targets
  for each row execute function public.audit_row_change();

create or replace function public.set_indicator_target(
  p_code text, p_target numeric, p_target_critical numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dir text;
begin
  -- coalesce: sem perfil ativo, app_role() é nulo e "not (... and null)" não barraria.
  if not coalesce(public.has_mfa() and public.app_role() = 'admin', false) then
    raise exception 'Indicadores: só o admin (com MFA) muda a meta';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 10 then
    raise exception 'Indicadores: escreva o motivo da mudança (mínimo 10 caracteres)';
  end if;
  select direction into v_dir from public.indicator_targets where code = p_code;
  if v_dir is null then
    raise exception 'Indicadores: código % não existe', p_code;
  end if;
  if v_dir <> 'info' and p_target is null then
    raise exception 'Indicadores: informe a meta';
  end if;
  perform set_config('app.indicator_target', 'on', true);
  update public.indicator_targets
     set target = p_target, target_critical = p_target_critical, change_reason = btrim(p_reason),
         updated_by = auth.uid(), updated_at = now()
   where code = p_code;
  perform set_config('app.indicator_target', 'off', true);
end;
$$;

revoke all on function public.set_indicator_target(text, numeric, numeric, text) from public, anon;
grant execute on function public.set_indicator_target(text, numeric, numeric, text) to authenticated;

alter table public.indicator_targets enable row level security;
alter table public.indicator_targets force row level security;
drop policy if exists indicator_targets_select on public.indicator_targets;
create policy indicator_targets_select on public.indicator_targets
  for select to authenticated using ((select public.is_member()));
revoke all on public.indicator_targets from anon, authenticated;
grant select on public.indicator_targets to authenticated;

-- 2. Foto diária, append-only -------------------------------------------------------------------
create table if not exists public.indicator_snapshots (
  id              bigint generated always as identity primary key,
  code            text not null references public.indicator_targets (code) on delete restrict,
  ref_date        date not null,
  value           numeric,
  denominator     numeric,
  critical_value  numeric,
  status          text not null check (status in ('verde', 'amarelo', 'vermelho', 'acompanhar', 'sem_dados')),
  formula_version smallint not null,
  taken_at        timestamptz not null default now(),
  unique (code, ref_date)
);

comment on table public.indicator_snapshots is
  'Foto diária dos indicadores (visão da empresa inteira). Append-only: ninguém altera nem apaga.';

create or replace function public.indicator_snapshots_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Indicadores: a foto diária não muda nem é apagada (append-only)';
end;
$$;

drop trigger if exists indicator_snapshots_append_only on public.indicator_snapshots;
create trigger indicator_snapshots_append_only
  before update or delete on public.indicator_snapshots
  for each row execute function public.indicator_snapshots_append_only();
drop trigger if exists indicator_snapshots_no_truncate on public.indicator_snapshots;
create trigger indicator_snapshots_no_truncate
  before truncate on public.indicator_snapshots
  for each statement execute function public.indicator_snapshots_append_only();

alter table public.indicator_snapshots enable row level security;
alter table public.indicator_snapshots force row level security;
drop policy if exists indicator_snapshots_select on public.indicator_snapshots;
create policy indicator_snapshots_select on public.indicator_snapshots
  for select to authenticated using ((select public.is_member()));
revoke all on public.indicator_snapshots from anon, authenticated;
grant select on public.indicator_snapshots to authenticated;

-- 3. Cálculo (interno) --------------------------------------------------------------------------
-- p_scoped = true aplica o escopo do dono de risco (áreas que vê e fornecedores que vê).
-- Universo: operação viva = ativa ou em revisão; fornecedor vivo = não encerrado; vínculo ativo =
-- ended_at nulo; risco aberto = aberto ou em tratamento. Data de referência em America/Sao_Paulo.
create or replace function public._privacy_indicator_values(p_scoped boolean)
returns table (code text, value numeric, denominator numeric, critical_value numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with
  today as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  ops as (
    select pa.* from public.processing_activities pa
     where pa.status in ('ativa', 'em_revisao')
       and (not p_scoped or public.in_my_areas(pa.area_id))
  ),
  ven as (
    select v.* from public.vendors v
     where v.status <> 'encerrado'
       and (not p_scoped or public.can_see_vendor(v.id))
  ),
  links as (
    select l.activity_id, l.vendor_id, o.has_sensitive
      from public.processing_activity_vendors l
      join ops o on o.id = l.activity_id
     where l.ended_at is null
  ),
  appetite as (
    select a.max_residual from public.risk_appetite a
     where a.category = 'privacidade' and a.status = 'vigente'
     order by a.decided_at desc nulls last limit 1
  ),
  operators as (
    select v.id, bool_or(lk.has_sensitive) as sensitive,
           (not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
            or v.next_review_at < (select d from today)) as lacking
      from ven v join links lk on lk.vendor_id = v.id
     where v.privacy_role in ('operador', 'suboperador')
     group by v.id, v.next_review_at
  ),
  triage as (
    select extract(epoch from (s.concluded_at - s.created_at)) / 86400.0 as days
      from public.ripd_screenings s
     where s.status = 'concluida'
       and s.concluded_at >= now() - interval '90 days'
       and (not p_scoped or public.in_my_areas(s.area_id))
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
  union all
  -- PRIV-04: operador sem vínculo ativo em operação viva
  select 'PRIV-04', count(*)::numeric, null::numeric, null::numeric
    from ven v
   where v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
     and not exists (select 1 from links lk where lk.vendor_id = v.id)
  union all
  -- PRIV-05: dado pessoal sem papel; recorte crítico = Tier 1 ou crítico
  select 'PRIV-05', count(*)::numeric, null::numeric,
         count(*) filter (where v.tier = 1 or v.is_critical)::numeric
    from ven v
   where v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null
  union all
  -- PRIV-06: vínculo em operação sensível com fornecedor fora do tier de dado sensível
  select 'PRIV-06', count(*)::numeric, null::numeric, count(*)::numeric
    from links lk join ven v on v.id = lk.vendor_id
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
             and (not p_scoped or public.can_see_risk(r.id))) q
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

revoke all on function public._privacy_indicator_values(boolean) from public, anon, authenticated;

-- Faixa (v1). Percentual compara valor ÷ denominador; recorte crítico compara contagem.
create or replace function public._indicator_status(
  p_direction text, p_unit text, p_value numeric, p_denominator numeric, p_critical numeric,
  p_target numeric, p_target_critical numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_direction = 'info' then 'acompanhar'
    when p_value is null then 'sem_dados'
    when p_unit = 'percentual' and coalesce(p_denominator, 0) = 0 then 'sem_dados'
    when p_target_critical is not null and coalesce(p_critical, 0) > p_target_critical then 'vermelho'
    when (case when p_unit = 'percentual' then 100 * p_value / p_denominator else p_value end)
         > p_target and p_direction = 'max' then 'amarelo'
    when (case when p_unit = 'percentual' then 100 * p_value / p_denominator else p_value end)
         < p_target and p_direction = 'min' then 'amarelo'
    else 'verde'
  end;
$$;

revoke all on function public._indicator_status(text, text, numeric, numeric, numeric, numeric, numeric)
  from public, anon, authenticated;

-- 4. Leitura dos valores (agregados) ------------------------------------------------------------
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

revoke all on function public.privacy_indicators() from public, anon;
grant execute on function public.privacy_indicators() to authenticated;

-- 5. Detalhe (lista de itens) -------------------------------------------------------------------
-- Só códigos, nomes de operação e de fornecedor (sintéticos) e a área. Nunca dado de titular.
-- CISO e comitê não leem: veem só os números (decisão de 09/12/2026).
create or replace function public.privacy_indicator_detail(p_code text)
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
  if not coalesce(public.is_member() and v_role in ('admin', 'analyst', 'dpo', 'risk_owner', 'visitante'), false) then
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
$$;

revoke all on function public.privacy_indicator_detail(text) from public, anon;
grant execute on function public.privacy_indicator_detail(text) to authenticated;

commit;
