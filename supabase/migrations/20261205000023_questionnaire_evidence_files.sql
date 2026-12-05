-- =====================================================================
-- TPRM Platform - Migration 023: questionnaire answered inside the logged
-- vendor portal, with FILE evidence for every "Sim" or "Parcial"
--
--   Market pattern (OneTrust, Prevalent, Whistic): a "yes" without an
--   attached artifact is only a declaration. From now on each Sim/Parcial
--   answer needs at least one file before the questionnaire can be sent.
--
--   * Same private bucket "evidencias" (5 MB, PDF/PNG/JPG, migration 015).
--     Path: q/<assessment_id>/<position>/<random uuid>.<ext>. The original
--     name is only metadata.
--   * Upload only by an active portal contact of the assessment's vendor,
--     while the assessment is "enviado" or "em_andamento" and in time;
--     max 3 files per question. No UPDATE/DELETE policy: files are
--     immutable once uploaded; registered files are immutable and audited.
--   * register_answer_evidence(): the app server downloads the file, checks
--     the real type (magic bytes), computes SHA-256, then registers it.
--   * vendor_assessment_open/save/submit: the questionnaire with the
--     contact's own session (no link token in the URL). The anonymous link
--     (/portal/<token>) still opens and saves, but cannot attach files, so
--     a questionnaire with Sim/Parcial is only sent from the logged portal.
--   * evidence_file_path() and can_read_evidence() now also cover these
--     files: analyst downloads with a 60-second signed link.
--
--   Residual risk, PENDING the owner's decision (not accepted yet): no
--   antivirus scan of uploaded files on the free plan. Mitigated
--   by type allow-list checked by content, 5 MB cap, private bucket and
--   download forced as attachment (never rendered inline by the app).
--   Residual: an uploaded but unregistered file stays in the bucket,
--   unreachable from the app (manual cleanup in Storage).
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 022.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Registered answer evidence files (immutable, audited)
-- ---------------------------------------------------------------------
create table public.answer_evidence_files (
  id             uuid primary key default gen_random_uuid(),
  assessment_id  uuid not null references public.assessments (id) on delete restrict,
  position       int  not null check (position between 1 and 999),
  vendor_id      uuid not null references public.vendors (id) on delete restrict,
  object_path    text not null unique,
  file_name      text not null check (char_length(file_name) between 1 and 200),
  mime           text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg')),
  size_bytes     integer not null check (size_bytes between 1 and 5242880),
  sha256         text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by    uuid not null,
  created_at     timestamptz not null default now()
);

create index answer_evidence_files_assessment_idx on public.answer_evidence_files (assessment_id, position);

create trigger answer_evidence_files_immutable
  before update or delete on public.answer_evidence_files
  for each row execute function public.evidence_files_immutable();

create trigger answer_evidence_files_audit
  after insert on public.answer_evidence_files
  for each row execute function public.audit_row_change();

alter table public.answer_evidence_files enable row level security;
alter table public.answer_evidence_files force row level security;

create policy answer_evidence_files_select_member on public.answer_evidence_files
  for select to authenticated using ((select public.is_member()));

revoke all on public.answer_evidence_files from anon, authenticated;
grant select on public.answer_evidence_files to authenticated;

-- ---------------------------------------------------------------------
-- 2. Path parsing and access rules
-- ---------------------------------------------------------------------
-- q/<assessment uuid>/<position>/<uuid>.<ext> -> (assessment, position)
create or replace function public.answer_evidence_path(p_path text, out q_assessment uuid, out q_position int)
language sql
immutable
set search_path = ''
as $$
  select split_part(p_path, '/', 2)::uuid, split_part(p_path, '/', 3)::int
  where p_path ~ '^q/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[1-9][0-9]{0,2}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg)$';
$$;

-- Assessment the signed-in contact may answer right now (or null).
create or replace function public.contact_open_assessment(p_assessment uuid)
returns public.assessments
language sql
stable
security definer
set search_path = ''
as $$
  select a.* from public.assessments a
  where a.id = p_assessment
    and a.vendor_id = (public.current_vendor_contact()).vendor_id
    and a.status in ('enviado', 'em_andamento')
    and a.due_date >= current_date;
$$;

revoke all on function public.answer_evidence_path(text) from public, anon;
revoke all on function public.contact_open_assessment(uuid) from public, anon, authenticated;
grant execute on function public.answer_evidence_path(text) to authenticated;

-- Upload: action evidence (migration 015) OR answer evidence (this one).
create or replace function public.can_upload_evidence(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_action uuid := public.evidence_path_action(p_path);
  v_q      record;
  v_a      public.assessments%rowtype;
  v_c      public.vendor_contacts%rowtype;
begin
  v_c := public.current_vendor_contact();
  if v_c.id is null then
    return false;
  end if;
  if v_action is not null then
    return exists (
             select 1 from public.remediation_actions a
             where a.id = v_action and a.vendor_id = v_c.vendor_id and a.visible_to_vendor
               and a.status in ('aberta', 'em_andamento'))
       and (select count(*) from storage.objects o
             where o.bucket_id = 'evidencias' and o.name like v_action::text || '/%') < 5;
  end if;
  select * into v_q from public.answer_evidence_path(p_path);
  if v_q.q_assessment is null then
    return false;
  end if;
  v_a := public.contact_open_assessment(v_q.q_assessment);
  return v_a.id is not null
     and exists (select 1 from public.questionnaire_items i
                 where i.questionnaire_id = v_a.questionnaire_id and i.position = v_q.q_position)
     and (select count(*) from storage.objects o
           where o.bucket_id = 'evidencias'
             and o.name like 'q/' || v_a.id::text || '/' || v_q.q_position::text || '/%') < 3;
end;
$$;

-- Read: any internal member, or a contact of the owning vendor.
create or replace function public.can_read_evidence(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_action uuid := public.evidence_path_action(p_path);
  v_q      record;
  v_c      public.vendor_contacts%rowtype;
begin
  select * into v_q from public.answer_evidence_path(p_path);
  if v_action is null and v_q.q_assessment is null then
    return false;
  end if;
  if public.is_member() then
    return true;
  end if;
  v_c := public.current_vendor_contact();
  if v_c.id is null then
    return false;
  end if;
  if v_action is not null then
    return exists (
      select 1 from public.remediation_actions a
      where a.id = v_action and a.vendor_id = v_c.vendor_id and a.visible_to_vendor);
  end if;
  return exists (select 1 from public.assessments a where a.id = v_q.q_assessment and a.vendor_id = v_c.vendor_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Register an uploaded answer file (after the server checked it)
-- ---------------------------------------------------------------------
create or replace function public.register_answer_evidence(p_path text, p_name text, p_sha256 text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_q   record;
  v_a   public.assessments%rowtype;
  v_obj record;
  v_id  uuid;
begin
  select * into v_q from public.answer_evidence_path(p_path);
  if v_uid is null or v_q.q_assessment is null then
    raise exception 'Envio de evidência inválido';
  end if;
  v_a := public.contact_open_assessment(v_q.q_assessment);
  if v_a.id is null then
    raise exception 'Questionário indisponível (enviado, vencido ou em revisão)';
  end if;
  if not exists (select 1 from public.questionnaire_items i
                 where i.questionnaire_id = v_a.questionnaire_id and i.position = v_q.q_position) then
    raise exception 'Pergunta inexistente';
  end if;
  select o.metadata ->> 'mimetype' as mime, (o.metadata ->> 'size')::bigint as size,
         coalesce(o.owner_id, o.owner::text) as owner
    into v_obj
    from storage.objects o
   where o.bucket_id = 'evidencias' and o.name = p_path;
  if v_obj.owner is distinct from v_uid::text then
    raise exception 'Envio de evidência inválido';
  end if;
  if v_obj.mime not in ('application/pdf', 'image/png', 'image/jpeg') or v_obj.size not between 1 and 5242880 then
    raise exception 'Arquivo de evidência fora do padrão (PDF, PNG ou JPG até 5 MB)';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Envio de evidência inválido';
  end if;
  insert into public.answer_evidence_files (assessment_id, position, vendor_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by)
  values (v_a.id, v_q.q_position, v_a.vendor_id, p_path,
          left(coalesce(nullif(btrim(regexp_replace(p_name, '[[:cntrl:]/\\]', '', 'g')), ''), 'evidencia'), 200),
          v_obj.mime, v_obj.size, p_sha256, v_uid)
  returning id into v_id;
  update public.assessments set last_activity_at = now() where id = v_a.id;
  return v_id;
end;
$$;

revoke all on function public.register_answer_evidence(text, text, text) from public, anon;
grant execute on function public.register_answer_evidence(text, text, text) to authenticated;

-- Download path for either kind of evidence, only if the caller may read it.
create or replace function public.evidence_file_path(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_path text;
  v_name text;
begin
  select object_path, file_name into v_path, v_name from public.evidence_files where id = p_id;
  if v_path is null then
    select object_path, file_name into v_path, v_name from public.answer_evidence_files where id = p_id;
  end if;
  if v_path is null or not public.can_read_evidence(v_path) then
    return null;
  end if;
  return jsonb_build_object('path', v_path, 'name', v_name);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Shared rule: what still blocks sending
-- ---------------------------------------------------------------------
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
  select count(*) into v_bad
  from public.assessment_answers x
  where x.assessment_id = v_a.id
    and ((x.answer in ('sim', 'parcial') and coalesce(char_length(x.evidence_note), 0) < 5)
      or (x.answer = 'na' and coalesce(char_length(x.na_justification), 0) < 10));
  if v_bad > 0 then
    raise exception '% resposta(s) sem evidência (Sim/Parcial) ou sem justificativa (N/A)', v_bad;
  end if;
  select count(*) into v_nofile
  from public.assessment_answers x
  where x.assessment_id = v_a.id and x.answer in ('sim', 'parcial')
    and not exists (select 1 from public.answer_evidence_files f
                    where f.assessment_id = x.assessment_id and f.position = x.position);
  if v_nofile > 0 then
    raise exception '% resposta(s) Sim/Parcial sem arquivo anexado: entre no Portal do fornecedor para anexar', v_nofile;
  end if;
end;
$$;

revoke all on function public.assessment_submit_check(uuid) from public, anon, authenticated;

-- Anonymous link: same checks, now including the file rule.
create or replace function public.portal_submit(p_token text)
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
    raise exception 'Questionário já enviado';
  end if;
  perform public.assessment_submit_check(v_a.id);
  update public.assessments
     set status = 'respondido', submitted_at = now(), last_activity_at = now()
   where id = v_a.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Questionnaire with the contact's own session
-- ---------------------------------------------------------------------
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
                 'evidence_hint', i.evidence_hint) order by i.position), '[]'::jsonb)
              from public.questionnaire_items i where i.questionnaire_id = v_a.questionnaire_id),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                 'position', x.position, 'answer', x.answer, 'comment', x.comment,
                 'evidence_note', x.evidence_note, 'na_justification', x.na_justification)), '[]'::jsonb)
              from public.assessment_answers x where x.assessment_id = v_a.id),
    'files', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', f.id, 'position', f.position, 'file_name', f.file_name, 'size_bytes', f.size_bytes,
                 'sha256', f.sha256, 'created_at', f.created_at) order by f.created_at), '[]'::jsonb)
              from public.answer_evidence_files f where f.assessment_id = v_a.id)
  );
end;
$$;

create or replace function public.vendor_assessment_save(p_assessment uuid, p_position int, p_answer text,
                                                         p_comment text, p_evidence text, p_na text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype;
begin
  if (public.current_vendor_contact()).id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  v_a := public.contact_open_assessment(p_assessment);
  if v_a.id is null then
    raise exception 'Questionário indisponível (enviado, vencido ou em revisão)';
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

create or replace function public.vendor_assessment_submit(p_assessment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype;
begin
  if (public.current_vendor_contact()).id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  v_a := public.contact_open_assessment(p_assessment);
  if v_a.id is null then
    raise exception 'Questionário indisponível (enviado, vencido ou em revisão)';
  end if;
  perform public.assessment_submit_check(v_a.id);
  update public.assessments
     set status = 'respondido', submitted_at = now(), last_activity_at = now()
   where id = v_a.id;
end;
$$;

revoke all on function public.vendor_assessment_open(uuid) from public, anon;
revoke all on function public.vendor_assessment_save(uuid, int, text, text, text, text) from public, anon;
revoke all on function public.vendor_assessment_submit(uuid) from public, anon;
grant execute on function public.vendor_assessment_open(uuid) to authenticated;
grant execute on function public.vendor_assessment_save(uuid, int, text, text, text, text) to authenticated;
grant execute on function public.vendor_assessment_submit(uuid) to authenticated;

commit;
