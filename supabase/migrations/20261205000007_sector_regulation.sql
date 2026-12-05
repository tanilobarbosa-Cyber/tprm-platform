-- =====================================================================
-- TPRM Platform - Migration 007: sector regulation packs
--
--   * org_settings: one row with the sector of the contracting company
--     (financeiro, pagamentos, energia, saude, seguros, telecom, geral).
--     Only an admin changes it, always with a reason, and it is audited.
--   * frameworks.sectors / frameworks.vendor_flags: which sector turns a
--     framework on, and which vendor marks pull it in (ex.: card data ->
--     PCI DSS). Filled by the library load (v3).
--   * frameworks.checked_on: date the IDs were last checked at the source,
--     so a reader (and an auditor) sees how fresh each framework is.
--   * vendors.reg_flags: what the vendor touches (card data, OT network,
--     health data, relevant cloud/processing service).
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 006,
-- then run the library load v3 (carga-biblioteca-v3.sql).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Framework metadata used by the sector suggestion
-- ---------------------------------------------------------------------
alter table public.frameworks add column if not exists mapping_verified boolean not null default false;
alter table public.frameworks add column if not exists sectors text[] not null default '{}'
  check (sectors <@ array['financeiro','pagamentos','energia','saude','seguros','telecom']);
alter table public.frameworks add column if not exists vendor_flags text[] not null default '{}'
  check (vendor_flags <@ array['cartao','ot','saude','nuvem_relevante']);
alter table public.frameworks add column if not exists checked_on date;

-- ---------------------------------------------------------------------
-- 2. What the vendor touches
-- ---------------------------------------------------------------------
alter table public.vendors add column if not exists reg_flags text[] not null default '{}'
  check (reg_flags <@ array['cartao','ot','saude','nuvem_relevante']);

-- ---------------------------------------------------------------------
-- 3. Sector of the contracting company (single row)
-- ---------------------------------------------------------------------
create table public.org_settings (
  id            boolean primary key default true check (id),
  sector        text not null default 'geral'
                check (sector in ('geral','financeiro','pagamentos','energia','saude','seguros','telecom')),
  change_reason text check (char_length(change_reason) <= 500),
  updated_by    uuid references auth.users(id),
  updated_at    timestamptz not null default now()
);
insert into public.org_settings (id) values (true) on conflict do nothing;

-- A sector change must say why (it changes which norms every new
-- questionnaire suggests), and records who and when.
create or replace function public.org_settings_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sector is distinct from old.sector then
    if char_length(btrim(coalesce(new.change_reason, ''))) < 10
       or new.change_reason is not distinct from old.change_reason then
      raise exception 'Informe o motivo da troca de setor (mínimo 10 caracteres).';
    end if;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

create trigger org_settings_guard
  before update on public.org_settings
  for each row execute function public.org_settings_guard();
create trigger org_settings_audit
  after insert or update or delete on public.org_settings
  for each row execute function public.audit_row_change();

alter table public.org_settings enable row level security;
alter table public.org_settings force row level security;

create policy org_settings_select on public.org_settings
  for select to authenticated using ((select public.is_member()));
create policy org_settings_update_admin on public.org_settings
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on public.org_settings from anon, authenticated;
grant select on public.org_settings to authenticated;
grant update (sector, change_reason) on public.org_settings to authenticated;

commit;
