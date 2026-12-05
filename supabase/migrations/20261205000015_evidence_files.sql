-- =====================================================================
-- TPRM Platform - Migration 015: evidence files (upload in the vendor portal)
--
--   Market pattern (OneTrust, ServiceNow VRM, Prevalent): the third party
--   attaches the proof of the fix to the remediation action; the analyst
--   downloads it and validates or returns it.
--
--   * Bucket "evidencias": PRIVATE, 5 MB per file, PDF/PNG/JPG only.
--     Path: <action_id>/<random uuid>.<ext>. The original name is only
--     metadata (never part of the path).
--   * The vendor contact uploads with its own session (no service key).
--     Storage policies: upload only to a visible, open action of the
--     contact's own vendor, max 5 files per action. Nobody updates or
--     deletes a file (no policy = denied): evidence is immutable.
--   * register_evidence_file(): the app server downloads the uploaded file,
--     checks its real type (magic bytes) and computes SHA-256, then
--     registers it here. Registered = visible to the analyst.
--   * evidence_comment: optional note from the vendor on the submission.
--   * Download: evidence_file_path() checks access; the app makes a signed
--     URL valid for 60 seconds that forces download (no inline rendering).
--   * Everything audited (audit_log), including who uploaded and the hash.
--
--   Residual risk: a file uploaded but not registered (e.g. type check
--   failed) stays in the bucket, unreachable from the app. Cleanup is a
--   manual admin task in Storage.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 014.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Private bucket with size and type limits enforced by Storage
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencias', 'evidencias', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880,
      allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg'];

-- ---------------------------------------------------------------------
-- 2. Optional vendor note on the submission
-- ---------------------------------------------------------------------
alter table public.remediation_actions
  add column evidence_comment text check (evidence_comment is null or char_length(evidence_comment) <= 1000);

-- ---------------------------------------------------------------------
-- 3. Registered evidence files (immutable)
-- ---------------------------------------------------------------------
create table public.evidence_files (
  id            uuid primary key default gen_random_uuid(),
  action_id     uuid not null references public.remediation_actions (id) on delete restrict,
  vendor_id     uuid not null references public.vendors (id) on delete restrict,
  object_path   text not null unique,
  file_name     text not null check (char_length(file_name) between 1 and 200),
  mime          text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg')),
  size_bytes    integer not null check (size_bytes between 1 and 5242880),
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by   uuid not null,
  uploaded_via  text not null check (uploaded_via in ('portal', 'app')),
  created_at    timestamptz not null default now()
);

create index evidence_files_action_idx on public.evidence_files (action_id);
create index evidence_files_vendor_idx on public.evidence_files (vendor_id);

create or replace function public.evidence_files_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Evidência registrada não pode ser alterada nem apagada';
end;
$$;

revoke all on function public.evidence_files_immutable() from public, anon, authenticated;

create trigger evidence_files_immutable
  before update or delete on public.evidence_files
  for each row execute function public.evidence_files_immutable();

create trigger evidence_files_audit
  after insert on public.evidence_files
  for each row execute function public.audit_row_change();

alter table public.evidence_files enable row level security;
alter table public.evidence_files force row level security;

-- Staff reads directly; vendors read through vendor_evidence_files().
create policy evidence_files_select_member on public.evidence_files
  for select to authenticated using ((select public.is_member()));

revoke all on public.evidence_files from anon, authenticated;
grant select on public.evidence_files to authenticated;

-- ---------------------------------------------------------------------
-- 4. Access rules (used by Storage policies and by the RPCs)
-- ---------------------------------------------------------------------
-- The action id is the first folder of the object path.
create or replace function public.evidence_path_action(p_path text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg)$'
    then split_part(p_path, '/', 1)::uuid
  end;
$$;

-- Vendor contact may upload: own vendor, action visible and waiting for
-- evidence, fewer than 5 files already in the folder.
create or replace function public.can_upload_evidence(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_action uuid := public.evidence_path_action(p_path);
  v_c      public.vendor_contacts%rowtype;
begin
  if v_action is null then
    return false;
  end if;
  v_c := public.current_vendor_contact();
  if v_c.id is null then
    return false;
  end if;
  return exists (
           select 1 from public.remediation_actions a
           where a.id = v_action and a.vendor_id = v_c.vendor_id and a.visible_to_vendor
             and a.status in ('aberta', 'em_andamento'))
     and (select count(*) from storage.objects o
           where o.bucket_id = 'evidencias' and o.name like v_action::text || '/%') < 5;
end;
$$;

-- Read: any internal member, or the contact of the action's vendor.
create or replace function public.can_read_evidence(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_action uuid := public.evidence_path_action(p_path);
  v_c      public.vendor_contacts%rowtype;
begin
  if v_action is null then
    return false;
  end if;
  if public.is_member() then
    return true;
  end if;
  v_c := public.current_vendor_contact();
  return v_c.id is not null and exists (
    select 1 from public.remediation_actions a
    where a.id = v_action and a.vendor_id = v_c.vendor_id and a.visible_to_vendor);
end;
$$;

revoke all on function public.evidence_path_action(text) from public, anon;
revoke all on function public.can_upload_evidence(text) from public, anon;
revoke all on function public.can_read_evidence(text) from public, anon;
grant execute on function public.evidence_path_action(text) to authenticated;
grant execute on function public.can_upload_evidence(text) to authenticated;
grant execute on function public.can_read_evidence(text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Storage policies (bucket "evidencias" only). No UPDATE / DELETE
--    policy: files cannot be replaced or removed by any app user.
-- ---------------------------------------------------------------------
create policy evidencias_insert_vendor on storage.objects
  for insert to authenticated
  with check (bucket_id = 'evidencias' and (select public.can_upload_evidence(name)));

create policy evidencias_select on storage.objects
  for select to authenticated
  using (bucket_id = 'evidencias' and (select public.can_read_evidence(name)));

-- ---------------------------------------------------------------------
-- 6. Register an uploaded file (called by the app server after it checked
--    the real file type and computed the SHA-256 with the user's session)
-- ---------------------------------------------------------------------
create or replace function public.register_evidence_file(p_path text, p_name text, p_sha256 text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_action uuid := public.evidence_path_action(p_path);
  v_c      public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_obj    record;
  v_vendor uuid;
  v_id     uuid;
begin
  if v_uid is null or v_c.id is null or v_action is null then
    raise exception 'Envio de evidência inválido';
  end if;
  select a.vendor_id into v_vendor from public.remediation_actions a
   where a.id = v_action and a.vendor_id = v_c.vendor_id and a.visible_to_vendor
     and a.status in ('aberta', 'em_andamento');
  if v_vendor is null then
    raise exception 'Ação inexistente ou já enviada';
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
  if p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Envio de evidência inválido';
  end if;
  insert into public.evidence_files (action_id, vendor_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by, uploaded_via)
  values (v_action, v_vendor, p_path,
          left(coalesce(nullif(btrim(regexp_replace(p_name, '[[:cntrl:]/\\]', '', 'g')), ''), 'evidencia'), 200),
          v_obj.mime, v_obj.size, p_sha256, v_uid, 'portal')
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.register_evidence_file(text, text, text) from public, anon;
grant execute on function public.register_evidence_file(text, text, text) to authenticated;

-- Files the signed-in vendor contact sent (for the portal list).
create or replace function public.vendor_evidence_files()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
begin
  if v_c.id is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'action_id', f.action_id, 'file_name', f.file_name,
                                        'size_bytes', f.size_bytes, 'sha256', f.sha256, 'created_at', f.created_at)
                     order by f.created_at)
    from public.evidence_files f
    join public.remediation_actions a on a.id = f.action_id
    where f.vendor_id = v_c.vendor_id and a.visible_to_vendor), '[]'::jsonb);
end;
$$;

-- Path for a download link, only if the caller may read it.
create or replace function public.evidence_file_path(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f public.evidence_files%rowtype;
begin
  select * into v_f from public.evidence_files where id = p_id;
  if v_f.id is null or not public.can_read_evidence(v_f.object_path) then
    return null;
  end if;
  return jsonb_build_object('path', v_f.object_path, 'name', v_f.file_name);
end;
$$;

revoke all on function public.vendor_evidence_files() from public, anon;
revoke all on function public.evidence_file_path(uuid) from public, anon;
grant execute on function public.vendor_evidence_files() to authenticated;
grant execute on function public.evidence_file_path(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Submission with optional note (replaces the 2-argument version)
-- ---------------------------------------------------------------------
create or replace function public.vendor_action_submit(p_action uuid, p_evidence text, p_comment text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.vendor_contacts%rowtype := public.current_vendor_contact();
begin
  if v_c.id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  if coalesce(char_length(btrim(p_evidence)), 0) < 10 or char_length(p_evidence) > 2000 then
    raise exception 'Descreva a evidência (entre 10 e 2000 caracteres)';
  end if;
  if char_length(coalesce(p_comment, '')) > 1000 then
    raise exception 'Observação muito longa (máximo 1000 caracteres)';
  end if;
  perform set_config('app.portal', 'on', true);
  update public.remediation_actions
     set status = 'aguardando_validacao', evidence_note = btrim(p_evidence),
         evidence_comment = nullif(btrim(coalesce(p_comment, '')), '')
   where id = p_action and vendor_id = v_c.vendor_id and visible_to_vendor
     and status in ('aberta', 'em_andamento');
  if not found then
    perform set_config('app.portal', 'off', true);
    raise exception 'Ação inexistente ou já enviada';
  end if;
  perform set_config('app.portal', 'off', true);
end;
$$;

revoke all on function public.vendor_action_submit(uuid, text, text) from public, anon;
grant execute on function public.vendor_action_submit(uuid, text, text) to authenticated;

commit;
