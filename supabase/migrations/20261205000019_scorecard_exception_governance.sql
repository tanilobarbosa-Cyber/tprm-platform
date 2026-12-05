-- =====================================================================
-- TPRM Platform - Migration 019: governance of scorecard exceptions
--
--   Fixes two segregation-of-duties points of 018, aligned with the risk
--   acceptance matrix of 003:
--   * An exception to the computed verdict is a BUSINESS decision: the
--     technical admin no longer approves it. Only CISO or committee; for
--     a CRITICAL vendor, only the committee.
--   * An approved exception expires: the approver sets exception_valid_until
--     (1 day to 12 months). After it, the decision shows as expired and a
--     new decision can be registered for the same assessment (the old one
--     becomes "vencida").
--   * Still: the person who decided never approves; MFA required; audited.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 018.
-- =====================================================================

begin;

alter table public.vendor_decisions
  add column exception_valid_until date;

alter table public.vendor_decisions drop constraint vendor_decisions_status_check;
alter table public.vendor_decisions
  add constraint vendor_decisions_status_check check (status in ('pendente', 'vigente', 'recusada', 'substituida', 'vencida'));
-- Exceptions approved under 018 (if any) get 90 days from approval.
update public.vendor_decisions set exception_valid_until = (coalesce(approved_at, now()) + interval '90 days')::date
 where is_exception and status = 'vigente' and exception_valid_until is null;

alter table public.vendor_decisions
  add constraint vendor_decisions_exception_validity
    check (not (is_exception and status = 'vigente') or exception_valid_until is not null);

drop function public.approve_vendor_decision(uuid, boolean, text);

create or replace function public.approve_vendor_decision(p_decision uuid, p_approve boolean, p_note text, p_valid_until date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d        public.vendor_decisions%rowtype;
  v_note     text := btrim(coalesce(p_note, ''));
  v_critical boolean;
  v_role     text := public.app_role();
begin
  if not (public.has_mfa() and v_role in ('ciso', 'committee')) then
    raise exception 'Só CISO ou comitê aprova exceção ao veredito';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision for update;
  if not found or v_d.status <> 'pendente' then
    raise exception 'Esta decisão não está pendente';
  end if;
  select is_critical into v_critical from public.vendors where id = v_d.vendor_id;
  if coalesce(v_critical, false) and v_role <> 'committee' then
    raise exception 'Só o comitê aprova exceção de fornecedor crítico';
  end if;
  if v_d.decided_by = auth.uid() then
    raise exception 'Segregação de funções: quem decidiu não aprova a própria exceção';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  if p_approve and (p_valid_until is null or p_valid_until <= current_date
                    or p_valid_until > (current_date + interval '12 months')::date) then
    raise exception 'Validade da exceção obrigatória: entre amanhã e 12 meses';
  end if;
  update public.vendor_decisions
     set approved_by = auth.uid(), approved_at = now(), approval_note = left(v_note, 1000),
         exception_valid_until = case when p_approve then p_valid_until end,
         status = case when p_approve then status else 'recusada' end
   where id = p_decision;
  if p_approve then
    perform public.decision_activate(p_decision);
  end if;
end;
$$;

revoke all on function public.approve_vendor_decision(uuid, boolean, text, date) from public, anon;
grant execute on function public.approve_vendor_decision(uuid, boolean, text, date) to authenticated;

-- Expired exceptions: marked "vencida" before a new decision is checked.
create or replace function public.expire_vendor_decisions(p_assessment uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.vendor_decisions set status = 'vencida'
   where assessment_id = p_assessment and status = 'vigente' and is_exception
     and exception_valid_until < current_date;
$$;

revoke all on function public.expire_vendor_decisions(uuid) from public, anon, authenticated;

-- decide_vendor (018) again, now expiring old exceptions first.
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
  perform public.expire_vendor_decisions(p_assessment);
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

commit;
