-- =====================================================================
-- TPRM Platform - Migration 006 (I2a): send questionnaires to vendors
-- and track answers through a magic-link portal
--
--   * assessments: one questionnaire sent to one vendor contact, with
--     deadline, status and a link token stored ONLY as a SHA-256 hash
--   * each (re)send creates a new token and invalidates the previous one;
--     cancel revokes it; the link expires the day after the deadline
--   * the vendor never gets an account: anon can only call the portal_*
--     functions, which check the token; anon has no table access
--   * "vencido" is computed by the app (due date passed, still open)
--   * answer rules: "sim" or "parcial" need evidence, "n/a" needs a
--     technical justification, submit only with every question answered
--
-- SYNTHETIC DATA ONLY: demo contacts must use @example.com.
-- Run once in Supabase > SQL Editor, after 005.
-- =====================================================================

begin;

create table public.assessments (
  id                uuid primary key default gen_random_uuid(),
  questionnaire_id  uuid not null references public.questionnaires (id) on delete cascade,
  vendor_id         uuid not null references public.vendors (id) on delete cascade,
  contact_name      text not null check (char_length(contact_name) between 2 and 120),
  contact_email     text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(contact_email) <= 200),
  due_date          date not null,
  status            text not null default 'rascunho'
    check (status in ('rascunho', 'enviado', 'em_andamento', 'respondido', 'em_revisao', 'concluido', 'cancelado')),
  token_hash        bytea,
  token_expires_at  timestamptz,
  link_version      integer not null default 0,
  sent_at           timestamptz,
  first_opened_at   timestamptz,
  last_activity_at  timestamptz,
  submitted_at      timestamptz,
  closed_at         timestamptz,
  status_reason     text check (char_length(status_reason) <= 500),
  is_demo           boolean not null default false,
  created_by        uuid default auth.uid() references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint assessments_demo_email check (not is_demo or contact_email ~* '@example\.com$')
);

create unique index assessments_token_idx on public.assessments (token_hash) where token_hash is not null;
create index assessments_status_idx on public.assessments (status, due_date);

create trigger assessments_set_updated_at
  before update on public.assessments
  for each row execute function public.set_updated_at();

create table public.assessment_answers (
  assessment_id      uuid not null references public.assessments (id) on delete cascade,
  position           smallint not null,
  answer             text not null check (answer in ('sim', 'parcial', 'nao', 'na')),
  comment            text check (char_length(comment) <= 2000),
  evidence_note      text check (char_length(evidence_note) <= 500),
  na_justification   text check (char_length(na_justification) <= 1000),
  updated_at         timestamptz not null default now(),
  primary key (assessment_id, position)
);

-- The audit trigger reads the "id" key; answers use the assessment id.
create or replace function public.assessment_answers_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(), coalesce(public.app_role(), 'fornecedor_portal'), tg_op, 'assessment_answers',
          coalesce(new.assessment_id, old.assessment_id)::text,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end;
$$;

revoke all on function public.assessment_answers_audit() from public, anon, authenticated;

create trigger assessment_answers_audit
  after insert or update or delete on public.assessment_answers
  for each row execute function public.assessment_answers_audit();

create trigger assessments_audit
  after insert or update or delete on public.assessments
  for each row execute function public.audit_row_change();

-- Staff may only create drafts directly; every status change goes through
-- the functions below (direct UPDATE is not granted).
create or replace function public.assessments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_q public.questionnaires%rowtype;
begin
  select * into v_q from public.questionnaires where id = new.questionnaire_id;
  if v_q.vendor_id is not null and v_q.vendor_id <> new.vendor_id then
    raise exception 'O questionário foi montado para outro fornecedor';
  end if;
  new.is_demo := coalesce((select is_demo from public.vendors where id = new.vendor_id), false);
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.status := 'rascunho';
    new.token_hash := null;
    new.token_expires_at := null;
    new.created_by := auth.uid();
    if new.due_date < current_date + 3 then
      raise exception 'Prazo mínimo de 3 dias para o fornecedor responder';
    end if;
  end if;
  return new;
end;
$$;

create trigger assessments_guard
  before insert or update on public.assessments
  for each row execute function public.assessments_guard();

-- ---------------------------------------------------------------------
-- 1. Staff actions (analyst or admin)
-- ---------------------------------------------------------------------
-- Sends or re-sends: a new random token (2 x UUID v4 = 244 random bits),
-- stored as SHA-256; the plain token is returned ONCE to build the link.
create or replace function public.send_assessment(p_assessment uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype;
  v_token text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode enviar avaliação';
  end if;
  select * into v_a from public.assessments where id = p_assessment for update;
  if v_a.id is null or v_a.status not in ('rascunho', 'enviado', 'em_andamento') then
    raise exception 'Esta avaliação não pode ser enviada no status atual';
  end if;
  if v_a.due_date < current_date then
    raise exception 'Prazo vencido: prorrogue antes de reenviar';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.assessments
     set token_hash = sha256(convert_to(v_token, 'UTF8')),
         token_expires_at = (due_date + 1)::timestamptz,
         link_version = link_version + 1,
         status = case when status = 'rascunho' then 'enviado' else status end,
         sent_at = now()
   where id = p_assessment;
  return v_token;
end;
$$;

create or replace function public.extend_assessment(p_assessment uuid, p_due date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode prorrogar';
  end if;
  if coalesce(char_length(trim(p_reason)), 0) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para prorrogar';
  end if;
  if p_due is null or p_due <= current_date or p_due > current_date + 180 then
    raise exception 'Novo prazo deve ser futuro e em até 180 dias';
  end if;
  update public.assessments
     set due_date = p_due,
         token_expires_at = case when token_hash is not null then (p_due + 1)::timestamptz end,
         status_reason = 'Prorrogado: ' || trim(p_reason)
   where id = p_assessment and status in ('rascunho', 'enviado', 'em_andamento');
  if not found then
    raise exception 'Esta avaliação não pode ser prorrogada no status atual';
  end if;
end;
$$;

create or replace function public.cancel_assessment(p_assessment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode cancelar';
  end if;
  if coalesce(char_length(trim(p_reason)), 0) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para cancelar';
  end if;
  update public.assessments
     set status = 'cancelado', token_hash = null, token_expires_at = null,
         status_reason = 'Cancelado: ' || trim(p_reason), closed_at = now()
   where id = p_assessment and status not in ('concluido', 'cancelado');
  if not found then
    raise exception 'Esta avaliação já foi encerrada';
  end if;
end;
$$;

-- Review: respondido -> em_revisao -> concluido. Closing revokes the link.
create or replace function public.review_assessment(p_assessment uuid, p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode revisar';
  end if;
  if p_step = 'iniciar' then
    update public.assessments set status = 'em_revisao', token_hash = null, token_expires_at = null
     where id = p_assessment and status = 'respondido';
  elsif p_step = 'concluir' then
    update public.assessments set status = 'concluido', closed_at = now()
     where id = p_assessment and status = 'em_revisao';
  elsif p_step = 'devolver' then
    -- Back to the vendor (needs a new link via send_assessment).
    update public.assessments set status = 'em_andamento', submitted_at = null
     where id = p_assessment and status in ('respondido', 'em_revisao');
  else
    raise exception 'Passo de revisão inválido';
  end if;
  if not found then
    raise exception 'Esta avaliação não está no status certo para este passo';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Vendor portal (anon): every call checks the token
-- ---------------------------------------------------------------------
create or replace function public.portal_assessment(p_token text)
returns public.assessments
language sql
stable
security definer
set search_path = ''
as $$
  select a.* from public.assessments a
  where p_token ~ '^[0-9a-f]{64}$'
    and a.token_hash = sha256(convert_to(p_token, 'UTF8'))
    and a.token_expires_at > now()
    and a.status in ('enviado', 'em_andamento', 'respondido');
$$;

revoke all on function public.portal_assessment(text) from public, anon, authenticated;

create or replace function public.portal_open(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype;
begin
  v_a := public.portal_assessment(p_token);
  if v_a.id is null then
    return null; -- same answer for wrong, expired or revoked links
  end if;
  if v_a.first_opened_at is null then
    update public.assessments set first_opened_at = now() where id = v_a.id;
  end if;
  return jsonb_build_object(
    'vendor', (select name from public.vendors where id = v_a.vendor_id),
    'questionnaire', (select name from public.questionnaires where id = v_a.questionnaire_id),
    'contact_name', v_a.contact_name,
    'due_date', v_a.due_date,
    'status', v_a.status,
    'is_demo', v_a.is_demo,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', i.position, 'domain', i.domain, 'question', i.question,
                 'evidence_hint', i.evidence_hint) order by i.position), '[]'::jsonb)
              from public.questionnaire_items i where i.questionnaire_id = v_a.questionnaire_id),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', x.position, 'answer', x.answer, 'comment', x.comment,
                 'evidence_note', x.evidence_note, 'na_justification', x.na_justification)), '[]'::jsonb)
              from public.assessment_answers x where x.assessment_id = v_a.id)
  );
end;
$$;

create or replace function public.portal_save(p_token text, p_position int, p_answer text, p_comment text,
                                              p_evidence text, p_na text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype;
begin
  v_a := public.portal_assessment(p_token);
  if v_a.id is null then
    raise exception 'Link inválido, vencido ou revogado';
  end if;
  if v_a.status = 'respondido' then
    raise exception 'Questionário já enviado: fale com o analista para reabrir';
  end if;
  if not exists (select 1 from public.questionnaire_items
                 where questionnaire_id = v_a.questionnaire_id and position = p_position) then
    raise exception 'Pergunta inexistente';
  end if;

  insert into public.assessment_answers (assessment_id, position, answer, comment, evidence_note, na_justification)
  values (v_a.id, p_position, p_answer, nullif(trim(p_comment), ''), nullif(trim(p_evidence), ''), nullif(trim(p_na), ''))
  on conflict (assessment_id, position) do update
    set answer = excluded.answer, comment = excluded.comment, evidence_note = excluded.evidence_note,
        na_justification = excluded.na_justification, updated_at = now();

  update public.assessments
     set status = 'em_andamento', last_activity_at = now(), first_opened_at = coalesce(first_opened_at, now())
   where id = v_a.id;
end;
$$;

create or replace function public.portal_submit(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype;
  v_missing int;
  v_bad int;
begin
  v_a := public.portal_assessment(p_token);
  if v_a.id is null then
    raise exception 'Link inválido, vencido ou revogado';
  end if;
  if v_a.status = 'respondido' then
    raise exception 'Questionário já enviado';
  end if;
  select count(*) into v_missing
  from public.questionnaire_items i
  left join public.assessment_answers x on x.assessment_id = v_a.id and x.position = i.position
  where i.questionnaire_id = v_a.questionnaire_id and x.position is null;
  if v_missing > 0 then
    raise exception 'Faltam % pergunta(s) sem resposta', v_missing;
  end if;
  select count(*) into v_bad
  from public.assessment_answers x
  where x.assessment_id = v_a.id
    and ((x.answer in ('sim', 'parcial') and coalesce(char_length(x.evidence_note), 0) < 5)
      or (x.answer = 'na' and coalesce(char_length(x.na_justification), 0) < 10));
  if v_bad > 0 then
    raise exception '% resposta(s) sem evidência (Sim/Parcial) ou sem justificativa (N/A)', v_bad;
  end if;
  update public.assessments
     set status = 'respondido', submitted_at = now(), last_activity_at = now()
   where id = v_a.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Demo purge also removes demo assessments (cascade from vendors);
--    RLS and grants
-- ---------------------------------------------------------------------
alter table public.assessments        enable row level security;
alter table public.assessment_answers enable row level security;
alter table public.assessments        force row level security;
alter table public.assessment_answers force row level security;

create policy assessments_select_member on public.assessments
  for select to authenticated using ((select public.is_member()));
create policy assessments_insert_staff on public.assessments
  for insert to authenticated with check ((select public.is_staff()));
create policy answers_select_member on public.assessment_answers
  for select to authenticated using ((select public.is_member()));

revoke all on public.assessments, public.assessment_answers from anon, authenticated;
-- token_hash is never readable from the app.
grant select (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, token_expires_at,
              link_version, sent_at, first_opened_at, last_activity_at, submitted_at, closed_at, status_reason,
              is_demo, created_by, created_at, updated_at)
  on public.assessments to authenticated;
grant insert (questionnaire_id, vendor_id, contact_name, contact_email, due_date) on public.assessments to authenticated;
grant select on public.assessment_answers to authenticated;

revoke all on function public.send_assessment(uuid) from public, anon;
revoke all on function public.extend_assessment(uuid, date, text) from public, anon;
revoke all on function public.cancel_assessment(uuid, text) from public, anon;
revoke all on function public.review_assessment(uuid, text) from public, anon;
grant execute on function public.send_assessment(uuid) to authenticated;
grant execute on function public.extend_assessment(uuid, date, text) to authenticated;
grant execute on function public.cancel_assessment(uuid, text) to authenticated;
grant execute on function public.review_assessment(uuid, text) to authenticated;

revoke all on function public.portal_open(text) from public;
revoke all on function public.portal_save(text, int, text, text, text, text) from public;
revoke all on function public.portal_submit(text) from public;
grant execute on function public.portal_open(text) to anon, authenticated;
grant execute on function public.portal_save(text, int, text, text, text, text) to anon, authenticated;
grant execute on function public.portal_submit(text) to anon, authenticated;

commit;
