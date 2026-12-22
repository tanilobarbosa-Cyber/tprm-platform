-- Fatia U2 da etapa 1b (análise de UX de 20/12/2026, mockups aprovados): tipos de pergunta.
-- 1. Pergunta de entrada (condicional): o controle pode ter uma pergunta Sim/Não antes da principal.
--    "Não" encerra a pergunta: a resposta vira N/A com justificativa automática. Decisão do Tanilo
--    em 21/12/2026: vale também em controle de bloqueio, e o N/A continua pedindo parecer do analista
--    (N/A aceito ou recusado; recusado é falha, gera achado crítico pela 060). Só item com pergunta de
--    entrada tem essa saída; o resto segue a trava da 053 (bloqueio e obrigatório sem N/A).
-- 2. Detalhe em texto: o controle pode pedir um texto livre junto do Sim/Parcial (ex.: países).
-- 3. Biblioteca: TP-PRI-03 (transferência internacional) ganha pergunta de entrada; TP-DAD-02 (localização
--    dos dados) vira pergunta Sim/Parcial/Não com o detalhe "países e regiões". Questionários já montados
--    guardam o texto da época (foto em questionnaire_items) e não mudam.
begin;

-- 1. Colunas --------------------------------------------------------------------------------------
alter table public.controls
  add column if not exists gate_question text check (char_length(gate_question) between 10 and 300),
  add column if not exists detail_label  text check (char_length(detail_label) between 3 and 120);
alter table public.questionnaire_items
  add column if not exists gate_question text,
  add column if not exists detail_label  text;
alter table public.assessment_answers
  add column if not exists gate_answer text check (gate_answer in ('sim', 'nao')),
  add column if not exists detail      text check (char_length(detail) <= 2000);

comment on column public.controls.gate_question is 'U2 (061): pergunta de entrada Sim/Não; "Não" grava N/A com parecer obrigatório';
comment on column public.controls.detail_label is 'U2 (061): rótulo do texto livre pedido junto do Sim/Parcial';
comment on column public.assessment_answers.gate_answer is 'U2 (061): resposta do fornecedor à pergunta de entrada';
comment on column public.assessment_answers.detail is 'U2 (061): texto livre pedido pelo controle (ex.: países)';

-- O item do questionário copia do controle ao ser montado (a foto da época, como o resto do item).
create or replace function public.questionnaire_items_copy_types()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.control_id is not null and new.gate_question is null and new.detail_label is null then
    select c.gate_question, c.detail_label into new.gate_question, new.detail_label
      from public.controls c where c.id = new.control_id;
  end if;
  return new;
end;
$$;
revoke all on function public.questionnaire_items_copy_types() from public, anon, authenticated;
drop trigger if exists questionnaire_items_copy_types on public.questionnaire_items;
create trigger questionnaire_items_copy_types
  before insert on public.questionnaire_items
  for each row execute function public.questionnaire_items_copy_types();

-- 2. N/A: a saída pela pergunta de entrada ---------------------------------------------------------
create or replace function public.assessment_answers_na_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.answer = 'na' and (tg_op = 'INSERT' or old.answer is distinct from 'na' or old.gate_answer is distinct from new.gate_answer)
     and not public.item_accepts_na(new.assessment_id, new.position) then
    -- 061 (U2): "Não" na pergunta de entrada é a única saída para N/A em bloqueio ou obrigatório.
    if new.gate_answer = 'nao' and exists (
         select 1 from public.assessments a
           join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id and it.position = new.position
          where a.id = new.assessment_id and it.gate_question is not null) then
      return new;
    end if;
    raise exception 'Este controle é de bloqueio ou obrigatório da empresa e não aceita N/A. Responda Sim, Parcial ou Não; uma exceção passa pelo CISO ou pelo comitê';
  end if;
  return new;
end;
$$;
revoke all on function public.assessment_answers_na_guard() from public, anon, authenticated;
drop trigger if exists assessment_answers_na_guard on public.assessment_answers;
create trigger assessment_answers_na_guard
  before insert or update of answer, gate_answer on public.assessment_answers
  for each row execute function public.assessment_answers_na_guard();

-- 3. Gravar a resposta (com a sessão do contato) ---------------------------------------------------
drop function if exists public.vendor_assessment_save(uuid, int, text, text, text, text);
create or replace function public.vendor_assessment_save(p_assessment uuid, p_position int, p_answer text,
                                                         p_comment text, p_evidence text, p_na text,
                                                         p_gate text default null, p_detail text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a      public.assessments%rowtype;
  v_gate_q text;
  v_detail text;
  v_answer text := p_answer;
  v_na     text := p_na;
  v_ev     text := p_evidence;
  v_det    text := p_detail;
  v_gate   text := nullif(btrim(coalesce(p_gate, '')), '');
begin
  if (public.current_vendor_contact()).id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  v_a := public.contact_open_assessment(p_assessment);
  if v_a.id is null then
    raise exception 'Questionário indisponível (enviado, vencido ou em revisão)';
  end if;
  select it.gate_question, it.detail_label into v_gate_q, v_detail
    from public.questionnaire_items it
   where it.questionnaire_id = v_a.questionnaire_id and it.position = p_position;
  if not found then
    raise exception 'Pergunta inexistente';
  end if;
  if v_gate_q is not null then
    if v_gate is null or v_gate not in ('sim', 'nao') then
      raise exception 'Responda primeiro a pergunta de entrada (Sim ou Não)';
    end if;
    if v_gate = 'nao' then
      v_answer := 'na';
      v_na := left('Pergunta de entrada respondida "Não": ' || v_gate_q, 1000);
      v_ev := null;
      v_det := null;
    elsif v_answer = 'na' then
      raise exception 'Com a pergunta de entrada "Sim", responda Sim, Parcial ou Não';
    end if;
  else
    v_gate := null;
  end if;
  if v_detail is null then
    v_det := null;
  end if;
  insert into public.assessment_answers (assessment_id, position, answer, comment, evidence_note, na_justification, gate_answer, detail)
  values (v_a.id, p_position, v_answer, nullif(trim(p_comment), ''), nullif(trim(v_ev), ''), nullif(trim(v_na), ''),
          v_gate, nullif(trim(left(v_det, 2000)), ''))
  on conflict (assessment_id, position) do update
    set answer = excluded.answer, comment = excluded.comment, evidence_note = excluded.evidence_note,
        na_justification = excluded.na_justification, gate_answer = excluded.gate_answer, detail = excluded.detail,
        updated_at = now();
  update public.assessments
     set status = 'em_andamento', last_activity_at = now(), first_opened_at = coalesce(first_opened_at, now())
   where id = v_a.id;
end;
$$;
revoke all on function public.vendor_assessment_save(uuid, int, text, text, text, text, text, text) from public, anon;
grant execute on function public.vendor_assessment_save(uuid, int, text, text, text, text, text, text) to authenticated;

-- 4. Conferência antes de enviar (corpo da 023, mais pergunta de entrada e detalhe) --------------------
create or replace function public.assessment_submit_check(p_assessment uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a       public.assessments%rowtype;
  v_missing int;
  v_bad     int;
  v_nofile  int;
begin
  select * into v_a from public.assessments where id = p_assessment;
  select count(*) into v_missing
  from public.questionnaire_items i
  left join public.assessment_answers x on x.assessment_id = v_a.id and x.position = i.position
  where i.questionnaire_id = v_a.questionnaire_id and x.position is null;
  if v_missing > 0 then
    raise exception 'Faltam % pergunta(s) sem resposta', v_missing;
  end if;
  select count(*) into v_missing
  from public.questionnaire_items i
  join public.assessment_answers x on x.assessment_id = v_a.id and x.position = i.position
  where i.questionnaire_id = v_a.questionnaire_id and i.gate_question is not null and x.gate_answer is null;
  if v_missing > 0 then
    raise exception 'Faltam % pergunta(s) de entrada sem resposta (Sim ou Não)', v_missing;
  end if;
  select count(*) into v_bad
  from public.assessment_answers x
  where x.assessment_id = v_a.id
    and ((x.answer in ('sim', 'parcial') and coalesce(char_length(x.evidence_note), 0) < 5)
      or (x.answer = 'na' and coalesce(char_length(x.na_justification), 0) < 10));
  if v_bad > 0 then
    raise exception 'Faltam evidência (Sim/Parcial) ou justificativa (N/A) em % resposta(s)', v_bad;
  end if;
  select count(*) into v_bad
  from public.assessment_answers x
  join public.questionnaire_items i on i.questionnaire_id = v_a.questionnaire_id and i.position = x.position
  where x.assessment_id = v_a.id and i.detail_label is not null and x.answer in ('sim', 'parcial')
    and coalesce(char_length(btrim(x.detail)), 0) < 3;
  if v_bad > 0 then
    raise exception 'Faltam o detalhe pedido na pergunta (ex.: países) em % resposta(s) Sim/Parcial', v_bad;
  end if;
  select count(*) into v_nofile
  from public.assessment_answers x
  where x.assessment_id = v_a.id and x.answer in ('sim', 'parcial')
    and not exists (select 1 from public.answer_evidence_files f
                    where f.assessment_id = x.assessment_id and f.position = x.position);
  if v_nofile > 0 then
    raise exception 'Faltam arquivos em % resposta(s) Sim/Parcial: anexe na própria pergunta', v_nofile;
  end if;
end;
$$;
revoke all on function public.assessment_submit_check(uuid) from public, anon, authenticated;

-- 5. Abrir o questionário (corpo da 053, mais os campos novos) -------------------------------------
create or replace function public.vendor_assessment_open(p_assessment uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_a public.assessments%rowtype;
begin
  if v_c.id is null then
    return null;
  end if;
  select * into v_a from public.assessments a
   where a.id = p_assessment and a.vendor_id = v_c.vendor_id
     and a.status in ('enviado', 'em_andamento', 'respondido', 'em_revisao', 'concluido');
  if v_a.id is null then
    return null;
  end if;
  if v_a.first_opened_at is null and v_a.status in ('enviado', 'em_andamento') then
    update public.assessments set first_opened_at = now() where id = v_a.id;
  end if;
  return jsonb_build_object(
    'id', v_a.id,
    'vendor', (select name from public.vendors where id = v_a.vendor_id),
    'questionnaire', (select name from public.questionnaires where id = v_a.questionnaire_id),
    'contact_name', v_c.name,
    'due_date', v_a.due_date,
    'status', v_a.status,
    'editable', v_a.status in ('enviado', 'em_andamento') and v_a.due_date >= current_date,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', i.position, 'domain', i.domain, 'question', i.question,
                 'evidence_hint', i.evidence_hint, 'mandatory', i.mandatory_effect is not null,
                 'rationale', (select m.rationale from public.mandatory_controls m
                                where m.control_id = i.control_id and m.status = 'aprovado'
                                  and i.mandatory_effect is not null),
                 'na_allowed', public.item_accepts_na(v_a.id, i.position),
                 'gate_question', i.gate_question, 'detail_label', i.detail_label) order by i.position), '[]'::jsonb)
              from public.questionnaire_items i where i.questionnaire_id = v_a.questionnaire_id),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', x.position, 'answer', x.answer, 'comment', x.comment,
                 'evidence_note', x.evidence_note, 'na_justification', x.na_justification,
                 'gate_answer', x.gate_answer, 'detail', x.detail)), '[]'::jsonb)
              from public.assessment_answers x where x.assessment_id = v_a.id),
    'integration', public.vendor_integration(),
    'files', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', f.id, 'position', f.position, 'file_name', f.file_name, 'size_bytes', f.size_bytes,
                 'sha256', f.sha256, 'created_at', f.created_at) order by f.created_at), '[]'::jsonb)
              from public.answer_evidence_files f where f.assessment_id = v_a.id)
  );
end;
$$;
revoke all on function public.vendor_assessment_open(uuid) from public, anon;
grant execute on function public.vendor_assessment_open(uuid) to authenticated;

-- 6. Biblioteca: as perguntas 11 e 32 do teste de 19/12 ---------------------------------------------
-- (a biblioteca.sql traz o mesmo texto para banco novo; aqui vale para o banco que já tem os controles)
update public.controls
   set question = 'Os dados do cliente ficam em países e regiões documentados e informados ao cliente, inclusive backups e suporte?',
       evidence_hint = 'Lista de regiões de nuvem e de suporte',
       detail_label = 'Países e regiões (armazenamento, backup e suporte)'
 where code = 'TP-DAD-02';
update public.controls
   set question = 'Qual mecanismo da LGPD (art. 33) sustenta a transferência internacional (ex.: cláusulas-padrão, adequação)?',
       evidence_hint = 'Cláusulas assinadas ou decisão de adequação aplicável',
       gate_question = 'Há transferência internacional de dados pessoais (armazenamento, processamento ou suporte fora do Brasil)?',
       detail_label = 'Países envolvidos e mecanismo usado'
 where code = 'TP-PRI-03';

-- 7. Nota: N/A da pergunta de entrada aceito pelo analista não aciona o bloqueio ------------------
-- (corpo da 056, com uma troca na condição dos bloqueios; o resto da fórmula não muda)
create or replace function public.gate_na_accepted(p_assessment uuid, p_position int, p_review text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_review = 'na_aceito' and exists (
    select 1 from public.assessment_answers x
      join public.assessments a on a.id = x.assessment_id
      join public.questionnaire_items it on it.questionnaire_id = a.questionnaire_id and it.position = x.position
     where x.assessment_id = p_assessment and x.position = p_position
       and x.gate_answer = 'nao' and it.gate_question is not null);
$$;
revoke all on function public.gate_na_accepted(uuid, int, text) from public, anon, authenticated;

create or replace function public.scorecard_compute(p_assessment uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a        public.assessments%rowtype;
  v_v        public.vendors%rowtype;
  v_q        public.questionnaires%rowtype;
  v_final    int;
  v_sec      int;
  v_priv     int;
  v_grade    text;
  v_verdict  text;
  v_blockers jsonb;
  v_min_pct  int;
  v_ev       jsonb;
  v_pct      int;
  v_res      jsonb;
  v_ext      public.external_scans%rowtype;
  v_div      jsonb := '[]';
  v_items    jsonb;
  v_domains  jsonb;
  v_exact    numeric;  -- 056: nota sem arredondar; é ela que se compara com as faixas
  v_sim_disc int;
  v_cov_min  int;
  v_cov      jsonb;
  v_cov_pct  numeric;
  v_floors   jsonb;
  v_incon    jsonb := '[]';
begin
  select * into v_a from public.assessments where id = p_assessment;
  if not found then
    return null;
  end if;
  select * into v_v from public.vendors where id = v_a.vendor_id;
  select * into v_q from public.questionnaires where id = v_a.questionnaire_id;
  select coalesce(evidence_min_pct, 60), coalesce(sim_sem_evidencia_score, 50), coalesce(coverage_min_pct, 70)
    into v_min_pct, v_sim_disc, v_cov_min from public.org_settings where id;
  v_min_pct := coalesce(v_min_pct, 60); v_sim_disc := coalesce(v_sim_disc, 50); v_cov_min := coalesce(v_cov_min, 70);

  select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'code', i.code, 'title', i.title, 'domain', i.domain,
           'weight', i.weight, 'requirement_ids', to_jsonb(i.requirement_ids), 'answer', a.answer, 'review', r.verdict,
           'score', case when a.answer = 'na' and r.verdict = 'na_recusado' then 0  -- 053: N/A recusado vale Não
                         when a.answer is null or a.answer = 'na' then null
                         when r.verdict = 'contradiz' then 0
                         -- 056 (C1.4, antiga 2.6): Sim sem evidência que comprove vale o desconto, não 100.
                         when a.answer = 'sim' and r.verdict in ('so_declara', 'insuficiente') then v_sim_disc
                         when a.answer = 'sim' then 100
                         when a.answer = 'parcial' then 50
                         else 0 end)), '[]')
    into v_items
  from public.questionnaire_items i
  left join public.assessment_answers a on a.assessment_id = p_assessment and a.position = i.position
  left join public.answer_reviews r on r.assessment_id = p_assessment and r.position = i.position
  where i.questionnaire_id = v_a.questionnaire_id;

  select coalesce(jsonb_agg(jsonb_build_object('domain', x.domain, 'dimension', x.dimension, 'weight', x.weight,
           'score', x.score, 'scored', x.scored, 'total', x.total, 'critical', x.critical)), '[]')
    into v_domains
  from (select it.domain, coalesce(d.dimension, 'seguranca') dimension, coalesce(d.weight, 0) weight, coalesce(d.critical, false) critical,
               sum(it.score * it.weight)::numeric / nullif(sum(it.weight) filter (where it.score is not null), 0) score,
               count(it.score)::int scored, count(*)::int total
        from jsonb_to_recordset(v_items) it(domain text, weight int, score int)
        left join public.score_domains d on d.id = it.domain
        group by it.domain, d.dimension, d.weight, d.critical) x;

  -- 056: sem arredondar. A nota exata decide faixa e conceito; a nota inteira exibida é truncada
  -- (85,9 aparece 85), para o número na tela nunca parecer acima da faixa que ele não atingiu.
  select sum(score * weight) / nullif(sum(weight), 0) into v_exact from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0;
  v_final := floor(v_exact)::int;
  select floor(sum(score * weight) / nullif(sum(weight), 0))::int into v_sec from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'seguranca';
  select floor(sum(score * weight) / nullif(sum(weight), 0))::int into v_priv from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'privacidade';

  select id into v_grade from public.score_grades where min_score <= coalesce(v_exact, 0) order by min_score desc limit 1;

  -- 056: cobertura pontuável = peso das perguntas com nota / peso de todas as perguntas.
  -- N/A (mesmo aceito) e sem resposta não pontuam: questionário quase todo N/A não sustenta nota.
  select jsonb_build_object('scored_weight', coalesce(sum(weight) filter (where score is not null), 0),
                            'total_weight', coalesce(sum(weight), 0))
    into v_cov from jsonb_to_recordset(v_items) it(weight int, score int);
  v_cov_pct := 100.0 * (v_cov ->> 'scored_weight')::numeric / nullif((v_cov ->> 'total_weight')::numeric, 0);
  v_cov := v_cov || jsonb_build_object('pct', floor(coalesce(v_cov_pct, 0))::int, 'min_pct', v_cov_min);

  -- 056: piso por domínio crítico (auditoria 3.6). Tier 1 abaixo de 25 veta; abaixo de 50, no máximo condicional A.
  select coalesce(jsonb_agg(jsonb_build_object('domain', domain, 'score', floor(score)::int,
           'effect', case when coalesce(v_v.tier, 1) = 1 and score < 25 then 'veta' else 'limita_condicional_a' end,
           'reason', case when coalesce(v_v.tier, 1) = 1 and score < 25
                          then format('Domínio crítico %s com nota %s (abaixo de 25) em fornecedor Tier 1', domain, floor(score)::int)
                          else format('Domínio crítico %s com nota %s (abaixo de 50): no máximo condicional A', domain, floor(score)::int) end)
           order by score, domain), '[]')
    into v_floors
  from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int, critical boolean)
  where critical and score is not null and score < 50;

  -- 056: estado "inconclusivo": sem base para nota. Não aprova nem veta sozinho; pede as respostas que faltam.
  if v_exact is null then
    v_incon := v_incon || to_jsonb('Nenhuma resposta pontuável (tudo N/A ou sem resposta)'::text);
  elsif v_cov_pct < v_cov_min then
    v_incon := v_incon || to_jsonb(format('Cobertura pontuável de %s%%, abaixo do mínimo de %s%% (N/A e sem resposta não pontuam)',
                                          floor(v_cov_pct)::int, v_cov_min));
  end if;
  if coalesce(v_v.tier, 1) = 1 then
    v_incon := v_incon || coalesce((
      select jsonb_agg(to_jsonb(format('Domínio crítico %s sem resposta pontuável em fornecedor Tier 1', domain)) order by domain)
        from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int, critical boolean)
       where critical and score is null), '[]');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('code', b.id, 'title', it.title, 'reason', b.reason, 'answer', it.answer, 'review', it.review) order by b.id), '[]')
    into v_blockers
  from public.score_blockers b
  join jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int) on it.code = b.id
  where b.active
    -- 053: regra única (control_fails); N/A em bloqueio aplicável (dado antigo, antes da trava) também falha.
    -- 061 (U2): N/A vindo da pergunta de entrada ("Não") com parecer "N/A aceito" não aciona o bloqueio.
    and (public.control_fails(it.answer, it.review)
         or (it.answer = 'na' and not public.gate_na_accepted(p_assessment, it.position, it.review)))
    and (b.tier_max is null or coalesce(v_v.tier, 1) <= b.tier_max)
    and (not b.only_sensitive or v_v.t_data_type = 'sensivel');

  -- 054 (C1.3): bloqueio aplicável que não está no questionário = "não avaliado"; não aprova.
  v_blockers := v_blockers || coalesce((
    select jsonb_agg(jsonb_build_object('code', b.id, 'title', coalesce(c.title, b.id),
             'reason', 'Não avaliado: o controle de bloqueio não está no questionário. ' || b.reason,
             'answer', null, 'review', null, 'missing', true) order by b.id)
      from public.score_blockers b
      left join public.controls c on c.code = b.id
     where b.active
       and (b.tier_max is null or coalesce(v_v.tier, 1) <= b.tier_max)
       and (not b.only_sensitive or v_v.t_data_type = 'sensivel')
       and not exists (select 1 from jsonb_to_recordset(v_items) it(code text) where it.code = b.id)), '[]');

  -- 056: ordem da régua: bloqueio > piso que veta > inconclusivo > faixa > piso que limita > confiança.
  if jsonb_array_length(v_blockers) > 0 then
    v_verdict := 'vetado';
  elsif exists (select 1 from jsonb_array_elements(v_floors) f where f ->> 'effect' = 'veta') then
    v_verdict := 'vetado';
  elsif jsonb_array_length(v_incon) > 0 then
    v_verdict := 'inconclusivo';
  else
    select id into v_verdict from public.score_verdicts where min_score <= v_exact order by min_score desc limit 1;
    if jsonb_array_length(v_floors) > 0 and v_verdict in ('aprovado', 'condicional_b') then
      v_verdict := 'condicional_a';
    end if;
  end if;

  select jsonb_build_object(
           'with_evidence', count(*) filter (where answer in ('sim', 'parcial')),
           'comprova',      count(*) filter (where answer in ('sim', 'parcial') and review = 'comprova'),
           'so_declara',    count(*) filter (where answer in ('sim', 'parcial') and review = 'so_declara'),
           'insuficiente',  count(*) filter (where answer in ('sim', 'parcial') and review = 'insuficiente'),
           'contradiz',     count(*) filter (where answer in ('sim', 'parcial') and review = 'contradiz'),
           'nao_revisada',  count(*) filter (where answer in ('sim', 'parcial') and review is null))
    into v_ev from jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int);
  v_pct := case when (v_ev ->> 'with_evidence')::int > 0
                then round(100.0 * (v_ev ->> 'comprova')::int / (v_ev ->> 'with_evidence')::int)::int end;
  -- 053: confiança baixa (evidência que comprova abaixo do mínimo) limita o veredito a condicional B.
  -- Punição dupla intencional com o desconto da C1.4: um pune a nota, o outro o grau de certeza.
  if v_verdict = 'aprovado' and v_pct is not null and v_pct < v_min_pct then
    v_verdict := 'condicional_b';
  end if;

  -- Outside-in view (migration 017): latest external scan up to the
  -- assessment close (or now), and declared x observed divergences.
  select * into v_ext from public.external_scans
   where vendor_id = v_a.vendor_id and scanned_at <= coalesce(v_a.closed_at, now()) + interval '30 days'
   order by scanned_at desc limit 1;
  if v_ext.id is not null then
    if exists (select 1 from jsonb_to_recordset(v_items) it(code text, answer text)
               where it.code = 'TP-CRI-01' and it.answer in ('sim', 'parcial')) and coalesce(v_ext.score_tls, 100) < 50 then
      v_div := v_div || jsonb_build_object('code', 'TP-CRI-01', 'title',
        'Declara criptografia em trânsito, mas o HTTPS do domínio está fraco ou indisponível', 'external', v_ext.score_tls);
    end if;
    if exists (select 1 from jsonb_to_recordset(v_items) it(code text, answer text)
               where it.code = 'TP-VUL-01' and it.answer = 'sim') and coalesce(v_ext.score_headers, 100) < 50 then
      v_div := v_div || jsonb_build_object('code', 'TP-VUL-01', 'title',
        'Declara gestão de vulnerabilidades, mas faltam cabeçalhos de segurança básicos no site', 'external', v_ext.score_headers);
    end if;
    if v_grade in ('A', 'B') and v_ext.grade in ('D', 'E') then
      v_div := v_div || jsonb_build_object('code', null, 'title',
        format('Nota alta por dentro (%s) e baixa por fora (%s): pedir diligência adicional', v_grade, v_ext.grade), 'external', v_ext.score_total);
    end if;
  end if;

  v_res := jsonb_build_object(
    'assessment_id', v_a.id,
    'vendor_id', v_a.vendor_id,
    'status', v_a.status,
    'closed_at', v_a.closed_at,
    'tier', v_v.tier,
    'is_critical', v_v.is_critical,
    'final_score', v_final,
    'final_score_exact', round(v_exact, 2),
    'security_score', v_sec,
    'privacy_score', v_priv,
    'grade', v_grade,
    'computed_verdict', v_verdict,
    'blockers', v_blockers,
    'domain_floors', v_floors,
    'scoring_coverage', v_cov,
    'inconclusive_reasons', v_incon,
    'evidence', v_ev || jsonb_build_object('pct', v_pct, 'min_pct', v_min_pct),
    'confidence', case when v_pct is null then null when v_pct >= v_min_pct then 'alta' else 'baixa' end,
    'domains', (select coalesce(jsonb_agg(jsonb_build_object('domain', domain, 'dimension', dimension, 'weight', weight,
                  'score', floor(score)::int, 'scored', scored, 'total', total, 'critical', critical) order by weight desc, domain), '[]') from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int, critical boolean)),
    'gaps', (select coalesce(jsonb_agg(g), '[]') from (
               select jsonb_build_object('position', position, 'code', code, 'title', title, 'domain', domain,
                        'weight', weight, 'answer', answer, 'review', review, 'score', score) g
               from jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int) where score is not null and score < 100
               order by score, weight desc, position limit 5) x),
    'coverage', (select coalesce(jsonb_agg(jsonb_build_object('code', f.code, 'name', f.name, 'total', f.total,
                    'covered', f.covered, 'met', f.met) order by f.code), '[]')
                 from (select fw.code, fw.name, count(r.id)::int total,
                              count(r.id) filter (where r.id = any (cov.all_req))::int covered,
                              count(r.id) filter (where r.id = any (cov.met_req))::int met
                       from public.frameworks fw
                       join public.framework_requirements r on r.framework_id = fw.id,
                       lateral (select coalesce(array_agg(distinct x), '{}') all_req,
                                       coalesce(array_agg(distinct x) filter (where it.score = 100), '{}') met_req
                                from jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int), unnest(it.requirement_ids) x) cov
                       where fw.id = any (v_q.framework_ids)
                       group by fw.id) f),
    'findings', (select jsonb_build_object(
                   'open', count(*) filter (where status not in ('encerrado', 'descartado')),
                   'critico', count(*) filter (where status not in ('encerrado', 'descartado') and severity = 'critico'),
                   'alto', count(*) filter (where status not in ('encerrado', 'descartado') and severity = 'alto'),
                   'medio', count(*) filter (where status not in ('encerrado', 'descartado') and severity = 'medio'),
                   'baixo', count(*) filter (where status not in ('encerrado', 'descartado') and severity = 'baixo'))
                 from public.findings where vendor_id = v_a.vendor_id),
    'risk', (select jsonb_build_object(
               'open', count(*),
               'max_residual', max(residual_score),
               'level', case when max(residual_score) >= 20 then 'critico' when max(residual_score) >= 10 then 'alto'
                             when max(residual_score) >= 5 then 'medio' when max(residual_score) >= 1 then 'baixo' end)
             from public.vendor_risks where vendor_id = v_a.vendor_id and status <> 'encerrado'),
    'external', case when v_ext.id is null then null else jsonb_build_object(
      'scan_id', v_ext.id, 'domain', v_ext.domain, 'scanned_at', v_ext.scanned_at, 'score', v_ext.score_total,
      'grade', v_ext.grade, 'findings', jsonb_array_length(v_ext.findings)) end,
    'divergences', v_div,
    'config', jsonb_build_object(
      'rule_version', public.scorecard_rule_version(),
      'sim_sem_evidencia_score', v_sim_disc,
      'coverage_min_pct', v_cov_min,
      'critical_domains', (select coalesce(jsonb_agg(id order by id), '[]') from public.score_domains where critical),
      'domains', (select jsonb_object_agg(id, jsonb_build_object('weight', weight, 'dimension', dimension)) from public.score_domains),
      'grades', (select jsonb_object_agg(id, min_score) from public.score_grades),
      'verdicts', (select jsonb_object_agg(id, jsonb_build_object('min', min_score, 'label', label, 'rank', rank, 'requires_plan', requires_plan)) from public.score_verdicts))
  );
  return v_res;
end;
$$;

revoke all on function public.scorecard_compute(uuid) from public, anon, authenticated;

commit;
