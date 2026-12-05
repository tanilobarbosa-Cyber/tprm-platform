-- =====================================================================
-- TPRM Platform - Migration 020: risk core (minimal "núcleo")
--
--   The third-party risk register becomes the company IT risk register.
--   Modules (TPRM now, privacy and AI governance later) are SOURCES of
--   risks; the register, the 5x5 method, the approval matrix and the
--   audit trail are the same for every source.
--
--   * vendor_risks gains source (tprm, privacidade, ia, vulnerabilidades,
--     acessos, manual) and source_ref (free reference to the origin item)
--   * vendor_id is only mandatory when source = 'tprm'
--   * a risk no longer disappears with its vendor: ON DELETE CASCADE
--     becomes RESTRICT (offboarding ends the vendor, it does not erase it)
--   * risks are never deleted from the app (close them as "encerrado");
--     the only exception is the admin-only demo purge
--   * a risk without a vendor must be created with an owner (no vendor
--     means no business owner to inherit from)
--   * is_demo on the risk itself, so demo risks without a vendor can be
--     shown in the public demo and purged; only the SQL Editor or an
--     admin can mark a vendor-less risk as demo
--   * risk_register: read-only view (security_invoker, so RLS applies)
--     with vendor name and level, used by the /painel/riscos page
--
--   The table keeps its name (vendor_risks) in this migration so the app
--   and migrations 008, 009, 016 and 018 keep working unchanged. A rename
--   to "risks" is a later, cosmetic step.
--
--   Not here (next steps): acceptance validity and expiry (step 3),
--   appetite per category (step 4), candidate queue (with privacy).
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 019.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Source of the risk
-- ---------------------------------------------------------------------
alter table public.vendor_risks
  add column source     text not null default 'tprm'
    check (source in ('tprm', 'privacidade', 'ia', 'vulnerabilidades', 'acessos', 'manual')),
  add column source_ref text check (char_length(source_ref) <= 200),
  add column is_demo    boolean not null default false;

update public.vendor_risks r set is_demo = v.is_demo from public.vendors v where v.id = r.vendor_id;

alter table public.vendor_risks alter column vendor_id drop not null;
alter table public.vendor_risks
  add constraint vendor_risks_tprm_has_vendor check (source <> 'tprm' or vendor_id is not null);

create index vendor_risks_source_idx on public.vendor_risks (source);

-- ---------------------------------------------------------------------
-- 2. A risk does not die with its vendor
-- ---------------------------------------------------------------------
alter table public.vendor_risks drop constraint vendor_risks_vendor_id_fkey;
alter table public.vendor_risks
  add constraint vendor_risks_vendor_id_fkey foreign key (vendor_id)
  references public.vendors (id) on delete restrict;

-- ---------------------------------------------------------------------
-- 3. Core rules on insert/update
-- ---------------------------------------------------------------------
create or replace function public.vendor_risks_core_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor_demo boolean;
begin
  if tg_op = 'UPDATE' then
    if new.source is distinct from old.source or new.source_ref is distinct from old.source_ref then
      raise exception 'A origem do risco não muda depois do registro';
    end if;
    if new.vendor_id is distinct from old.vendor_id then
      raise exception 'O fornecedor do risco não muda depois do registro';
    end if;
  end if;

  if new.vendor_id is not null then
    select is_demo into v_vendor_demo from public.vendors where id = new.vendor_id;
    new.is_demo := coalesce(v_vendor_demo, false);
  elsif tg_op = 'INSERT' then
    -- Vendor-less demo risk: only the SQL Editor (seed) or an admin.
    if new.is_demo and auth.uid() is not null and not public.is_admin() then
      raise exception 'Só admin marca risco sem fornecedor como demonstração';
    end if;
    -- No vendor means no business owner to inherit: owner is mandatory.
    if new.risk_owner_id is null and auth.uid() is not null then
      raise exception 'Risco sem fornecedor precisa de dono no registro';
    end if;
  else
    new.is_demo := old.is_demo;
  end if;

  return new;
end;
$$;

revoke all on function public.vendor_risks_core_guard() from public, anon, authenticated;

-- Runs after vendor_risks_inherit_owner (triggers fire in name order:
-- "vendor_risks_inherit_owner" < "vendor_risks_z_core_guard").
create trigger vendor_risks_z_core_guard
  before insert or update on public.vendor_risks
  for each row execute function public.vendor_risks_core_guard();

-- ---------------------------------------------------------------------
-- 4. Risks are not deleted from the app
-- ---------------------------------------------------------------------
create or replace function public.vendor_risks_block_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.demo_purge', true), 'off') = 'on' and old.is_demo then
    return old;
  end if;
  if auth.uid() is null then
    return old; -- SQL Editor (database owner): trusted path, still in audit_log
  end if;
  raise exception 'Risco não é apagado: encerre com justificativa (status "encerrado")';
end;
$$;

create trigger vendor_risks_no_delete
  before delete on public.vendor_risks
  for each row execute function public.vendor_risks_block_delete();

drop policy if exists vendor_risks_delete_admin on public.vendor_risks;
revoke delete on public.vendor_risks from authenticated;

-- ---------------------------------------------------------------------
-- 5. Public demo reads demo risks by the risk's own flag
-- ---------------------------------------------------------------------
drop policy if exists vendor_risks_select_demo on public.vendor_risks;
create policy vendor_risks_select_demo on public.vendor_risks
  for select to anon, authenticated
  using (is_demo);

-- ---------------------------------------------------------------------
-- 6. Demo purge: demo risks first (vendors no longer cascade to them)
-- ---------------------------------------------------------------------
create or replace function public.purge_demo_data()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode limpar os dados de demonstração';
  end if;
  perform set_config('app.demo_purge', 'on', true);
  delete from public.vendor_risks where is_demo;
  delete from public.questionnaires where is_demo;
  delete from public.vendors where is_demo;
  get diagnostics v_count = row_count;
  delete from public.vendor_requests where is_demo;
  perform set_config('app.demo_purge', 'off', true);
  return v_count;
end;
$$;

revoke all on function public.purge_demo_data() from public, anon;
grant execute on function public.purge_demo_data() to authenticated;

-- ---------------------------------------------------------------------
-- 7. risk_register: one read-only list for every source
-- ---------------------------------------------------------------------
create or replace view public.risk_register
with (security_invoker = true) as
select r.id,
       r.source,
       r.source_ref,
       r.vendor_id,
       v.name            as vendor_name,
       v.is_critical     as vendor_is_critical,
       r.title,
       r.category,
       r.inherent_score,
       r.residual_score,
       public.risk_level(r.residual_score) as residual_level,
       r.target_score,
       r.response,
       r.status,
       r.risk_owner_id,
       r.due_date,
       r.next_review_at,
       r.is_demo,
       r.created_at,
       r.updated_at
  from public.vendor_risks r
  left join public.vendors v on v.id = r.vendor_id;

revoke all on public.risk_register from public, anon, authenticated;
grant select on public.risk_register to authenticated;

commit;
