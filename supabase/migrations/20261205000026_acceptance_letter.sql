-- =====================================================================
-- TPRM Platform - Migration 026: risk acceptance letter
--
--   * a new acceptance request needs the compensating controls and
--     conditions (min. 20 characters), besides the justification
--   * when the last required level signs and the acceptance becomes
--     "aprovado", the database writes the ACCEPTANCE LETTER: a frozen
--     JSON snapshot of the risk, appetite, justification, compensating
--     controls, validity, who requested and who signed each level (name,
--     role, decision, note, date), plus its SHA-256. The letter is never
--     edited or deleted (except by the admin-only demo purge). Later
--     changes to the risk do not change the letter: that is the evidence
--   * the letter is readable by program members (RLS), like acceptances
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 025.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Compensating controls and conditions on the request
-- ---------------------------------------------------------------------
alter table public.risk_acceptances
  add column compensating_controls text check (char_length(compensating_controls) <= 2000);

create or replace function public.risk_acceptances_conditions_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and coalesce(char_length(btrim(new.compensating_controls)), 0) < 20 then
    raise exception 'Informe os controles compensatórios e as condições do aceite (mínimo 20 caracteres)';
  end if;
  return new;
end;
$$;

create trigger risk_acceptances_conditions_check
  before insert on public.risk_acceptances
  for each row execute function public.risk_acceptances_conditions_check();

-- ---------------------------------------------------------------------
-- 2. The letter
-- ---------------------------------------------------------------------
create table public.risk_acceptance_letters (
  id             uuid primary key default gen_random_uuid(),
  acceptance_id  uuid not null unique references public.risk_acceptances (id) on delete cascade,
  snapshot       jsonb not null,
  sha256         text not null,
  created_at     timestamptz not null default now()
);

create trigger risk_acceptance_letters_audit
  after insert or update or delete on public.risk_acceptance_letters
  for each row execute function public.audit_row_change();

create or replace function public.risk_acceptance_letters_block_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('app.demo_purge', true), 'off') = 'on' then
    return old;
  end if;
  raise exception 'Carta de aceite não pode ser alterada nem apagada';
end;
$$;

create trigger risk_acceptance_letters_no_change
  before update or delete on public.risk_acceptance_letters
  for each row execute function public.risk_acceptance_letters_block_changes();

alter table public.risk_acceptance_letters enable row level security;
alter table public.risk_acceptance_letters force row level security;
create policy risk_acceptance_letters_select_member on public.risk_acceptance_letters
  for select to authenticated using ((select public.is_member()));
revoke all on public.risk_acceptance_letters from anon, authenticated;
grant select on public.risk_acceptance_letters to authenticated;

-- Builds and stores the frozen letter (internal only).
create or replace function public.write_acceptance_letter(p_acceptance uuid, p_backfill boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a    public.risk_acceptances%rowtype;
  v_r    public.vendor_risks%rowtype;
  v_snap jsonb;
begin
  select * into v_a from public.risk_acceptances where id = p_acceptance;
  select * into v_r from public.vendor_risks where id = v_a.risk_id;

  v_snap := jsonb_build_object(
    'letter_version', 1,
    'generated_at', now(),
    'backfill', p_backfill,
    'risk', jsonb_build_object(
      'id', v_r.id, 'title', v_r.title, 'category', v_r.category, 'source', v_r.source, 'source_ref', v_r.source_ref,
      'vendor', (select jsonb_build_object('id', v.id, 'name', v.name, 'is_critical', v.is_critical)
                   from public.vendors v where v.id = v_r.vendor_id),
      'inherent', jsonb_build_object('likelihood', v_r.likelihood, 'impact', v_r.impact, 'score', v_r.likelihood * v_r.impact),
      'residual', jsonb_build_object('likelihood', v_r.residual_likelihood, 'impact', v_r.residual_impact,
                                     'score', v_r.residual_likelihood * v_r.residual_impact,
                                     'level', public.risk_level(v_r.residual_likelihood * v_r.residual_impact)),
      'existing_controls', v_r.existing_controls,
      'owner', (select p.display_name from public.profiles p where p.user_id = v_r.risk_owner_id)),
    'appetite', (select jsonb_build_object('max_residual', ap.max_residual, 'statement', ap.statement, 'approved_at', ap.decided_at)
                   from public.risk_appetite ap where ap.category = v_r.category and ap.status = 'vigente'),
    'acceptance', jsonb_build_object(
      'id', v_a.id, 'justification', v_a.justification, 'compensating_controls', v_a.compensating_controls,
      'valid_until', v_a.valid_until, 'required_levels', to_jsonb(v_a.required_levels), 'above_appetite', v_a.above_appetite,
      'requested_by', (select p.display_name from public.profiles p where p.user_id = v_a.requested_by),
      'requested_at', v_a.created_at),
    'signatures', (select coalesce(jsonb_agg(jsonb_build_object(
                     'level', s.level, 'name', p.display_name, 'role', p.role,
                     'decision', s.decision, 'note', s.note, 'signed_at', s.decided_at) order by s.decided_at), '[]'::jsonb)
                   from public.acceptance_approvals s left join public.profiles p on p.user_id = s.approver_id
                   where s.acceptance_id = v_a.id));

  insert into public.risk_acceptance_letters (acceptance_id, snapshot, sha256)
  values (v_a.id, v_snap, encode(sha256(convert_to(v_snap::text, 'UTF8')), 'hex'))
  on conflict (acceptance_id) do nothing;
end;
$$;

revoke all on function public.write_acceptance_letter(uuid, boolean) from public, anon, authenticated;

create or replace function public.risk_acceptances_letter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'aprovado' and (tg_op = 'INSERT' or old.status <> 'aprovado') then
    perform public.write_acceptance_letter(new.id);
  end if;
  return null;
end;
$$;

revoke all on function public.risk_acceptances_letter() from public, anon, authenticated;

create trigger risk_acceptances_letter
  after insert or update of status on public.risk_acceptances
  for each row execute function public.risk_acceptances_letter();

-- Letters for acceptances approved before this migration. Marked as
-- backfill: the risk data is the one at migration time, not at approval.
select public.write_acceptance_letter(a.id, true) from public.risk_acceptances a where a.status = 'aprovado';

commit;
