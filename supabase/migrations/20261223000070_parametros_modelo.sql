-- =====================================================================
-- TPRM Platform - Migração 070: parâmetros do modelo no fluxo de proposta
--
--   Etapa 2 (D1), fatia 2.6 do ROADMAP. Decisão de Tanilo em 21/12/2026:
--   abrir os três parâmetros, com limites.
--
--   Os parâmetros já existem (056), entram no hash (065) e estão travados
--   (068), mas nenhum fluxo os mudava. Agora a proposta do CISO aceita
--   "params" e a aprovação do comitê aplica:
--     - sim_sem_evidencia_score (valor do "Sim" com parecer só declara ou
--       insuficiente): 0 a 75, para o desconto nunca sumir;
--     - evidence_min_pct (mínimo de evidência para confiança alta): 50 a 100;
--     - coverage_min_pct (cobertura pontuável mínima): 50 a 100.
--   Valores de hoje (50, 60, 70) ficam dentro.
--
--   Recria private.scorecard_model_overlay (067), private.scorecard_model_check
--   (069) e public.decide_scorecard_model (068) com os acréscimos marcados "070".
--   Teste: supabase/tests/regressao/r47_d1_26_parametros_modelo.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 069.
-- =====================================================================

begin;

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
    if v_sec not in ('domains', 'grades', 'verdicts', 'params') then
      raise exception 'Modelo do scorecard: a proposta só muda pesos dos domínios, faixas de conceito e de veredito e os parâmetros (recebido: %)', v_sec;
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
      elsif v_sec = 'params' then
        -- 070 (2.6): limites dos parâmetros, decididos por Tanilo em 21/12/2026.
        if v_key = 'sim_sem_evidencia_score' and v_num not between 0 and 75 then
          raise exception 'Modelo do scorecard: "Sim" sem evidência vale de 0 a 75, para o desconto nunca sumir (proposto: %)', v_num;
        elsif v_key in ('evidence_min_pct', 'coverage_min_pct') and v_num not between 50 and 100 then
          raise exception 'Modelo do scorecard: % vai de 50 a 100 (proposto: %)',
            case v_key when 'evidence_min_pct' then 'mínimo de evidência' else 'cobertura mínima' end, v_num;
        end if;
        v_cfg := jsonb_set(v_cfg, array['params', v_key], to_jsonb(v_num::int));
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
  -- 070 (2.6): parâmetros dentro dos limites, também na versão inteira.
  if (p_cfg -> 'params' ->> 'sim_sem_evidencia_score')::int not between 0 and 75
     or (p_cfg -> 'params' ->> 'evidence_min_pct')::int not between 50 and 100
     or (p_cfg -> 'params' ->> 'coverage_min_pct')::int not between 50 and 100 then
    raise exception 'Modelo do scorecard: parâmetros fora dos limites ("Sim" sem evidência 0 a 75; mínimo de evidência e cobertura 50 a 100)';
  end if;
  -- 069 (2.4b): régua única. A letra acompanha o veredito pela nota: A = aprovado, B = condicional B,
  -- C = condicional A. D e E ficam dentro de vetado (só a letra muda).
  if (p_cfg -> 'grades' ->> 'A')::int is distinct from (p_cfg -> 'verdicts' -> 'aprovado' ->> 'min_score')::int
     or (p_cfg -> 'grades' ->> 'B')::int is distinct from (p_cfg -> 'verdicts' -> 'condicional_b' ->> 'min_score')::int
     or (p_cfg -> 'grades' ->> 'C')::int is distinct from (p_cfg -> 'verdicts' -> 'condicional_a' ->> 'min_score')::int then
    raise exception 'Modelo do scorecard: régua única, a nota mínima do conceito A precisa ser a do aprovado, a do B a do condicional B e a do C a do condicional A (hoje A %, B %, C % x aprovado %, condicional B %, condicional A %)',
      p_cfg -> 'grades' ->> 'A', p_cfg -> 'grades' ->> 'B', p_cfg -> 'grades' ->> 'C',
      p_cfg -> 'verdicts' -> 'aprovado' ->> 'min_score', p_cfg -> 'verdicts' -> 'condicional_b' ->> 'min_score',
      p_cfg -> 'verdicts' -> 'condicional_a' ->> 'min_score';
  end if;
end;
$$;
revoke all on function private.scorecard_model_check(jsonb) from public, anon, authenticated;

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
  -- 068 (2.5): só esta marca, ligada nesta transação, abre a trava das tabelas do modelo.
  perform private.op_set('app.model_change', 'proposta ' || p_id::text, true);
  update public.score_domains d set weight = (v_p.config -> 'domains' -> d.id ->> 'weight')::smallint
   where d.weight is distinct from (v_p.config -> 'domains' -> d.id ->> 'weight')::smallint;
  update public.score_grades g set min_score = (v_p.config -> 'grades' ->> g.id)::smallint
   where g.min_score is distinct from (v_p.config -> 'grades' ->> g.id)::smallint;
  update public.score_verdicts v set min_score = (v_p.config -> 'verdicts' -> v.id ->> 'min_score')::smallint
   where v.min_score is distinct from (v_p.config -> 'verdicts' -> v.id ->> 'min_score')::smallint;
  -- 070 (2.6): parâmetros do modelo em org_settings (a trava da 068 cobre estas colunas).
  update public.org_settings o
     set evidence_min_pct        = (v_p.config -> 'params' ->> 'evidence_min_pct')::smallint,
         sim_sem_evidencia_score = (v_p.config -> 'params' ->> 'sim_sem_evidencia_score')::smallint,
         coverage_min_pct        = (v_p.config -> 'params' ->> 'coverage_min_pct')::smallint
   where o.id
     and (o.evidence_min_pct, o.sim_sem_evidencia_score, o.coverage_min_pct) is distinct from
         ((v_p.config -> 'params' ->> 'evidence_min_pct')::smallint,
          (v_p.config -> 'params' ->> 'sim_sem_evidencia_score')::smallint,
          (v_p.config -> 'params' ->> 'coverage_min_pct')::smallint);

  perform private.op_set('app.model_change', 'off', true);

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
comment on function public.decide_scorecard_model(uuid, boolean, text) is 'D1 2.4 e 2.6: o comitê (com MFA, nunca quem propôs) aprova ou recusa a proposta. Aprovada, vira a versão vigente M-AAAA-NN.';
revoke all on function public.decide_scorecard_model(uuid, boolean, text) from public, anon;
grant execute on function public.decide_scorecard_model(uuid, boolean, text) to authenticated;

commit;
