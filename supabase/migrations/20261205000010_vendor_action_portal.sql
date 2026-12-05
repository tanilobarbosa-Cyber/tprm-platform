-- =====================================================================
-- TPRM Platform - Migration 010: action plan in the vendor portal
--
--   Market pattern (ServiceNow VRM, Prevalent): remediation tasks are
--   assigned to the third party, who answers with evidence in a portal;
--   the analyst validates.
--
--   * remediation_actions.visible_to_vendor: only these appear in the
--     portal (default: true when the owner is the vendor). Analysts can
--     hide or show any action.
--   * vendor_action_links: one magic link per vendor (only the SHA-256 of
--     the token is stored; a new link revokes the previous one; valid for
--     30 days; the analyst can revoke it).
--   * portal_actions_open / portal_action_submit (anon, token checked on
--     every call): the vendor sees ONLY title, due date, status and the
--     analyst's return note of visible actions, and sends evidence. Never
--     findings descriptions, risks, scores or internal names.
--   * The audit trail records portal changes as "fornecedor_portal".
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 009.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Visibility and source of the evidence
-- ---------------------------------------------------------------------
alter table public.remediation_actions
  add column visible_to_vendor boolean not null default false,
  add column submitted_via     text check (submitted_via in ('app', 'portal'));

update public.remediation_actions set visible_to_vendor = true where owner_party = 'fornecedor';

create or replace function public.remediation_actions_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.visible_to_vendor := (new.owner_party = 'fornecedor');
  elsif new.visible_to_vendor is distinct from old.visible_to_vendor
        and auth.uid() is not null and not public.is_staff() then
    raise exception 'Só analista ou admin muda o que o fornecedor vê';
  end if;
  if new.status = 'aguardando_validacao' and (tg_op = 'INSERT' or old.status <> 'aguardando_validacao') then
    new.submitted_via := case when coalesce(current_setting('app.portal', true), 'off') = 'on' then 'portal' else 'app' end;
  elsif tg_op = 'UPDATE' then
    new.submitted_via := old.submitted_via;
  end if;
  return new;
end;
$$;

revoke all on function public.remediation_actions_visibility() from public, anon, authenticated;

-- "v" runs after "remediation_actions_guard" (alphabetical order).
create trigger remediation_actions_visibility
  before insert or update on public.remediation_actions
  for each row execute function public.remediation_actions_visibility();

grant update (visible_to_vendor) on public.remediation_actions to authenticated;

-- Audit with the portal identity (same idea as assessment_answers in 006).
create or replace function public.remediation_actions_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(),
          coalesce(public.app_role(),
                   case when coalesce(current_setting('app.portal', true), 'off') = 'on' then 'fornecedor_portal' end,
                   current_user::text),
          tg_op, 'remediation_actions', coalesce(new.id, old.id)::text,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end;
$$;

revoke all on function public.remediation_actions_audit() from public, anon, authenticated;

drop trigger if exists remediation_actions_audit on public.remediation_actions;
create trigger remediation_actions_audit
  after insert or update or delete on public.remediation_actions
  for each row execute function public.remediation_actions_audit();

-- ---------------------------------------------------------------------
-- 2. vendor_action_links: one active magic link per vendor
-- ---------------------------------------------------------------------
create table public.vendor_action_links (
  id           uuid primary key default gen_random_uuid(),
  vendor_id    uuid not null references public.vendors (id) on delete cascade,
  token_hash   bytea not null,
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  last_used_at timestamptz,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now()
);

create unique index vendor_action_links_token_idx on public.vendor_action_links (token_hash);
create unique index vendor_action_links_one_active on public.vendor_action_links (vendor_id) where revoked_at is null;

create trigger vendor_action_links_audit
  after insert or update or delete on public.vendor_action_links
  for each row execute function public.audit_row_change();

alter table public.vendor_action_links enable row level security;
alter table public.vendor_action_links force row level security;

create policy vendor_action_links_select_staff on public.vendor_action_links
  for select to authenticated using ((select public.is_staff()));

revoke all on public.vendor_action_links from anon, authenticated;
-- token_hash is never readable from the app.
grant select (id, vendor_id, expires_at, revoked_at, last_used_at, created_by, created_at)
  on public.vendor_action_links to authenticated;

create or replace function public.send_action_link(p_vendor uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin gera o link do plano de ação';
  end if;
  if not exists (select 1 from public.remediation_actions
                 where vendor_id = p_vendor and visible_to_vendor and status in ('aberta', 'em_andamento')) then
    raise exception 'Nenhuma ação aberta visível ao fornecedor';
  end if;
  update public.vendor_action_links set revoked_at = now() where vendor_id = p_vendor and revoked_at is null;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.vendor_action_links (vendor_id, token_hash, expires_at)
  values (p_vendor, sha256(convert_to(v_token, 'UTF8')), now() + interval '30 days');
  return v_token;
end;
$$;

create or replace function public.revoke_action_link(p_vendor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin revoga o link';
  end if;
  update public.vendor_action_links set revoked_at = now() where vendor_id = p_vendor and revoked_at is null;
end;
$$;

revoke all on function public.send_action_link(uuid) from public, anon;
revoke all on function public.revoke_action_link(uuid) from public, anon;
grant execute on function public.send_action_link(uuid) to authenticated;
grant execute on function public.revoke_action_link(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Portal (anon): every call checks the token
-- ---------------------------------------------------------------------
create or replace function public.portal_action_vendor(p_token text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.vendor_id from public.vendor_action_links l
  where p_token ~ '^[0-9a-f]{64}$'
    and l.token_hash = sha256(convert_to(p_token, 'UTF8'))
    and l.revoked_at is null
    and l.expires_at > now();
$$;

revoke all on function public.portal_action_vendor(text) from public, anon, authenticated;

create or replace function public.portal_actions_open(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor uuid := public.portal_action_vendor(p_token);
begin
  if v_vendor is null then
    return null; -- same answer for wrong, expired or revoked links
  end if;
  update public.vendor_action_links set last_used_at = now()
   where token_hash = sha256(convert_to(p_token, 'UTF8'));
  return jsonb_build_object(
    'vendor', (select name from public.vendors where id = v_vendor),
    'is_demo', (select is_demo from public.vendors where id = v_vendor),
    'actions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'title', a.title, 'due_date', a.due_date, 'status', a.status,
               'evidence_note', a.evidence_note,
               -- the return note only while the action is back with the vendor
               'return_note', case when a.status = 'em_andamento' then a.validation_note end)
             order by a.due_date)
      from public.remediation_actions a
      where a.vendor_id = v_vendor and a.visible_to_vendor and a.status <> 'cancelada'), '[]'::jsonb));
end;
$$;

create or replace function public.portal_action_submit(p_token text, p_action uuid, p_evidence text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor uuid := public.portal_action_vendor(p_token);
begin
  if v_vendor is null then
    raise exception 'Link inválido ou expirado';
  end if;
  if coalesce(char_length(btrim(p_evidence)), 0) < 10 or char_length(p_evidence) > 2000 then
    raise exception 'Descreva a evidência (entre 10 e 2000 caracteres)';
  end if;
  perform set_config('app.portal', 'on', true);
  update public.remediation_actions
     set status = 'aguardando_validacao', evidence_note = btrim(p_evidence),
         submitted_by = null, submitted_at = now()
   where id = p_action and vendor_id = v_vendor and visible_to_vendor
     and status in ('aberta', 'em_andamento');
  if not found then
    perform set_config('app.portal', 'off', true);
    raise exception 'Ação inexistente ou já enviada';
  end if;
  perform set_config('app.portal', 'off', true);
end;
$$;

revoke all on function public.portal_actions_open(text) from public;
revoke all on function public.portal_action_submit(text, uuid, text) from public;
grant execute on function public.portal_actions_open(text) to anon, authenticated;
grant execute on function public.portal_action_submit(text, uuid, text) to anon, authenticated;

commit;
