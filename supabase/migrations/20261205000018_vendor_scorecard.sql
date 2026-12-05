-- =====================================================================
-- TPRM Platform - Migration 018 (I3): vendor scorecard (questionnaire) and decision
--
--   Two dimensions, side by side (ROADMAP I3):
--   * QUANTITATIVE: question score from the vendor answer
--       sim = 100 · parcial = 50 · nao = 0 · N/A = out of the calculation
--       an answer the analyst marked "contradiz" scores 0.
--     Domain score = average of its questions weighted by control weight
--     (1-5). Final score = average of the domains weighted by
--     score_domains.weight (domains without scored questions are left
--     out and the weights are re-normalised). Security score = every
--     domain of dimension "seguranca"; privacy score = "privacidade".
--   * QUALITATIVE: evidence quality. In review, the analyst marks each
--     "sim"/"parcial" answer: comprova · so_declara · insuficiente ·
--     contradiz. Evidence % = comprova / (sim + parcial). Below
--     org_settings.evidence_min_pct the confidence is "baixa" and the
--     scorecard asks for additional diligence.
--   * Grade A-E and verdict by score band: tables editable by admin only.
--   * Blocking rules (SPEC 5.2): a "nao" (or "contradiz") on a blocking
--     control forces the computed verdict to "vetado".
--   * Decision: staff with MFA; the database computes and FREEZES the
--     scorecard (snapshot, including the weights used). Choosing a verdict
--     more lenient than the computed one is a formal exception: it needs a
--     second person (admin, ciso or committee), never the one who decided.
--     A verdict that requires a remediation plan needs at least one
--     action on every open finding of the assessment.
--   * A review is dropped if the vendor later changes that answer.
--   * Outside-in (017): the scorecard shows the latest external scan and
--     flags declared x observed divergences (e.g. TP-CRI-01 "sim" with
--     weak HTTPS; grade A/B inside with D/E outside).
--   * Everything audited (audit_log). No direct writes on decisions.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 017.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Configuration (admin only)
-- ---------------------------------------------------------------------
create table public.score_domains (
  id         text primary key check (id in ('governanca', 'pessoas', 'acesso', 'dados', 'criptografia', 'operacao',
               'vulnerabilidades', 'desenvolvimento', 'incidentes', 'continuidade', 'terceiros', 'privacidade', 'saida', 'ia')),
  weight     smallint not null check (weight between 0 and 50),
  dimension  text not null check (dimension in ('seguranca', 'privacidade')),
  updated_at timestamptz not null default now()
);

insert into public.score_domains (id, weight, dimension) values
  ('governanca', 8, 'seguranca'), ('pessoas', 4, 'seguranca'), ('acesso', 12, 'seguranca'),
  ('dados', 7, 'seguranca'), ('criptografia', 7, 'seguranca'), ('operacao', 4, 'seguranca'),
  ('vulnerabilidades', 6, 'seguranca'), ('desenvolvimento', 4, 'seguranca'), ('incidentes', 12, 'seguranca'),
  ('continuidade', 8, 'seguranca'), ('terceiros', 8, 'seguranca'), ('privacidade', 12, 'privacidade'),
  ('saida', 4, 'seguranca'), ('ia', 4, 'seguranca');

create table public.score_grades (
  id         text primary key check (id in ('A', 'B', 'C', 'D', 'E')),
  min_score  smallint not null check (min_score between 0 and 100),
  updated_at timestamptz not null default now(),
  constraint score_grades_e_is_floor check (id <> 'E' or min_score = 0)
);

insert into public.score_grades (id, min_score) values ('A', 90), ('B', 80), ('C', 60), ('D', 40), ('E', 0);

create table public.score_verdicts (
  id             text primary key check (id in ('aprovado', 'condicional_b', 'condicional_a', 'vetado')),
  label          text not null check (char_length(label) between 3 and 80),
  rank           smallint not null unique check (rank between 1 and 4),   -- 1 = most lenient
  min_score      smallint not null check (min_score between 0 and 100),
  requires_plan  boolean not null default false,
  updated_at     timestamptz not null default now(),
  constraint score_verdicts_vetado_is_floor check (id <> 'vetado' or min_score = 0)
);

insert into public.score_verdicts (id, label, rank, min_score, requires_plan) values
  ('aprovado', 'Aprovado', 1, 86, false),
  ('condicional_b', 'Aprovação condicional B', 2, 71, false),
  ('condicional_a', 'Aprovação condicional A (plano de remediação obrigatório)', 3, 51, true),
  ('vetado', 'Vetado', 4, 0, false);

-- Blocking controls (SPEC 5.2). tier_max: applies when vendor tier <= it
-- (null = any tier). only_sensitive: applies only to vendors with
-- sensitive personal data (t_data_type = 'sensivel').
create table public.score_blockers (
  id              text primary key check (id ~ '^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2,3}$'),  -- control code
  reason          text not null check (char_length(reason) between 10 and 300),
  tier_max        smallint check (tier_max in (1, 2, 3)),
  only_sensitive  boolean not null default false,
  active          boolean not null default true,
  updated_at      timestamptz not null default now()
);

insert into public.score_blockers (id, reason, tier_max, only_sensitive) values
  ('TP-INC-02', 'Tier 1 sem compromisso de avisar incidente em prazo definido', 1, false),
  ('TP-CRI-02', 'Dado sensível sem criptografia em repouso', null, true),
  ('TP-PRI-03', 'Transferência internacional sem mecanismo do art. 33 da LGPD', null, false);

alter table public.org_settings
  add column if not exists evidence_min_pct smallint not null default 60 check (evidence_min_pct between 0 and 100);

-- Bands must be strictly ordered: A > B > C > D > E and
-- aprovado > condicional_b > condicional_a > vetado (checked per statement).
create or replace function public.score_bands_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from (select min_score, lead(min_score) over (order by id) nxt from public.score_grades) g
             where g.nxt is not null and g.min_score <= g.nxt) then
    raise exception 'Faixas de conceito fora de ordem: A > B > C > D > E';
  end if;
  if exists (select 1 from (select min_score, lead(min_score) over (order by rank) nxt from public.score_verdicts) v
             where v.nxt is not null and v.min_score <= v.nxt) then
    raise exception 'Faixas de veredito fora de ordem: aprovado > condicional B > condicional A > vetado';
  end if;
  return null;
end;
$$;

create trigger score_grades_order after update on public.score_grades
  for each statement execute function public.score_bands_check();
create trigger score_verdicts_order after update on public.score_verdicts
  for each statement execute function public.score_bands_check();

do $$
declare t text;
begin
  foreach t in array array['score_domains', 'score_grades', 'score_verdicts', 'score_blockers'] loop
    execute format('create trigger %1$s_set_updated_at before update on public.%1$s for each row execute function public.set_updated_at()', t);
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s for each row execute function public.audit_row_change()', t);
    execute format('alter table public.%s enable row level security', t);
    execute format('alter table public.%s force row level security', t);
    execute format('create policy %1$s_select_member on public.%1$s for select to authenticated using ((select public.is_member()))', t);
    execute format('create policy %1$s_update_admin on public.%1$s for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('revoke all on public.%s from anon, authenticated', t);
    execute format('grant select on public.%s to authenticated', t);
  end loop;
end;
$$;

grant update (weight, dimension) on public.score_domains to authenticated;
grant update (min_score) on public.score_grades to authenticated;
grant update (label, min_score, requires_plan) on public.score_verdicts to authenticated;
grant update (reason, tier_max, only_sensitive, active) on public.score_blockers to authenticated;
create policy score_blockers_insert_admin on public.score_blockers
  for insert to authenticated with check ((select public.is_admin()));
grant insert (id, reason, tier_max, only_sensitive) on public.score_blockers to authenticated;
grant update (evidence_min_pct) on public.org_settings to authenticated;

-- ---------------------------------------------------------------------
-- 2. Evidence review of each answer (qualitative dimension)
-- ---------------------------------------------------------------------
create table public.answer_reviews (
  assessment_id  uuid not null references public.assessments (id) on delete cascade,
  position       smallint not null,
  verdict        text not null check (verdict in ('comprova', 'so_declara', 'insuficiente', 'contradiz')),
  note           text check (char_length(note) <= 1000),
  reviewed_by    uuid references auth.users (id) on delete set null,
  reviewed_at    timestamptz not null default now(),
  primary key (assessment_id, position),
  foreign key (assessment_id, position) references public.assessment_answers (assessment_id, position) on delete cascade
);

create or replace function public.answer_reviews_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(), coalesce(public.app_role(), current_user::text), tg_op, 'answer_reviews',
          coalesce(new.assessment_id, old.assessment_id)::text,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end;
$$;

revoke all on function public.answer_reviews_audit() from public, anon, authenticated;

create trigger answer_reviews_audit
  after insert or update or delete on public.answer_reviews
  for each row execute function public.answer_reviews_audit();

alter table public.answer_reviews enable row level security;
alter table public.answer_reviews force row level security;
create policy answer_reviews_select_member on public.answer_reviews
  for select to authenticated using ((select public.is_member()));
revoke all on public.answer_reviews from anon, authenticated;
grant select on public.answer_reviews to authenticated;

-- If the vendor changes an answer after a review (assessment returned to
-- the vendor), the old evidence opinion no longer applies: drop it.
create or replace function public.answer_reviews_reset()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.answer is distinct from old.answer or new.evidence_note is distinct from old.evidence_note then
    delete from public.answer_reviews where assessment_id = new.assessment_id and position = new.position;
  end if;
  return new;
end;
$$;

revoke all on function public.answer_reviews_reset() from public, anon, authenticated;

create trigger assessment_answers_reset_review
  after update on public.assessment_answers
  for each row execute function public.answer_reviews_reset();

create or replace function public.review_answer(p_assessment uuid, p_position int, p_verdict text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_answer text;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode revisar';
  end if;
  if not exists (select 1 from public.assessments where id = p_assessment and status = 'em_revisao') then
    raise exception 'Esta avaliação não está em revisão';
  end if;
  if p_verdict not in ('comprova', 'so_declara', 'insuficiente', 'contradiz') then
    raise exception 'Parecer da evidência inválido';
  end if;
  select answer into v_answer from public.assessment_answers where assessment_id = p_assessment and position = p_position;
  if v_answer is null or v_answer not in ('sim', 'parcial') then
    raise exception 'Só respostas Sim ou Parcial têm evidência para revisar';
  end if;
  if p_verdict in ('insuficiente', 'contradiz') and char_length(coalesce(v_note, '')) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres) para evidência insuficiente ou que contradiz';
  end if;
  insert into public.answer_reviews (assessment_id, position, verdict, note, reviewed_by, reviewed_at)
  values (p_assessment, p_position, p_verdict, left(v_note, 1000), auth.uid(), now())
  on conflict (assessment_id, position) do update
    set verdict = excluded.verdict, note = excluded.note, reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at;
end;
$$;

revoke all on function public.review_answer(uuid, int, text, text) from public, anon;
grant execute on function public.review_answer(uuid, int, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Calculation (single source of truth, in the database)
-- ---------------------------------------------------------------------
-- Internal: no permission check; called only by the functions below.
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
begin
  select * into v_a from public.assessments where id = p_assessment;
  if not found then
    return null;
  end if;
  select * into v_v from public.vendors where id = v_a.vendor_id;
  select * into v_q from public.questionnaires where id = v_a.questionnaire_id;
  select coalesce(evidence_min_pct, 60) into v_min_pct from public.org_settings where id;

  select coalesce(jsonb_agg(jsonb_build_object('position', i.position, 'code', i.code, 'title', i.title, 'domain', i.domain,
           'weight', i.weight, 'requirement_ids', to_jsonb(i.requirement_ids), 'answer', a.answer, 'review', r.verdict,
           'score', case when a.answer is null or a.answer = 'na' then null
                         when r.verdict = 'contradiz' then 0
                         when a.answer = 'sim' then 100
                         when a.answer = 'parcial' then 50
                         else 0 end)), '[]')
    into v_items
  from public.questionnaire_items i
  left join public.assessment_answers a on a.assessment_id = p_assessment and a.position = i.position
  left join public.answer_reviews r on r.assessment_id = p_assessment and r.position = i.position
  where i.questionnaire_id = v_a.questionnaire_id;

  select coalesce(jsonb_agg(jsonb_build_object('domain', x.domain, 'dimension', x.dimension, 'weight', x.weight,
           'score', x.score, 'scored', x.scored, 'total', x.total)), '[]')
    into v_domains
  from (select it.domain, coalesce(d.dimension, 'seguranca') dimension, coalesce(d.weight, 0) weight,
               sum(it.score * it.weight)::numeric / nullif(sum(it.weight) filter (where it.score is not null), 0) score,
               count(it.score)::int scored, count(*)::int total
        from jsonb_to_recordset(v_items) it(domain text, weight int, score int)
        left join public.score_domains d on d.id = it.domain
        group by it.domain, d.dimension, d.weight) x;

  select round(sum(score * weight) / nullif(sum(weight), 0))::int into v_final from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0;
  select round(sum(score * weight) / nullif(sum(weight), 0))::int into v_sec from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'seguranca';
  select round(sum(score * weight) / nullif(sum(weight), 0))::int into v_priv from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int) where score is not null and weight > 0 and dimension = 'privacidade';

  select id into v_grade from public.score_grades where min_score <= coalesce(v_final, 0) order by min_score desc limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('code', b.id, 'title', it.title, 'reason', b.reason) order by b.id), '[]')
    into v_blockers
  from public.score_blockers b
  join jsonb_to_recordset(v_items) it(position int, code text, title text, domain text, weight int, requirement_ids uuid[], answer text, review text, score int) on it.code = b.id
  where b.active
    and (it.answer = 'nao' or it.review = 'contradiz')
    and (b.tier_max is null or coalesce(v_v.tier, 1) <= b.tier_max)
    and (not b.only_sensitive or v_v.t_data_type = 'sensivel');

  if jsonb_array_length(v_blockers) > 0 or v_final is null then
    v_verdict := 'vetado';
  else
    select id into v_verdict from public.score_verdicts where min_score <= v_final order by min_score desc limit 1;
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
    'security_score', v_sec,
    'privacy_score', v_priv,
    'grade', v_grade,
    'computed_verdict', v_verdict,
    'blockers', v_blockers,
    'evidence', v_ev || jsonb_build_object('pct', v_pct, 'min_pct', v_min_pct),
    'confidence', case when v_pct is null then null when v_pct >= v_min_pct then 'alta' else 'baixa' end,
    'domains', (select coalesce(jsonb_agg(jsonb_build_object('domain', domain, 'dimension', dimension, 'weight', weight,
                  'score', round(score)::int, 'scored', scored, 'total', total) order by weight desc, domain), '[]') from jsonb_to_recordset(v_domains) dm(domain text, dimension text, weight int, score numeric, scored int, total int)),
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
      'rule_version', 'I3-v1',
      'domains', (select jsonb_object_agg(id, jsonb_build_object('weight', weight, 'dimension', dimension)) from public.score_domains),
      'grades', (select jsonb_object_agg(id, min_score) from public.score_grades),
      'verdicts', (select jsonb_object_agg(id, jsonb_build_object('min', min_score, 'label', label, 'rank', rank, 'requires_plan', requires_plan)) from public.score_verdicts))
  );
  return v_res;
end;
$$;

revoke all on function public.scorecard_compute(uuid) from public, anon, authenticated;

-- Readable by members: current scorecard + trend vs the previous cycle.
create or replace function public.vendor_scorecard(p_assessment uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res  jsonb;
  v_prev uuid;
  v_vendor uuid;
  v_ref  timestamptz;
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver o scorecard';
  end if;
  select vendor_id, coalesce(closed_at, created_at) into v_vendor, v_ref from public.assessments where id = p_assessment;
  if v_vendor is null then
    return null;
  end if;
  v_res := public.scorecard_compute(p_assessment);
  select id into v_prev from public.assessments
   where vendor_id = v_vendor and status = 'concluido' and id <> p_assessment and closed_at < v_ref
   order by closed_at desc limit 1;
  if v_prev is not null then
    v_res := v_res || jsonb_build_object('previous', (
      select jsonb_build_object('assessment_id', v_prev, 'closed_at', c ->> 'closed_at', 'final_score', c -> 'final_score', 'grade', c -> 'grade')
      from (select public.scorecard_compute(v_prev) c) x));
  end if;
  return v_res;
end;
$$;

revoke all on function public.vendor_scorecard(uuid) from public, anon;
grant execute on function public.vendor_scorecard(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Decision (frozen snapshot, MFA, segregation of duties)
-- ---------------------------------------------------------------------
create table public.vendor_decisions (
  id                uuid primary key default gen_random_uuid(),
  vendor_id         uuid not null references public.vendors (id) on delete cascade,
  assessment_id     uuid not null references public.assessments (id) on delete restrict,
  snapshot          jsonb not null,
  final_score       smallint,
  grade             text,
  computed_verdict  text not null,
  verdict           text not null references public.score_verdicts (id),
  is_exception      boolean not null default false,
  justification     text not null check (char_length(justification) between 10 and 2000),
  status            text not null check (status in ('pendente', 'vigente', 'recusada', 'substituida')),
  decided_by        uuid not null references auth.users (id),
  decided_at        timestamptz not null default now(),
  approved_by       uuid references auth.users (id),
  approved_at       timestamptz,
  approval_note     text check (char_length(approval_note) <= 1000),
  constraint vendor_decisions_sod check (approved_by is null or approved_by <> decided_by)
);

create unique index vendor_decisions_one_active on public.vendor_decisions (assessment_id) where status in ('pendente', 'vigente');
create index vendor_decisions_vendor_idx on public.vendor_decisions (vendor_id, decided_at desc);

create trigger vendor_decisions_audit
  after insert or update or delete on public.vendor_decisions
  for each row execute function public.audit_row_change();

alter table public.vendor_decisions enable row level security;
alter table public.vendor_decisions force row level security;
create policy vendor_decisions_select_member on public.vendor_decisions
  for select to authenticated using ((select public.is_member()));
revoke all on public.vendor_decisions from anon, authenticated;
grant select on public.vendor_decisions to authenticated;

-- Makes the decision the current one: older current decisions of the
-- vendor become "substituida".
create or replace function public.decision_activate(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.vendor_decisions d set status = 'substituida'
   where d.vendor_id = (select vendor_id from public.vendor_decisions where id = p_id)
     and d.status = 'vigente' and d.id <> p_id;
  update public.vendor_decisions set status = 'vigente' where id = p_id;
$$;

revoke all on function public.decision_activate(uuid) from public, anon, authenticated;

create or replace function public.decide_vendor(p_assessment uuid, p_verdict text, p_justification text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a        public.assessments%rowtype;
  v_snap     jsonb;
  v_computed text;
  v_rank_c   int;
  v_rank_p   int;
  v_plan     boolean;
  v_missing  int;
  v_just     text := btrim(coalesce(p_justification, ''));
  v_exc      boolean;
  v_id       uuid;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode decidir';
  end if;
  select * into v_a from public.assessments where id = p_assessment for update;
  if not found or v_a.status <> 'concluido' then
    raise exception 'Esta avaliação precisa estar concluída para a decisão';
  end if;
  if char_length(v_just) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  select rank, requires_plan into v_rank_p, v_plan from public.score_verdicts where id = p_verdict;
  if v_rank_p is null then
    raise exception 'Veredito inválido';
  end if;
  if exists (select 1 from public.vendor_decisions where assessment_id = p_assessment and status in ('pendente', 'vigente')) then
    raise exception 'Esta avaliação já tem decisão vigente ou pendente';
  end if;

  v_snap := public.vendor_scorecard(p_assessment);
  v_computed := v_snap ->> 'computed_verdict';
  select rank into v_rank_c from public.score_verdicts where id = v_computed;
  -- More lenient than computed = formal exception (second approver).
  v_exc := v_rank_p < v_rank_c;

  if v_plan then
    select count(*) into v_missing from public.findings f
     where f.assessment_id = p_assessment and f.status not in ('encerrado', 'descartado')
       and not exists (select 1 from public.remediation_actions r where r.finding_id = f.id);
    if v_missing > 0 then
      raise exception 'Plano de remediação obrigatório: % achado(s) aberto(s) sem ação', v_missing;
    end if;
  end if;

  insert into public.vendor_decisions (vendor_id, assessment_id, snapshot, final_score, grade, computed_verdict,
                                       verdict, is_exception, justification, status, decided_by)
  values (v_a.vendor_id, p_assessment, v_snap, (v_snap ->> 'final_score')::smallint, v_snap ->> 'grade', v_computed,
          p_verdict, v_exc, left(v_just, 2000), 'pendente', auth.uid())
  returning id into v_id;

  if not v_exc then
    perform public.decision_activate(v_id);
  end if;
  return v_id;
end;
$$;

revoke all on function public.decide_vendor(uuid, text, text) from public, anon;
grant execute on function public.decide_vendor(uuid, text, text) to authenticated;

create or replace function public.approve_vendor_decision(p_decision uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d    public.vendor_decisions%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and public.app_role() in ('admin', 'ciso', 'committee')) then
    raise exception 'Só admin, CISO ou comitê aprova exceção ao veredito';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision for update;
  if not found or v_d.status <> 'pendente' then
    raise exception 'Esta decisão não está pendente';
  end if;
  if v_d.decided_by = auth.uid() then
    raise exception 'Segregação de funções: quem decidiu não aprova a própria exceção';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  update public.vendor_decisions
     set approved_by = auth.uid(), approved_at = now(), approval_note = left(v_note, 1000),
         status = case when p_approve then status else 'recusada' end
   where id = p_decision;
  if p_approve then
    perform public.decision_activate(p_decision);
  end if;
end;
$$;

revoke all on function public.approve_vendor_decision(uuid, boolean, text) from public, anon;
grant execute on function public.approve_vendor_decision(uuid, boolean, text) to authenticated;

commit;
