-- =====================================================================
-- TPRM Platform - Migração 067: versão nova do modelo do scorecard pelo fluxo
-- (o CISO propõe, o comitê aprova ou recusa)
--
--   Etapa 2 (D1, decisão explicável), fatia 2.4 do ROADMAP.
--
--   Problema: desde a 065 cada decisão grava a versão e o hash do modelo,
--   mas uma versão nova só nasce direto no banco (SQL Editor), sem motivo,
--   sem segunda pessoa e sem registro de quem pediu e quem aprovou.
--
--   Correção (mesmo padrão dos controles obrigatórios, 031):
--     1. public.scorecard_model_proposals: uma linha por proposta, com a
--        versão de partida (base_version + hash), as mudanças pedidas, o
--        modelo inteiro proposto com o hash dele, o motivo, quem propôs e
--        quem decidiu, com nome gravado na hora. Só uma proposta pendente
--        por vez. Proposta gravada não muda de conteúdo; só a situação
--        sai de "pendente". Nada se apaga.
--     2. public.propose_scorecard_model(mudanças, motivo): só o CISO, com
--        MFA. Muda pesos dos domínios, faixas de conceito e faixas de
--        veredito. O banco confere: pesos de 0 a 50 somando 100, domínio
--        crítico com peso maior que 0, faixas em ordem estrita, piso 0 em
--        E e em vetado, e que algo muda de fato. Bloqueios e parâmetros
--        ficam fora desta fatia (seguem iguais à versão de partida).
--     3. public.decide_scorecard_model(id, aprovar, nota): só o comitê,
--        com MFA, nunca quem propôs. Na aprovação o banco confere que o
--        modelo não mudou desde a proposta (versão e hash de partida),
--        aplica os valores nas tabelas score_*, confere que o hash do
--        modelo aplicado é o da proposta, passa a versão vigente para
--        "anterior" (com data de fim) e grava a nova (M-AAAA-NN, número
--        seguinte do ano) como vigente, com quem propôs e quem aprovou.
--        Tudo numa transação: se uma conferência falha, nada muda.
--     4. public.cancel_scorecard_model_proposal(id, nota): o próprio CISO
--        que propôs retira a proposta pendente.
--
--   Efeito nas avaliações: a versão nova vale para as decisões tomadas
--   depois da aprovação. Decisões já gravadas não mudam (foto imutável,
--   065), e a ficha da decisão (066) avisa que o modelo mudou depois.
--
--   Risco residual: o dono do projeto no Supabase ainda consegue mudar as
--   tabelas score_* direto. Nesse caso o hash deixa de bater, a tela mostra
--   e cada decisão nova sai marcada (065). A trava no banco é a fatia 2.5.
--
--   Teste: supabase/tests/regressao/r44_d1_24_proposta_modelo.sql.
--   Prova: supabase/tests/067_prova_staging.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 066.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. Mudanças sobre o modelo de partida ------------------------------------
-- Aplica as mudanças pedidas sobre o JSON canônico (065), sem tocar nas
-- tabelas. Aceita só chaves que existem e números inteiros.
create or replace function private.scorecard_model_overlay(p_base jsonb, p_changes jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_cfg  jsonb := p_base;
  v_sec  text;
  v_key  text;
  v_val  jsonb;
  v_num  numeric;
begin
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb then
    raise exception 'Modelo do scorecard: a proposta não traz mudanças';
  end if;
  for v_sec in select jsonb_object_keys(p_changes) loop
    if v_sec not in ('domains', 'grades', 'verdicts') then
      raise exception 'Modelo do scorecard: a proposta só muda pesos dos domínios, faixas de conceito e faixas de veredito (recebido: %)', v_sec;
    end if;
    if jsonb_typeof(p_changes -> v_sec) <> 'object' then
      raise exception 'Modelo do scorecard: formato inválido em %', v_sec;
    end if;
    for v_key, v_val in select key, value from jsonb_each(p_changes -> v_sec) loop
      if not (p_base -> v_sec ? v_key) then
        raise exception 'Modelo do scorecard: % não existe no modelo (%)', v_key, v_sec;
      end if;
      if jsonb_typeof(v_val) <> 'number' then
        raise exception 'Modelo do scorecard: valor de % precisa ser um número inteiro', v_key;
      end if;
      v_num := (v_val #>> '{}')::numeric;
      if v_num <> trunc(v_num) then
        raise exception 'Modelo do scorecard: valor de % precisa ser um número inteiro', v_key;
      end if;
      if v_sec = 'domains' then
        if v_num not between 0 and 50 then
          raise exception 'Modelo do scorecard: peso de domínio vai de 0 a 50 (%: %)', v_key, v_num;
        end if;
        v_cfg := jsonb_set(v_cfg, array['domains', v_key, 'weight'], to_jsonb(v_num::int));
      elsif v_sec = 'grades' then
        if v_num not between 0 and 100 then
          raise exception 'Modelo do scorecard: faixa vai de 0 a 100 (%: %)', v_key, v_num;
        end if;
        v_cfg := jsonb_set(v_cfg, array['grades', v_key], to_jsonb(v_num::int));
      else
        if v_num not between 0 and 100 then
          raise exception 'Modelo do scorecard: faixa vai de 0 a 100 (%: %)', v_key, v_num;
        end if;
        v_cfg := jsonb_set(v_cfg, array['verdicts', v_key, 'min_score'], to_jsonb(v_num::int));
      end if;
    end loop;
  end loop;
  return v_cfg;
end;
$$;
revoke all on function private.scorecard_model_overlay(jsonb, jsonb) from public, anon, authenticated;

-- As mesmas regras que as tabelas já impõem (018, 056), conferidas antes de
-- gravar a proposta, para o CISO saber na hora o que está errado.
create or replace function private.scorecard_model_check(p_cfg jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_sum  int;
  v_bad  text;
begin
  select sum((value ->> 'weight')::int) into v_sum from jsonb_each(p_cfg -> 'domains');
  if v_sum is distinct from 100 then
    raise exception 'Modelo do scorecard: os pesos dos domínios precisam somar 100 (soma proposta: %)', coalesce(v_sum, 0);
  end if;
  select string_agg(key, ', ' order by key) into v_bad
    from jsonb_each(p_cfg -> 'domains') where (value ->> 'critical')::boolean and (value ->> 'weight')::int = 0;
  if v_bad is not null then
    raise exception 'Modelo do scorecard: domínio crítico não pode ter peso 0 (%)', v_bad;
  end if;
  if (p_cfg -> 'grades' ->> 'E')::int <> 0 or exists (
       select 1 from (select (value #>> '{}')::int s, lead((value #>> '{}')::int) over (order by key) nxt
                        from jsonb_each(p_cfg -> 'grades')) g
        where g.nxt is not null and g.s <= g.nxt) then
    raise exception 'Modelo do scorecard: faixas de conceito fora de ordem (A > B > C > D > E, e E começa em 0)';
  end if;
  if (p_cfg -> 'verdicts' -> 'vetado' ->> 'min_score')::int <> 0 or exists (
       select 1 from (select (value ->> 'min_score')::int s, lead((value ->> 'min_score')::int) over (order by (value ->> 'rank')::int) nxt
                        from jsonb_each(p_cfg -> 'verdicts')) v
        where v.nxt is not null and v.s <= v.nxt) then
    raise exception 'Modelo do scorecard: faixas de veredito fora de ordem (aprovado > condicional B > condicional A > vetado, e vetado começa em 0)';
  end if;
end;
$$;
revoke all on function private.scorecard_model_check(jsonb) from public, anon, authenticated;

-- 2. Propostas ----------------------------------------------------------------
create table if not exists public.scorecard_model_proposals (
  id                uuid primary key default gen_random_uuid(),
  base_version      text not null references public.scorecard_models (version),
  base_sha256       text not null check (base_sha256 ~ '^[0-9a-f]{64}$'),
  changes           jsonb not null,
  config            jsonb not null,
  config_sha256     text not null check (config_sha256 ~ '^[0-9a-f]{64}$'),
  reason            text not null check (char_length(reason) between 20 and 1000),
  status            text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada', 'cancelada')),
  proposed_by       uuid not null references auth.users (id),
  proposed_by_name  text,
  proposed_at       timestamptz not null default now(),
  decided_by        uuid references auth.users (id),
  decided_by_name   text,
  decided_at        timestamptz,
  decision_note     text check (char_length(decision_note) <= 1000),
  approved_version  text references public.scorecard_models (version),
  constraint scorecard_model_proposals_hash check (config_sha256 = public.scorecard_model_sha256(config)),
  constraint scorecard_model_proposals_sod check (status = 'cancelada' or decided_by is null or decided_by <> proposed_by),
  constraint scorecard_model_proposals_decided check ((status = 'pendente') = (decided_at is null)),
  constraint scorecard_model_proposals_version check ((status = 'aprovada') = (approved_version is not null))
);
comment on table public.scorecard_model_proposals is 'D1 2.4: propostas de versão nova do modelo do scorecard. O CISO propõe, o comitê aprova ou recusa (nunca quem propôs). Só as funções gravam.';
create unique index if not exists scorecard_model_proposals_one_pending on public.scorecard_model_proposals ((true)) where status = 'pendente';

-- Proposta gravada não muda de conteúdo nem some; só sai de "pendente".
create or replace function public.scorecard_model_proposals_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Modelo do scorecard: proposta gravada não pode ser apagada';
  end if;
  if new.id is distinct from old.id or new.base_version is distinct from old.base_version
     or new.base_sha256 is distinct from old.base_sha256 or new.changes is distinct from old.changes
     or new.config is distinct from old.config or new.config_sha256 is distinct from old.config_sha256
     or new.reason is distinct from old.reason or new.proposed_by is distinct from old.proposed_by
     or new.proposed_by_name is distinct from old.proposed_by_name or new.proposed_at is distinct from old.proposed_at then
    raise exception 'Modelo do scorecard: proposta gravada não muda. Cancele e faça outra';
  end if;
  if old.status <> 'pendente' then
    raise exception 'Modelo do scorecard: esta proposta já foi decidida';
  end if;
  return new;
end;
$$;
revoke all on function public.scorecard_model_proposals_guard() from public, anon, authenticated;
drop trigger if exists scorecard_model_proposals_guard on public.scorecard_model_proposals;
create trigger scorecard_model_proposals_guard before update or delete on public.scorecard_model_proposals
  for each row execute function public.scorecard_model_proposals_guard();
drop trigger if exists scorecard_model_proposals_audit on public.scorecard_model_proposals;
create trigger scorecard_model_proposals_audit after insert or update or delete on public.scorecard_model_proposals
  for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.scorecard_model_proposals;
create trigger zz_block_visitor_writes before insert or update or delete on public.scorecard_model_proposals
  for each statement execute function public.block_visitor_writes();

alter table public.scorecard_model_proposals enable row level security;
alter table public.scorecard_model_proposals force row level security;
drop policy if exists scorecard_model_proposals_select_member on public.scorecard_model_proposals;
create policy scorecard_model_proposals_select_member on public.scorecard_model_proposals
  for select to authenticated using ((select public.is_member()));
-- Sem política de escrita: só as funções abaixo gravam.
revoke all on public.scorecard_model_proposals from anon, authenticated;
grant select on public.scorecard_model_proposals to authenticated;

-- 3. O CISO propõe ------------------------------------------------------------
create or replace function public.propose_scorecard_model(p_changes jsonb, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_m     public.scorecard_models%rowtype;
  v_base  jsonb;
  v_bsha  text;
  v_cfg   jsonb;
  v_id    uuid;
begin
  if not (public.has_mfa() and public.app_role() = 'ciso') then
    raise exception 'Modelo do scorecard: só o CISO, com MFA, propõe versão nova';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 20 then
    raise exception 'Modelo do scorecard: explique o motivo da mudança (mínimo 20 caracteres)';
  end if;
  if exists (select 1 from public.scorecard_model_proposals where status = 'pendente') then
    raise exception 'Modelo do scorecard: já existe uma proposta pendente. O comitê decide ou o CISO cancela antes de outra';
  end if;
  select * into v_m from public.scorecard_models where status = 'vigente';
  if v_m.version is null then
    raise exception 'Modelo do scorecard: não há versão vigente registrada (migração 065)';
  end if;
  v_base := private.scorecard_model_config();
  v_bsha := public.scorecard_model_sha256(v_base);
  if v_bsha <> v_m.config_sha256 then
    raise exception 'Modelo do scorecard: o modelo em uso não confere com a versão vigente % (mexido direto no banco). Acerte isso antes de propor', v_m.version;
  end if;
  v_cfg := private.scorecard_model_overlay(v_base, p_changes);
  perform private.scorecard_model_check(v_cfg);
  if v_cfg = v_base then
    raise exception 'Modelo do scorecard: a proposta é igual à versão vigente; nada muda';
  end if;
  insert into public.scorecard_model_proposals (base_version, base_sha256, changes, config, config_sha256, reason,
                                                proposed_by, proposed_by_name)
  values (v_m.version, v_bsha, p_changes, v_cfg, public.scorecard_model_sha256(v_cfg), btrim(p_reason),
          v_uid, (select p.display_name from public.profiles p where p.user_id = v_uid))
  returning id into v_id;
  return v_id;
end;
$$;
comment on function public.propose_scorecard_model(jsonb, text) is 'D1 2.4: o CISO (com MFA) propõe versão nova do modelo: pesos dos domínios, faixas de conceito e de veredito, com motivo.';
revoke all on function public.propose_scorecard_model(jsonb, text) from public, anon;
grant execute on function public.propose_scorecard_model(jsonb, text) to authenticated;

-- 4. O comitê aprova ou recusa ------------------------------------------------
create or replace function public.decide_scorecard_model(p_id uuid, p_approve boolean, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_p     public.scorecard_model_proposals%rowtype;
  v_m     public.scorecard_models%rowtype;
  v_year  text := to_char(now() at time zone 'America/Sao_Paulo', 'YYYY');
  v_n     int;
  v_ver   text;
  v_name  text := (select p.display_name from public.profiles p where p.user_id = auth.uid());
begin
  if not (public.has_mfa() and public.app_role() = 'committee') then
    raise exception 'Modelo do scorecard: só o comitê, com MFA, aprova ou recusa versão nova';
  end if;
  select * into v_p from public.scorecard_model_proposals where id = p_id for update;
  if v_p.id is null or v_p.status <> 'pendente' then
    raise exception 'Modelo do scorecard: esta proposta não está pendente';
  end if;
  if v_p.proposed_by = v_uid then
    raise exception 'Modelo do scorecard: segregação de funções, quem propôs não decide';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 10 then
    raise exception 'Modelo do scorecard: registre o parecer do comitê (mínimo 10 caracteres)';
  end if;

  if not coalesce(p_approve, false) then
    update public.scorecard_model_proposals
       set status = 'recusada', decided_by = v_uid, decided_by_name = v_name, decided_at = now(), decision_note = btrim(p_note)
     where id = p_id;
    return null;
  end if;

  -- O modelo não pode ter mudado entre a proposta e a aprovação.
  select * into v_m from public.scorecard_models where status = 'vigente' for update;
  if v_m.version is distinct from v_p.base_version
     or public.scorecard_model_sha256(private.scorecard_model_config()) <> v_p.base_sha256 then
    raise exception 'Modelo do scorecard: o modelo mudou desde a proposta (partiu de %). Recuse esta e peça uma proposta nova', v_p.base_version;
  end if;

  -- Aplica numa instrução por tabela: a conferência de ordem das faixas (018) roda no fim de cada uma.
  update public.score_domains d set weight = (v_p.config -> 'domains' -> d.id ->> 'weight')::smallint
   where d.weight is distinct from (v_p.config -> 'domains' -> d.id ->> 'weight')::smallint;
  update public.score_grades g set min_score = (v_p.config -> 'grades' ->> g.id)::smallint
   where g.min_score is distinct from (v_p.config -> 'grades' ->> g.id)::smallint;
  update public.score_verdicts v set min_score = (v_p.config -> 'verdicts' -> v.id ->> 'min_score')::smallint
   where v.min_score is distinct from (v_p.config -> 'verdicts' -> v.id ->> 'min_score')::smallint;

  if public.scorecard_model_sha256(private.scorecard_model_config()) <> v_p.config_sha256 then
    raise exception 'Modelo do scorecard: o modelo aplicado não confere com a proposta (hash). Nada foi gravado';
  end if;

  select coalesce(max(substr(version, 8)::int), 0) + 1 into v_n
    from public.scorecard_models where version like 'M-' || v_year || '-%';
  if v_n > 99 then
    raise exception 'Modelo do scorecard: limite de 99 versões no ano';
  end if;
  v_ver := 'M-' || v_year || '-' || lpad(v_n::text, 2, '0');

  update public.scorecard_models set status = 'anterior', valid_to = now() where version = v_m.version;
  insert into public.scorecard_models (version, config, config_sha256, status, note, created_by, approved_by, approved_at)
  values (v_ver, v_p.config, v_p.config_sha256, 'vigente', v_p.reason, v_p.proposed_by, v_uid, now());

  update public.scorecard_model_proposals
     set status = 'aprovada', decided_by = v_uid, decided_by_name = v_name, decided_at = now(),
         decision_note = btrim(p_note), approved_version = v_ver
   where id = p_id;
  return v_ver;
end;
$$;
comment on function public.decide_scorecard_model(uuid, boolean, text) is 'D1 2.4: o comitê (com MFA, nunca quem propôs) aprova ou recusa a proposta. Aprovada, vira a versão vigente M-AAAA-NN.';
revoke all on function public.decide_scorecard_model(uuid, boolean, text) from public, anon;
grant execute on function public.decide_scorecard_model(uuid, boolean, text) to authenticated;

-- 5. O CISO que propôs retira a proposta ---------------------------------------
create or replace function public.cancel_scorecard_model_proposal(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not (public.has_mfa() and public.app_role() = 'ciso') then
    raise exception 'Modelo do scorecard: só o CISO que propôs, com MFA, cancela a proposta';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 10 then
    raise exception 'Modelo do scorecard: diga por que cancela (mínimo 10 caracteres)';
  end if;
  update public.scorecard_model_proposals
     set status = 'cancelada', decided_by = v_uid,
         decided_by_name = (select p.display_name from public.profiles p where p.user_id = v_uid),
         decided_at = now(), decision_note = btrim(p_note)
   where id = p_id and status = 'pendente' and proposed_by = v_uid;
  if not found then
    raise exception 'Modelo do scorecard: proposta não encontrada, já decidida, ou não foi você quem propôs';
  end if;
end;
$$;
comment on function public.cancel_scorecard_model_proposal(uuid, text) is 'D1 2.4: o CISO que propôs retira a proposta pendente, com motivo.';
revoke all on function public.cancel_scorecard_model_proposal(uuid, text) from public, anon;
grant execute on function public.cancel_scorecard_model_proposal(uuid, text) to authenticated;

commit;
