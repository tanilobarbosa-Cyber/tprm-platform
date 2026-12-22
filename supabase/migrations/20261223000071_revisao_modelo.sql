-- =====================================================================
-- TPRM Platform - Migração 071: revisão periódica do modelo e indicador TPRM-11
--
--   Etapa 2 (D1), fatia 2.7 do ROADMAP, última da D1. Indicador decidido
--   na DP-02 (16/12/2026): "Modelo do scorecard sem revisão há mais de 12
--   meses", meta 0. Decisão de Tanilo em 21/12/2026: a revisão conta quando
--   o comitê aprova uma versão nova OU registra "revisado, sem mudança".
--
--   1. public.scorecard_model_reviews: registro append-only da revisão sem
--      mudança (versão, hash conferido, quem, quando, parecer).
--   2. public.review_scorecard_model(p_note): comitê com MFA registra a
--      revisão da versão vigente; o modelo em uso precisa conferir com ela.
--   3. public.scorecard_model_last_review(): data da última revisão da
--      versão vigente (início da versão ou última revisão sem mudança).
--   4. TPRM-11 nos indicadores. As funções de cálculo (048) e de detalhe
--      (045) são renomeadas para *_base e embrulhadas: o embrulho devolve
--      tudo da base mais o TPRM-11, sem reescrever as 20 fórmulas.
--      Na foto por área o TPRM-11 fica sem valor: o modelo é da empresa.
--
--   Teste: supabase/tests/regressao/r48_d1_27_revisao_modelo.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 070.
-- =====================================================================

begin;

-- 1. Registro da revisão sem mudança --------------------------------------
create table if not exists public.scorecard_model_reviews (
  id               uuid primary key default gen_random_uuid(),
  version          text not null references public.scorecard_models (version),
  config_sha256    text not null check (config_sha256 ~ '^[0-9a-f]{64}$'),
  note             text not null check (char_length(note) between 10 and 1000),
  reviewed_by      uuid not null references auth.users (id),
  reviewed_by_name text,
  reviewed_at      timestamptz not null default now()
);
comment on table public.scorecard_model_reviews is 'D1 2.7: revisão periódica do modelo sem mudança, registrada pelo comitê. Append-only; só a função grava.';
create index if not exists scorecard_model_reviews_version on public.scorecard_model_reviews (version, reviewed_at desc);

create or replace function public.scorecard_model_reviews_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Modelo do scorecard: revisão registrada não muda nem é apagada';
end;
$$;
revoke all on function public.scorecard_model_reviews_guard() from public, anon, authenticated;
drop trigger if exists scorecard_model_reviews_guard on public.scorecard_model_reviews;
create trigger scorecard_model_reviews_guard before update or delete on public.scorecard_model_reviews
  for each row execute function public.scorecard_model_reviews_guard();
drop trigger if exists scorecard_model_reviews_guard_truncate on public.scorecard_model_reviews;
create trigger scorecard_model_reviews_guard_truncate before truncate on public.scorecard_model_reviews
  for each statement execute function public.scorecard_model_reviews_guard();
drop trigger if exists scorecard_model_reviews_audit on public.scorecard_model_reviews;
create trigger scorecard_model_reviews_audit after insert or update or delete on public.scorecard_model_reviews
  for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.scorecard_model_reviews;
create trigger zz_block_visitor_writes before insert or update or delete on public.scorecard_model_reviews
  for each statement execute function public.block_visitor_writes();

alter table public.scorecard_model_reviews enable row level security;
alter table public.scorecard_model_reviews force row level security;
drop policy if exists scorecard_model_reviews_select_member on public.scorecard_model_reviews;
create policy scorecard_model_reviews_select_member on public.scorecard_model_reviews
  for select to authenticated using ((select public.is_member()));
-- Sem política de escrita: só review_scorecard_model grava.
revoke all on public.scorecard_model_reviews from anon, authenticated;
grant select on public.scorecard_model_reviews to authenticated;

-- 2. O comitê registra a revisão -------------------------------------------
create or replace function public.review_scorecard_model(p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_m    public.scorecard_models;
  v_id   uuid;
begin
  if not (public.has_mfa() and public.app_role() = 'committee') then
    raise exception 'Modelo do scorecard: só o comitê, com MFA, registra a revisão do modelo';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 10 then
    raise exception 'Modelo do scorecard: registre o parecer da revisão (mínimo 10 caracteres)';
  end if;
  select * into v_m from public.scorecard_models where status = 'vigente';
  if v_m.version is null then
    raise exception 'Modelo do scorecard: não há versão vigente para revisar';
  end if;
  -- Revisar o que está em uso: se o modelo não confere com a versão, a revisão não vale.
  if public.scorecard_model_sha256(private.scorecard_model_config()) <> v_m.config_sha256 then
    raise exception 'Modelo do scorecard: o modelo em uso não confere com a versão % (hash). Investigue antes de revisar', v_m.version;
  end if;
  if exists (select 1 from public.scorecard_model_proposals where status = 'pendente') then
    raise exception 'Modelo do scorecard: há proposta pendente. Decida a proposta, que já conta como revisão se aprovada';
  end if;
  insert into public.scorecard_model_reviews (version, config_sha256, note, reviewed_by, reviewed_by_name)
  values (v_m.version, v_m.config_sha256, btrim(p_note), v_uid,
          (select p.display_name from public.profiles p where p.user_id = v_uid))
  returning id into v_id;
  return v_id;
end;
$$;
comment on function public.review_scorecard_model(text) is 'D1 2.7: o comitê (com MFA) registra que revisou a versão vigente sem mudança. Zera o prazo do TPRM-11.';
revoke all on function public.review_scorecard_model(text) from public, anon;
grant execute on function public.review_scorecard_model(text) to authenticated;

-- 3. Última revisão da versão vigente --------------------------------------
create or replace function public.scorecard_model_last_review()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(m.valid_from,
                  (select max(r.reviewed_at) from public.scorecard_model_reviews r where r.version = m.version))
    from public.scorecard_models m
   where m.status = 'vigente';
$$;
comment on function public.scorecard_model_last_review() is 'D1 2.7: início da versão vigente ou a última revisão sem mudança dela, o que for mais recente.';
revoke all on function public.scorecard_model_last_review() from public, anon;
grant execute on function public.scorecard_model_last_review() to authenticated;

-- 4. TPRM-11 nos indicadores -----------------------------------------------
insert into public.indicator_targets (code, grp, name, unit, direction, target, target_critical)
values ('TPRM-11', 'tprm', 'Modelo do scorecard sem revisão há mais de 12 meses', 'contagem', 'max', 0, 0)
on conflict (code) do nothing;

do $$
begin
  if to_regprocedure('public._tprm_risk_indicator_values_base(boolean,uuid)') is null then
    alter function public._tprm_risk_indicator_values(boolean, uuid) rename to _tprm_risk_indicator_values_base;
  end if;
  if to_regprocedure('public.tprm_risk_indicator_detail_base(text)') is null then
    alter function public.tprm_risk_indicator_detail(text) rename to tprm_risk_indicator_detail_base;
  end if;
end $$;
revoke all on function public._tprm_risk_indicator_values_base(boolean, uuid) from public, anon, authenticated;
revoke all on function public.tprm_risk_indicator_detail_base(text) from public, anon, authenticated;

create or replace function public._tprm_risk_indicator_values(p_scoped boolean, p_area uuid default null)
returns table (code text, value numeric, denominator numeric, critical_value numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select b.code, b.value, b.denominator, b.critical_value
    from public._tprm_risk_indicator_values_base(p_scoped, p_area) b
  union all
  -- TPRM-11: versão vigente sem revisão (versão nova ou revisão sem mudança) há mais de 12 meses.
  -- Sem versão vigente também conta. Foto por área: sem valor (o modelo é da empresa).
  select 'TPRM-11',
         case when p_area is not null then null
              else (coalesce(public.scorecard_model_last_review(), '-infinity'::timestamptz) < now() - interval '12 months')::int::numeric end,
         null::numeric,
         case when p_area is not null then null
              else (coalesce(public.scorecard_model_last_review(), '-infinity'::timestamptz) < now() - interval '12 months')::int::numeric end;
$$;
revoke all on function public._tprm_risk_indicator_values(boolean, uuid) from public, anon, authenticated;

create or replace function public.tprm_risk_indicator_detail(p_code text)
returns table (item_ref text, item_name text, area_name text, note text, critical boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_last timestamptz;
begin
  if p_code is distinct from 'TPRM-11' then
    return query select * from public.tprm_risk_indicator_detail_base(p_code);
    return;
  end if;
  if public.app_role() is null or not coalesce(public.is_member(), false) then
    raise exception 'Indicadores: acesso restrito à equipe do programa (com MFA)';
  end if;
  v_last := public.scorecard_model_last_review();
  return query
  select m.version, 'Modelo do scorecard ' || m.version, null::text,
         'Última revisão em ' || to_char(v_last at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
           || '; vencida em ' || to_char((v_last + interval '12 months') at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'),
         true
    from public.scorecard_models m
   where m.status = 'vigente' and v_last < now() - interval '12 months';
end;
$$;
revoke all on function public.tprm_risk_indicator_detail(text) from public, anon;
grant execute on function public.tprm_risk_indicator_detail(text) to authenticated;

commit;
