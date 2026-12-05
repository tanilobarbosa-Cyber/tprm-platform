-- =====================================================================
-- TPRM Platform - Migration 016: validation checklist + finding auto-close
--
--   Market pattern (ServiceNow VRM, OneTrust): the reviewer records a
--   decision, not a click; when the last remediation task of an issue is
--   validated, the issue closes with an automatic note and the linked
--   risk is flagged for re-assessment.
--
--   * Validating an action ("concluida") now requires:
--       - validation_checklist with the 3 items checked:
--           matches   = evidence matches the action
--           readable  = attached files opened and readable
--                       (or the written evidence is enough)
--           scope     = evidence covers the finding scope
--       - validation_note (opinion), min 10 characters, new text.
--     Segregation of duties from 009 still applies.
--   * When the validated action was the last open action of its finding,
--     the finding goes to "encerrado" automatically, closed_by = validator,
--     note "Encerrado automaticamente: ação ... validada por ... em ...".
--   * Each risk linked to that finding: its creator gets a notification
--     to review the residual risk (only if migration 012 is installed).
--   * All changes go through the existing audit triggers.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 015.
-- =====================================================================

begin;

alter table public.remediation_actions
  add column validation_checklist jsonb
    check (validation_checklist is null or jsonb_typeof(validation_checklist) = 'object');

grant update (validation_checklist) on public.remediation_actions to authenticated;

-- ---------------------------------------------------------------------
-- 1. Validation requires checklist + opinion (runs after the 009 guard)
-- ---------------------------------------------------------------------
create or replace function public.remediation_actions_validation_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'concluida' and old.status = 'aguardando_validacao' and auth.uid() is not null then
    if coalesce((new.validation_checklist ->> 'matches')::boolean, false) is not true
       or coalesce((new.validation_checklist ->> 'readable')::boolean, false) is not true
       or coalesce((new.validation_checklist ->> 'scope')::boolean, false) is not true then
      raise exception 'Validação exige os 3 itens do checklist marcados';
    end if;
    if coalesce(char_length(btrim(new.validation_note)), 0) < 10
       or new.validation_note is not distinct from old.validation_note then
      raise exception 'Escreva o parecer da validação (mínimo 10 caracteres)';
    end if;
    new.validation_checklist := jsonb_build_object('matches', true, 'readable', true, 'scope', true, 'at', now());
  else
    -- Checklist only changes together with the validation.
    new.validation_checklist := old.validation_checklist;
  end if;
  return new;
end;
$$;

revoke all on function public.remediation_actions_validation_check() from public, anon, authenticated;

create trigger remediation_actions_validation_check
  before update on public.remediation_actions
  for each row execute function public.remediation_actions_validation_check();

-- ---------------------------------------------------------------------
-- 2. Notification kind for risk re-assessment (if 012 is installed)
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.notifications') is not null then
    alter table public.notifications drop constraint if exists notifications_kind_check;
    alter table public.notifications add constraint notifications_kind_check check (kind in (
      'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
      'questionario_respondido', 'evidencia_recebida', 'revisar_risco'));
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Auto-close the finding when its last open action is validated
-- ---------------------------------------------------------------------
create or replace function public.remediation_actions_autoclose_finding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_finding public.findings%rowtype;
  v_who     text;
  v_risk    record;
begin
  if new.finding_id is null or new.status <> 'concluida' or old.status = 'concluida' then
    return null;
  end if;
  select * into v_finding from public.findings where id = new.finding_id;
  if v_finding.id is null or v_finding.status in ('encerrado', 'descartado') then
    return null;
  end if;
  if exists (select 1 from public.remediation_actions a
             where a.finding_id = new.finding_id and a.id <> new.id
               and a.status in ('aberta', 'em_andamento', 'aguardando_validacao')) then
    return null;
  end if;

  v_who := coalesce((select display_name from public.profiles where user_id = new.validated_by), 'analista');
  update public.findings
     set status = 'encerrado',
         closure_note = left(format('Encerrado automaticamente: ação "%s" validada por %s em %s.',
                                    new.title, v_who, to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')), 1000)
   where id = new.finding_id;

  if to_regprocedure('public.notify_user(uuid,uuid,text,text,text,text,uuid)') is not null then
    for v_risk in
      select r.id, r.title, r.created_by from public.finding_risks fr
      join public.vendor_risks r on r.id = fr.risk_id
      where fr.finding_id = new.finding_id and r.status <> 'encerrado'
    loop
      execute 'select public.notify_user($1, $2, $3, $4, $5, $6, $7)'
        using v_risk.created_by, new.vendor_id, 'revisar_risco',
              left('Revisar risco residual: ' || v_risk.title, 200),
              left('O achado "' || v_finding.title || '" foi encerrado. Reavalie o risco residual.', 500),
              '/painel/fornecedores/' || new.vendor_id || '#riscos', v_risk.id;
    end loop;
  end if;
  return null;
end;
$$;

revoke all on function public.remediation_actions_autoclose_finding() from public, anon, authenticated;

create trigger remediation_actions_autoclose_finding
  after update on public.remediation_actions
  for each row execute function public.remediation_actions_autoclose_finding();

commit;
