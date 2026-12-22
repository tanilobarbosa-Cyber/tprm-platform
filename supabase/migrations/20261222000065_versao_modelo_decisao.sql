-- =====================================================================
-- TPRM Platform - Migração 065: versão e hash do modelo do scorecard em cada decisão
--
--   Etapa 2 (D1, decisão explicável), fatia 2.2 do ROADMAP.
--
--   Problema: a decisão guarda a foto da nota (snapshot) e a versão da
--   regra de cálculo (rule_version, 057), mas não diz com qual MODELO
--   (pesos dos domínios, faixas, vereditos, bloqueios e parâmetros) ela
--   foi tomada.
--   Um auditor que pergunte "esta decisão usou os pesos aprovados?" não
--   tem como conferir. O mercado de TPRM pede o mesmo: cada caso mostra a
--   versão da configuração que valia na hora da decisão, e a configuração
--   anterior nunca é sobrescrita.
--
--   Correção:
--     1. private.scorecard_model_config(): o modelo de hoje em JSON
--        canônico (sem textos de tela nem datas), lido das tabelas score_*
--        e org_settings: versão da regra, parâmetros, pesos dos domínios,
--        faixas de conceito, vereditos e bloqueios. O hash é SHA-256 desse
--        JSON (public.scorecard_model_sha256). Ficam fora do hash, de
--        propósito: o peso de cada controle da biblioteca (ele é copiado
--        para o questionário no envio, e o peso usado vai na foto, em
--        "answers") e os controles obrigatórios (têm fluxo próprio de
--        proposta e aprovação desde a 031 e já vão na foto).
--     2. public.scorecard_models: uma linha por versão (M-AAAA-NN), com o
--        JSON e o hash congelados. Nasce com M-2026-01 = modelo em vigor
--        quando esta migração roda. Só leitura para os membros; ninguém
--        grava pela API; versão gravada não muda nem some (gatilho).
--        Proposta e aprovação de versão nova vêm na fatia 2.4.
--     3. vendor_decisions ganha model_version, config_sha256 e
--        model_hash_ok, gravados pelo banco em toda decisão nova (gatilho
--        BEFORE INSERT, vale para qualquer caminho de gravação). A foto da
--        decisão ganha "model" (versão, hash, conferência e o modelo
--        inteiro) e "answers" (todas as respostas, não só as lacunas).
--        model_hash_ok = false quando o modelo foi mexido direto no banco
--        depois da versão vigente: a decisão sai, mas com a marca (a trava
--        que impede essa mudança é a fatia 2.5).
--     4. Decisões antigas ficam com model_version nulo = "anterior ao
--        versionamento do modelo". Nada é recalculado.
--     5. A foto e os campos da decisão ficam imutáveis (gatilho BEFORE
--        UPDATE): só mudam situação, aprovação e validade. Até aqui a
--        imutabilidade dependia só de não haver permissão de escrita.
--     6. public.scorecard_model_status(): versão vigente, hash registrado,
--        hash de hoje e se batem, para a tela Modelo do scorecard.
--
--   Teste: supabase/tests/regressao/r42_d1_22_versao_modelo.sql.
--   Prova: supabase/tests/065_prova_staging.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 064.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. Modelo de hoje em JSON canônico --------------------------------------
-- jsonb ordena as chaves sozinho; listas vão em ordem explícita. Ficam de
-- fora rótulos, motivos e datas: mudar um texto de tela não é mudar o modelo.
create or replace function private.scorecard_model_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'rule_version', public.scorecard_rule_version(),
    'params', (select jsonb_build_object(
                 'evidence_min_pct', coalesce(o.evidence_min_pct, 60),
                 'sim_sem_evidencia_score', coalesce(o.sim_sem_evidencia_score, 50),
                 'coverage_min_pct', coalesce(o.coverage_min_pct, 70))
                 from (select 1) one left join public.org_settings o on o.id),
    'domains', coalesce((select jsonb_object_agg(d.id, jsonb_build_object(
                 'weight', d.weight, 'dimension', d.dimension, 'critical', d.critical))
                 from public.score_domains d), '{}'),
    'grades', coalesce((select jsonb_object_agg(g.id, g.min_score) from public.score_grades g), '{}'),
    'verdicts', coalesce((select jsonb_object_agg(v.id, jsonb_build_object(
                 'rank', v.rank, 'min_score', v.min_score, 'requires_plan', v.requires_plan))
                 from public.score_verdicts v), '{}'),
    'blockers', coalesce((select jsonb_object_agg(b.id, jsonb_build_object(
                 'tier_max', b.tier_max, 'only_sensitive', b.only_sensitive, 'active', b.active))
                 from public.score_blockers b), '{}'))
$$;
revoke all on function private.scorecard_model_config() from public, anon, authenticated;

create or replace function public.scorecard_model_sha256(p_config jsonb)
returns text
language sql
immutable
set search_path = ''
as $$ select encode(sha256(convert_to(p_config::text, 'UTF8')), 'hex') $$;
comment on function public.scorecard_model_sha256(jsonb) is 'D1 2.2: SHA-256 (hex) do JSON canônico do modelo do scorecard.';
grant execute on function public.scorecard_model_sha256(jsonb) to authenticated;

-- 2. Versões do modelo ----------------------------------------------------
create table if not exists public.scorecard_models (
  version        text primary key check (version ~ '^M-[0-9]{4}-[0-9]{2}$'),
  config         jsonb not null,
  config_sha256  text not null check (config_sha256 ~ '^[0-9a-f]{64}$'),
  status         text not null check (status in ('vigente', 'anterior')),
  note           text not null check (char_length(note) between 10 and 1000),
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  approved_by    uuid references auth.users (id),
  approved_at    timestamptz,
  valid_from     timestamptz not null default now(),
  valid_to       timestamptz,
  constraint scorecard_models_hash_matches check (config_sha256 = public.scorecard_model_sha256(config))
);
comment on table public.scorecard_models is 'D1 2.2: versões do modelo do scorecard, congeladas (JSON + SHA-256). Nova versão só pela fatia 2.4 (CISO propõe, comitê aprova).';
create unique index if not exists scorecard_models_one_vigente on public.scorecard_models ((true)) where status = 'vigente';

-- Versão gravada não muda (JSON, hash, autoria) nem some; só a situação
-- passa de vigente para anterior, com a data de fim.
create or replace function public.scorecard_models_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Modelo do scorecard: versão gravada não pode ser apagada (%)', old.version;
  end if;
  if new.version is distinct from old.version or new.config is distinct from old.config
     or new.config_sha256 is distinct from old.config_sha256 or new.note is distinct from old.note
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at
     or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at
     or new.valid_from is distinct from old.valid_from then
    raise exception 'Modelo do scorecard: versão gravada não muda (%). Crie uma versão nova', old.version;
  end if;
  if not (old.status = 'vigente' and new.status = 'anterior') and new.status is distinct from old.status then
    raise exception 'Modelo do scorecard: só a versão vigente passa a anterior (%)', old.version;
  end if;
  return new;
end;
$$;
revoke all on function public.scorecard_models_guard() from public, anon, authenticated;
drop trigger if exists scorecard_models_guard on public.scorecard_models;
create trigger scorecard_models_guard before update or delete on public.scorecard_models
  for each row execute function public.scorecard_models_guard();
drop trigger if exists scorecard_models_audit on public.scorecard_models;
create trigger scorecard_models_audit after insert or update or delete on public.scorecard_models
  for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.scorecard_models;
create trigger zz_block_visitor_writes before insert or update or delete on public.scorecard_models
  for each statement execute function public.block_visitor_writes();

alter table public.scorecard_models enable row level security;
alter table public.scorecard_models force row level security;
drop policy if exists scorecard_models_select_member on public.scorecard_models;
create policy scorecard_models_select_member on public.scorecard_models
  for select to authenticated using ((select public.is_member()));
revoke all on public.scorecard_models from anon, authenticated;
grant select on public.scorecard_models to authenticated;

-- Versão inicial: o modelo em vigor agora, sem aprovação formal (anterior ao fluxo da 2.4).
insert into public.scorecard_models (version, config, config_sha256, status, note)
select 'M-2026-01', c, public.scorecard_model_sha256(c), 'vigente',
       'Versão inicial: pesos, faixas, vereditos, bloqueios e parâmetros em vigor quando o versionamento começou (migração 065). Sem aprovação formal; o fluxo de proposta e aprovação vem na fatia 2.4.'
  from (select private.scorecard_model_config() c) x
 where not exists (select 1 from public.scorecard_models);

-- 3. Versão e hash em cada decisão ----------------------------------------
alter table public.vendor_decisions
  add column if not exists model_version  text references public.scorecard_models (version),
  add column if not exists config_sha256  text check (config_sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists model_hash_ok  boolean;
comment on column public.vendor_decisions.model_version is 'D1 2.2: versão do modelo do scorecard vigente na decisão. Nulo = anterior ao versionamento do modelo.';
comment on column public.vendor_decisions.config_sha256 is 'D1 2.2: SHA-256 do modelo realmente usado no cálculo (o de hoje, na hora da decisão).';
comment on column public.vendor_decisions.model_hash_ok is 'D1 2.2: o modelo usado bate com a versão vigente registrada? false = modelo mexido fora do fluxo de versão.';

create or replace function public.vendor_decisions_stamp_model()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg  jsonb := private.scorecard_model_config();
  v_sha  text  := public.scorecard_model_sha256(v_cfg);
  v_m    public.scorecard_models%rowtype;
  v_ans  jsonb;
begin
  select * into v_m from public.scorecard_models where status = 'vigente';
  -- Todas as respostas, não só as lacunas: a foto basta sozinha para refazer a conta.
  select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'code', i.code, 'domain', i.domain,
           'weight', i.weight, 'answer', a.answer, 'review', r.verdict) order by i.position), '[]')
    into v_ans
    from public.assessments s
    join public.questionnaire_items i on i.questionnaire_id = s.questionnaire_id
    left join public.assessment_answers a on a.assessment_id = s.id and a.position = i.position
    left join public.answer_reviews r on r.assessment_id = s.id and r.position = i.position
   where s.id = new.assessment_id;
  -- Ninguém escolhe a versão ou o hash: o banco grava o que valia agora.
  new.model_version := v_m.version;
  new.config_sha256 := v_sha;
  new.model_hash_ok := (v_m.version is not null and v_m.config_sha256 = v_sha);
  new.snapshot := coalesce(new.snapshot, '{}'::jsonb) || jsonb_build_object(
    'model', jsonb_build_object('version', v_m.version, 'sha256', v_sha,
                                'registered_sha256', v_m.config_sha256,
                                'hash_ok', new.model_hash_ok, 'config', v_cfg),
    'answers', v_ans);
  return new;
end;
$$;
revoke all on function public.vendor_decisions_stamp_model() from public, anon, authenticated;
drop trigger if exists vendor_decisions_stamp_model on public.vendor_decisions;
create trigger vendor_decisions_stamp_model before insert on public.vendor_decisions
  for each row execute function public.vendor_decisions_stamp_model();

-- 5. Foto e campos da decisão imutáveis -----------------------------------
create or replace function public.vendor_decisions_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.vendor_id is distinct from old.vendor_id
     or new.assessment_id is distinct from old.assessment_id or new.snapshot is distinct from old.snapshot
     or new.final_score is distinct from old.final_score or new.grade is distinct from old.grade
     or new.computed_verdict is distinct from old.computed_verdict or new.verdict is distinct from old.verdict
     or new.is_exception is distinct from old.is_exception or new.justification is distinct from old.justification
     or new.decided_by is distinct from old.decided_by or new.decided_at is distinct from old.decided_at
     or new.rule_version is distinct from old.rule_version or new.model_version is distinct from old.model_version
     or new.config_sha256 is distinct from old.config_sha256 or new.model_hash_ok is distinct from old.model_hash_ok then
    raise exception 'Decisão registrada não muda: a foto, o veredito, a justificativa, o autor e a versão do modelo ficam como foram gravados. Registre uma decisão nova';
  end if;
  return new;
end;
$$;
revoke all on function public.vendor_decisions_immutable() from public, anon, authenticated;
drop trigger if exists vendor_decisions_immutable on public.vendor_decisions;
create trigger vendor_decisions_immutable before update on public.vendor_decisions
  for each row execute function public.vendor_decisions_immutable();

-- 6. Situação do modelo para a tela ---------------------------------------
create or replace function public.scorecard_model_status()
returns table (version text, registered_sha256 text, current_sha256 text, matches boolean,
               valid_from timestamptz, note text, decisions_total bigint, decisions_unversioned bigint,
               decisions_hash_mismatch bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sha text;
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver o modelo do scorecard';
  end if;
  v_sha := public.scorecard_model_sha256(private.scorecard_model_config());
  return query
    select m.version, m.config_sha256, v_sha, m.config_sha256 = v_sha, m.valid_from, m.note,
           (select count(*) from public.vendor_decisions d where public.can_see_vendor(d.vendor_id)),
           (select count(*) from public.vendor_decisions d where public.can_see_vendor(d.vendor_id) and d.model_version is null),
           (select count(*) from public.vendor_decisions d where public.can_see_vendor(d.vendor_id) and d.model_hash_ok is false)
      from public.scorecard_models m
     where m.status = 'vigente';
end;
$$;
comment on function public.scorecard_model_status() is 'D1 2.2: versão vigente do modelo, hash registrado x hash de hoje e contagem de decisões por situação (no escopo de quem pergunta).';
revoke all on function public.scorecard_model_status() from public, anon;
grant execute on function public.scorecard_model_status() to authenticated;

commit;
