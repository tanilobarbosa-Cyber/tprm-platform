-- =====================================================================
-- TPRM Platform - Migração 068: trava no banco contra mudança direta do modelo do scorecard
--
--   Etapa 2 (D1, decisão explicável), fatia 2.5 do ROADMAP.
--
--   Problema: desde a 067 o caminho normal é o CISO propor e o comitê
--   aprovar, mas as tabelas do modelo ainda aceitam UPDATE direto de quem
--   é dono do banco (SQL Editor, migração, chave de serviço). A mudança só
--   aparecia depois, como hash que não confere (065).
--
--   Correção:
--     1. Gatilho BEFORE INSERT/UPDATE/DELETE (por linha) em score_domains,
--        score_grades, score_verdicts e score_blockers, e em org_settings
--        quando mudam os parâmetros do modelo (evidence_min_pct,
--        sim_sem_evidencia_score, coverage_min_pct). Recusa qualquer
--        mudança fora da marca de operação "app.model_change" desta
--        transação (private.op_flags, 063). Vale para todos os papéis,
--        inclusive o dono do banco e a chave de serviço.
--     2. decide_scorecard_model (067) liga a marca só enquanto aplica a
--        versão aprovada e desliga logo depois. Corpo igual ao da 067,
--        com as duas chamadas novas.
--     3. TRUNCATE nas tabelas do modelo também é recusado (gatilho por
--        instrução).
--
--   Risco residual (documentado): o dono do banco ainda consegue desligar
--   um gatilho ou ligar a marca à mão. A trava tira o caminho acidental e
--   obriga um ato deliberado, que fica visível de três jeitos: o hash do
--   modelo deixa de conferir com a versão vigente (tela e prova), cada
--   decisão nova sai marcada (065) e a mudança das linhas vai para a trilha
--   (audit_row_change), se o gatilho de trilha não for desligado também.
--   Fechar isso de vez pede tirar o acesso de dono do dia a dia (fora do
--   plano gratuito do Supabase) ou monitoração externa do banco.
--
--   Migração futura que precise mudar o modelo (por exemplo, a 2.4b) liga
--   a marca dentro da própria migração e registra a versão nova junto.
--
--   Teste: supabase/tests/regressao/r45_d1_25_trava_modelo.sql.
--   Prova: supabase/tests/068_prova_staging.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 067.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. A trava ---------------------------------------------------------------------
create or replace function public.scorecard_model_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- org_settings: só os parâmetros do modelo travam; setor e SLA seguem as regras próprias (051).
  -- (Condições aninhadas: o plpgsql não pode ler essas colunas nas outras tabelas.)
  if tg_table_name = 'org_settings' and tg_op = 'UPDATE' then
    if new.evidence_min_pct is not distinct from old.evidence_min_pct
       and new.sim_sem_evidencia_score is not distinct from old.sim_sem_evidencia_score
       and new.coverage_min_pct is not distinct from old.coverage_min_pct then
      return new;
    end if;
  end if;
  if private.op_get('app.model_change') is null then
    raise exception 'Modelo do scorecard: mudança direta bloqueada (%). O modelo só muda pela versão nova: o CISO propõe e o comitê aprova na tela Modelo do scorecard', tg_table_name;
  end if;
  return coalesce(new, old);
end;
$$;
comment on function public.scorecard_model_lock() is 'D1 2.5: recusa mudança nas tabelas do modelo do scorecard fora da aprovação da versão nova (marca app.model_change).';
revoke all on function public.scorecard_model_lock() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['score_domains', 'score_grades', 'score_verdicts', 'score_blockers'] loop
    execute format('drop trigger if exists scorecard_model_lock on public.%I', t);
    execute format('create trigger scorecard_model_lock before insert or update or delete on public.%I for each row execute function public.scorecard_model_lock()', t);
    execute format('drop trigger if exists scorecard_model_lock_truncate on public.%I', t);
    execute format('create trigger scorecard_model_lock_truncate before truncate on public.%I for each statement execute function public.scorecard_model_lock()', t);
  end loop;
end;
$$;
drop trigger if exists scorecard_model_lock on public.org_settings;
create trigger scorecard_model_lock before update on public.org_settings
  for each row execute function public.scorecard_model_lock();

-- 2. A aprovação do comitê liga a marca só enquanto aplica -----------------------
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
comment on function public.decide_scorecard_model(uuid, boolean, text) is 'D1 2.4: o comitê (com MFA, nunca quem propôs) aprova ou recusa a proposta. Aprovada, vira a versão vigente M-AAAA-NN.';
revoke all on function public.decide_scorecard_model(uuid, boolean, text) from public, anon;
grant execute on function public.decide_scorecard_model(uuid, boolean, text) to authenticated;

commit;
