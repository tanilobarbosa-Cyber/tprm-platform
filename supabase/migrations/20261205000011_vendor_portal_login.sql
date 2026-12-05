-- =====================================================================
-- TPRM Platform - Migration 011: vendor portal with login
--
--   Market pattern (ServiceNow VRM, OneTrust, Prevalent): each third party
--   has named contacts who sign in to a portal and see a to-do list
--   (questionnaires, remediation actions, evidence status) for THEIR
--   company only.
--
--   * vendor_contacts: people of a vendor allowed in the portal. Staff add
--     and deactivate them; deactivating cuts access on the next request.
--   * Sign-in: one-time code sent to the e-mail (Supabase Auth OTP). On the
--     first sign-in, vendor_session() links the verified e-mail to the
--     contact. A staff user can never be a vendor contact (separation).
--   * The vendor has NO direct table access. Everything goes through
--     security definer functions that filter by the contact's vendor_id:
--     vendor_session, vendor_dashboard, vendor_action_submit,
--     vendor_open_assessment (new questionnaire link for that vendor only).
--   * Portal changes are audited as "fornecedor_portal" with the user id.
--
--   Accepted risk: e-mail sign-ups must stay enabled for the first login,
--   so anyone can create an EMPTY auth account. It has no profile and no
--   contact, so RLS and these functions give it nothing.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 010.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. vendor_contacts
-- ---------------------------------------------------------------------
create table public.vendor_contacts (
  id              uuid primary key default gen_random_uuid(),
  vendor_id       uuid not null references public.vendors (id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 120),
  email           text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  user_id         uuid unique references auth.users (id) on delete set null,
  active          boolean not null default true,
  last_login_at   timestamptz,
  deactivated_at  timestamptz,
  created_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- One active portal identity per e-mail (a person cannot log into two vendors).
create unique index vendor_contacts_email_active on public.vendor_contacts (lower(email)) where active;
create index vendor_contacts_vendor_idx on public.vendor_contacts (vendor_id);

create trigger vendor_contacts_set_updated_at
  before update on public.vendor_contacts
  for each row execute function public.set_updated_at();

create or replace function public.vendor_contacts_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(btrim(new.email));
  if tg_op = 'INSERT' then
    if (select is_demo from public.vendors where id = new.vendor_id) and new.email !~* '@example\.com$' then
      raise exception 'Contato de fornecedor de demonstração só aceita e-mail @example.com';
    end if;
    if exists (select 1 from public.profiles p join auth.users u on u.id = p.user_id where lower(u.email) = new.email) then
      raise exception 'Este e-mail é de um usuário interno; use outro e-mail para o fornecedor';
    end if;
    new.user_id := null;
    new.last_login_at := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
    return new;
  end if;
  -- Identity fields never change; to change the e-mail, deactivate and add again.
  new.vendor_id  := old.vendor_id;
  new.email      := old.email;
  new.user_id    := case when coalesce(current_setting('app.vendor_link', true), 'off') = 'on' then new.user_id else old.user_id end;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if old.active and not new.active then
    new.deactivated_at := now();
  elsif not old.active and new.active then
    raise exception 'Contato desativado não volta; cadastre de novo';
  end if;
  return new;
end;
$$;

revoke all on function public.vendor_contacts_guard() from public, anon, authenticated;

create trigger vendor_contacts_guard
  before insert or update on public.vendor_contacts
  for each row execute function public.vendor_contacts_guard();

create trigger vendor_contacts_audit
  after insert or update or delete on public.vendor_contacts
  for each row execute function public.audit_row_change();

alter table public.vendor_contacts enable row level security;
alter table public.vendor_contacts force row level security;

create policy vendor_contacts_select_member on public.vendor_contacts
  for select to authenticated using ((select public.is_member()));
create policy vendor_contacts_insert_staff on public.vendor_contacts
  for insert to authenticated with check ((select public.is_staff()));
create policy vendor_contacts_update_staff on public.vendor_contacts
  for update to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

revoke all on public.vendor_contacts from anon, authenticated;
grant select on public.vendor_contacts to authenticated;
grant insert (vendor_id, name, email) on public.vendor_contacts to authenticated;
grant update (name, active) on public.vendor_contacts to authenticated;

-- ---------------------------------------------------------------------
-- 2. Session: who is this vendor user? (links on first sign-in)
-- ---------------------------------------------------------------------
create or replace function public.current_vendor_contact()
returns public.vendor_contacts
language sql
stable
security definer
set search_path = ''
as $$
  select c.* from public.vendor_contacts c
  join public.vendors v on v.id = c.vendor_id
  where c.user_id = auth.uid() and c.active and v.status <> 'encerrado'
    and not exists (select 1 from public.profiles p where p.user_id = auth.uid());
$$;

revoke all on function public.current_vendor_contact() from public, anon, authenticated;

create or replace function public.vendor_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_c     public.vendor_contacts%rowtype;
begin
  if v_uid is null or exists (select 1 from public.profiles where user_id = v_uid) then
    return null;
  end if;
  v_c := public.current_vendor_contact();
  if v_c.id is null then
    -- First sign-in: the OTP proved the e-mail; link it to an active contact.
    select lower(email) into v_email from auth.users where id = v_uid and email_confirmed_at is not null;
    if v_email is null then
      return null;
    end if;
    perform set_config('app.vendor_link', 'on', true);
    update public.vendor_contacts set user_id = v_uid
     where lower(email) = v_email and active and user_id is null;
    perform set_config('app.vendor_link', 'off', true);
    v_c := public.current_vendor_contact();
    if v_c.id is null then
      return null;
    end if;
  end if;
  update public.vendor_contacts set last_login_at = now()
   where id = v_c.id and (last_login_at is null or last_login_at < now() - interval '5 minutes');
  return jsonb_build_object(
    'contact', v_c.name,
    'vendor', (select name from public.vendors where id = v_c.vendor_id),
    'is_demo', (select is_demo from public.vendors where id = v_c.vendor_id));
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Dashboard: only the contact's own vendor, only what the vendor may see
-- ---------------------------------------------------------------------
create or replace function public.vendor_dashboard()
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
    return null;
  end if;
  return jsonb_build_object(
    'vendor', (select name from public.vendors where id = v_c.vendor_id),
    'contact', v_c.name,
    'questionnaires', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'name', q.name, 'status', a.status, 'due_date', a.due_date,
               'submitted_at', a.submitted_at,
               'answered', (select count(*) from public.assessment_answers x where x.assessment_id = a.id),
               'total', (select count(*) from public.questionnaire_items i where i.questionnaire_id = a.questionnaire_id))
             order by a.due_date)
      from public.assessments a join public.questionnaires q on q.id = a.questionnaire_id
      where a.vendor_id = v_c.vendor_id and a.status in ('enviado', 'em_andamento', 'respondido', 'em_revisao', 'concluido')), '[]'::jsonb),
    'actions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'title', r.title, 'due_date', r.due_date, 'status', r.status,
               'evidence_note', r.evidence_note, 'submitted_at', r.submitted_at, 'validated_at', r.validated_at,
               'return_note', case when r.status = 'em_andamento' then r.validation_note end)
             order by r.due_date)
      from public.remediation_actions r
      where r.vendor_id = v_c.vendor_id and r.visible_to_vendor and r.status <> 'cancelada'), '[]'::jsonb));
end;
$$;

create or replace function public.vendor_action_submit(p_action uuid, p_evidence text)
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
  perform set_config('app.portal', 'on', true);
  -- auth.uid() is the vendor user: the action guard then requires a staff
  -- validator who is not this person.
  update public.remediation_actions
     set status = 'aguardando_validacao', evidence_note = btrim(p_evidence)
   where id = p_action and vendor_id = v_c.vendor_id and visible_to_vendor
     and status in ('aberta', 'em_andamento');
  if not found then
    perform set_config('app.portal', 'off', true);
    raise exception 'Ação inexistente ou já enviada';
  end if;
  perform set_config('app.portal', 'off', true);
end;
$$;

-- A fresh questionnaire link for the signed-in vendor (same rules as
-- send_assessment: new token, previous one revoked, counted in link_version).
create or replace function public.vendor_open_assessment(p_assessment uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c     public.vendor_contacts%rowtype := public.current_vendor_contact();
  v_token text;
begin
  if v_c.id is null then
    raise exception 'Acesso do fornecedor inválido';
  end if;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.assessments
     set token_hash = sha256(convert_to(v_token, 'UTF8')),
         token_expires_at = (due_date + 1)::timestamptz,
         link_version = link_version + 1
   where id = p_assessment and vendor_id = v_c.vendor_id
     and status in ('enviado', 'em_andamento') and due_date >= current_date;
  if not found then
    raise exception 'Questionário indisponível (enviado, vencido ou em revisão)';
  end if;
  return v_token;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. remediation_actions guard: a vendor user may only submit evidence
--    through vendor_action_submit (app.portal = on); it is not staff.
-- ---------------------------------------------------------------------
-- The 009 guard already blocks non-staff from validating, cancelling or
-- changing owner/title/notes, and the RLS update policy does not match
-- vendor users (they are not members), so direct updates do nothing.

revoke all on function public.vendor_session() from public, anon;
revoke all on function public.vendor_dashboard() from public, anon;
revoke all on function public.vendor_action_submit(uuid, text) from public, anon;
revoke all on function public.vendor_open_assessment(uuid) from public, anon;
grant execute on function public.vendor_session() to authenticated;
grant execute on function public.vendor_dashboard() to authenticated;
grant execute on function public.vendor_action_submit(uuid, text) to authenticated;
grant execute on function public.vendor_open_assessment(uuid) to authenticated;

commit;
