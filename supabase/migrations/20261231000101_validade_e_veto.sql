-- 101: validade da decisão e tarefa do veto (regra R14, aprovada em 30/12/2026; itens 31, 33, 75 e 108).
--
-- Item 31. A decisão vale até a data que chegar primeiro: a reavaliação do tier, o fim da exceção, o último
--     prazo do plano (só no veredito que exige plano) ou o primeiro aceite de risco a vencer.
--     A conta é feita quando a decisão entra em vigor; prorrogar o plano depois não estica a decisão.
-- Item 33. O limite de concentração depende de existir plano de saída: quem decide vê o aviso, e ele fica na foto.
--     O texto do limite de privacidade passa a dizer o mesmo número que o banco confere (6).
-- R14 (item 108). Veto abre tarefa para o dono de negócio restringir o uso ou sair, com o prazo do achado crítico.
-- Item 75 (aceite que passa do prazo de tratamento) é só aviso na tela.
--
-- Pode rodar de novo sem efeito colateral. Decisão que já existe não muda de validade.

-- 1. Datas que limitam a decisão
alter table public.vendor_decisions add column if not exists validity_basis text;
alter table public.vendor_decisions drop constraint if exists vendor_decisions_validity_basis_check;
alter table public.vendor_decisions add constraint vendor_decisions_validity_basis_check
  check (validity_basis in ('ciclo', 'excecao', 'plano', 'aceite'));
comment on column public.vendor_decisions.validity_basis is '101: o que define valid_until. Nulo = decisão anterior à regra.';

create or replace function private.decision_validity(p_vendor uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with h as (select (now() at time zone 'America/Sao_Paulo')::date as hoje),
  f as (select x.id, x.due_date from public.findings x
         where x.vendor_id = p_vendor and x.status not in ('encerrado', 'descartado'))
  select jsonb_build_object(
    'cycle', (select (h.hoje + make_interval(months => private.vendor_review_months(v.tier, v.is_critical)))::date
                from public.vendors v where v.id = p_vendor),
    -- Último prazo do plano: ação em aberto de achado aberto; sem ação em aberto, o prazo do próprio achado.
    'plan', coalesce(
      (select max(a.due_date) from public.remediation_actions a join f on f.id = a.finding_id
        where a.status not in ('concluida', 'cancelada')),
      (select max(f.due_date) from f)),
    'acceptance', (select min(a.valid_until) from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id
                    where r.vendor_id = p_vendor and r.status <> 'encerrado' and a.status = 'aprovado' and a.valid_until >= h.hoje))
    from h;
$$;
revoke all on function private.decision_validity(uuid) from public, anon, authenticated;

-- 2. Risco de concentração dentro do limite, mas sem o plano de saída que o limite pede
create or replace function private.vendor_exit_gaps(p_vendor uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'residual', r.residual_score,
           'limit', public.appetite_for(r.category)) order by r.residual_score desc, r.title), '[]')
    from public.vendor_risks r join public.vendors v on v.id = r.vendor_id
   where r.vendor_id = p_vendor and r.category = 'concentracao' and r.status <> 'encerrado'
     and r.residual_score <= public.appetite_for(r.category)
     and btrim(coalesce(v.exit_plan, '')) = '';
$$;
revoke all on function private.vendor_exit_gaps(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.decision_context(p_assessment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vendor uuid;
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver o quadro da decisão';
  end if;
  select vendor_id into v_vendor from public.assessments where id = p_assessment;
  -- Fora do escopo responde como "não encontrado" (como a 050).
  if v_vendor is null or not public.can_see_vendor(v_vendor) then
    return null;
  end if;
  return jsonb_build_object(
    'risks_above', private.vendor_risks_above(v_vendor),
    'findings', private.vendor_open_findings(v_vendor, p_assessment),
    'conflicts', private.answer_conflicts(p_assessment),
    'refusals', private.decision_refusals(p_assessment),
    -- 101: datas que limitam a validade e a condição do limite de concentração.
    'validity', private.decision_validity(v_vendor),
    'exit_gaps', private.vendor_exit_gaps(v_vendor));
end;
$function$;

CREATE OR REPLACE FUNCTION public.decide_vendor(p_assessment uuid, p_verdict text, p_justification text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_mand     jsonb;
  v_block    text;
  v_tier     smallint;
  v_critical boolean;
  v_risks    jsonb;
  v_reasons  text[] := '{}';
begin
  if not (public.has_mfa() and coalesce(public.app_role() = 'analyst', false)) then  -- 051: admin fora; 072: MFA na entrada
    raise exception 'Somente o analista decide o fornecedor (o admin administra o sistema, não aplica a régua de risco)';
  end if;
  select * into v_a from public.assessments where id = p_assessment for update;
  if not found or v_a.status <> 'concluido' then
    raise exception 'Esta avaliação precisa estar concluída para a decisão';
  end if;
  if char_length(v_just) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  -- 052 (C1.1): o fornecedor subiu de tier depois do questionário; a avaliação não cobre o tier atual.
  if p_verdict <> 'vetado' and public.assessment_outdated(p_assessment) then
    raise exception 'Avaliação desatualizada: o questionário foi do Tier %, e o fornecedor agora é Tier %. Reavalie com o questionário do tier atual (ou registre vetado)',
      (select q.tier from public.questionnaires q where q.id = v_a.questionnaire_id),
      (select v.tier from public.vendors v where v.id = v_a.vendor_id);
  end if;
  select rank, requires_plan into v_rank_p, v_plan from public.score_verdicts where id = p_verdict;
  if v_rank_p is null then
    raise exception 'Veredito inválido';
  end if;
  perform public.expire_vendor_decisions(p_assessment);
  if exists (select 1 from public.vendor_decisions where assessment_id = p_assessment and status in ('pendente', 'vigente')) then
    raise exception 'Esta avaliação já tem decisão vigente ou pendente';
  end if;

  select coalesce(jsonb_agg(to_jsonb(s)), '[]') into v_mand from public.mandatory_status(p_assessment) s;
  if p_verdict <> 'vetado' then
    select string_agg(s.title || ' (' || s.code || ') ' ||
             case when s.result = 'nao_perguntado'
                  then 'aprovado depois deste questionário, que não tem a pergunta. Envie um questionário novo'
                  when s.effect = 'eliminatorio'
                  then 'não atendido. Por ser eliminatório, só aprova depois da correção pelo fornecedor (ou com veredito vetado)'
                  when s.result = 'pendente'
                  then 'ainda sem resposta conclusiva. Conclua a revisão ou registre o aceite formal de risco'
                  else 'não atendido. Precisa de aceite formal de risco aprovado pela alçada' end,
             '; ' order by s.item_position) into v_block
      from public.mandatory_status(p_assessment) s
     where s.result not in ('atende', 'aceito');
    if v_block is not null then
      raise exception 'Controle obrigatório não atendido: %.', v_block;
    end if;
  end if;

  v_snap := public.vendor_scorecard(p_assessment) || jsonb_build_object('mandatory_controls', v_mand);
  v_computed := v_snap ->> 'computed_verdict';
  -- 056 (C1.4): inconclusivo não tem nota que sustente aprovação; só cabe vetado até a reavaliação.
  if v_computed = 'inconclusivo' and p_verdict <> 'vetado' then
    raise exception 'Avaliação inconclusiva: %. Devolva ao fornecedor para completar as respostas (ou registre vetado)',
      (select string_agg(x, '; ') from jsonb_array_elements_text(v_snap -> 'inconclusive_reasons') x);
  end if;
  select rank into v_rank_c from public.score_verdicts where id = v_computed;
  v_rank_c := coalesce(v_rank_c, (select max(rank) from public.score_verdicts));  -- inconclusivo conta como o mais restrito
  -- 099 (R2): aprovar com risco acima do limite também é exceção; Tier 1 e crítico pedem assinatura.
  select tier, coalesce(is_critical, false) into v_tier, v_critical from public.vendors where id = v_a.vendor_id;
  v_risks := private.vendor_risks_above(v_a.vendor_id);
  if p_verdict <> 'vetado' then
    v_reasons := array_remove(array[
      case when v_rank_p < v_rank_c then 'veredito' end,
      case when jsonb_array_length(v_risks) > 0 then 'risco_acima' end,
      case when v_tier = 1 then 'tier1' end,
      case when v_critical then 'critico' end], null);
  end if;
  v_exc := v_reasons && array['veredito', 'risco_acima'];
  v_snap := v_snap || jsonb_build_object('risks_above', v_risks, 'vendor_critical', v_critical,
    'vendor_findings', private.vendor_open_findings(v_a.vendor_id, p_assessment),
    'conflicts', private.answer_conflicts(p_assessment),
    'previous_refusals', private.decision_refusals(p_assessment),
    'validity', private.decision_validity(v_a.vendor_id),  -- 101
    'exit_gaps', private.vendor_exit_gaps(v_a.vendor_id));

  if v_plan then
    select count(*) into v_missing from public.findings f
     where f.vendor_id = v_a.vendor_id and f.status not in ('encerrado', 'descartado')  -- 099: todo achado aberto do fornecedor
       and not exists (select 1 from public.remediation_actions r where r.finding_id = f.id);
    if v_missing > 0 then
      raise exception 'Plano de remediação obrigatório: % achado(s) aberto(s) sem ação', v_missing;
    end if;
  end if;

  insert into public.vendor_decisions (vendor_id, assessment_id, snapshot, final_score, grade, computed_verdict,
                                       verdict, is_exception, justification, status, decided_by, rule_version, approval_reasons)
  values (v_a.vendor_id, p_assessment, v_snap, (v_snap ->> 'final_score')::smallint, v_snap ->> 'grade', v_computed,
          p_verdict, v_exc, left(v_just, 2000), 'pendente', auth.uid(), v_snap -> 'config' ->> 'rule_version', v_reasons)
  returning id into v_id;

  if v_reasons = '{}' then
    perform public.decision_activate(v_id);
  end if;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.vendors_critical_decision_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.is_critical and not old.is_critical then
    update public.vendor_decisions
       set status = 'pendente', approved_by = null, approved_at = null,
           exception_valid_until = null, valid_until = null, validity_basis = null,
           approval_note = 'Voltou ao comitê: o fornecedor passou a crítico',
           approval_reasons = array_append(array_remove(coalesce(approval_reasons, case when is_exception then array['veredito'] else '{}' end), 'critico'), 'critico')
     where vendor_id = new.id and verdict <> 'vetado' and status = 'vigente'
       and approved_role is distinct from 'committee';
    -- 100 (R13): a que continua em vigor vale no máximo 12 meses.
    update public.vendor_decisions
       set valid_until = (now() at time zone 'America/Sao_Paulo')::date + interval '12 months',
           validity_basis = 'ciclo'  -- 101
     where vendor_id = new.id and status = 'vigente'
       and valid_until > ((now() at time zone 'America/Sao_Paulo')::date + interval '12 months')::date;
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.decision_sheet(p_decision uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_d     public.vendor_decisions%rowtype;
  v_m     public.scorecard_models%rowtype;
  v_sha   text;
  v_prev  jsonb;
begin
  if not public.is_member() then
    raise exception 'Somente membros da equipe podem ver a ficha da decisão';
  end if;
  select * into v_d from public.vendor_decisions where id = p_decision;
  -- Fora do escopo responde como "não encontrado" (como a 050).
  if not found or not public.can_see_vendor(v_d.vendor_id) then
    return null;
  end if;
  select * into v_m from public.scorecard_models where status = 'vigente';
  v_sha := public.scorecard_model_sha256(private.scorecard_model_config());
  -- Cálculo de hoje, só como prévia: nunca substitui a foto.
  select jsonb_build_object('final_score', c -> 'final_score', 'grade', c ->> 'grade',
           'computed_verdict', c ->> 'computed_verdict', 'rule_version', c -> 'config' ->> 'rule_version')
    into v_prev
    from (select public.vendor_scorecard(v_d.assessment_id) c) x;
  return jsonb_build_object(
    'decision', jsonb_build_object(
      'id', v_d.id, 'vendor_id', v_d.vendor_id, 'assessment_id', v_d.assessment_id,
      'vendor_name', (select v.name from public.vendors v where v.id = v_d.vendor_id),
      'verdict', v_d.verdict, 'computed_verdict', v_d.computed_verdict, 'is_exception', v_d.is_exception,
      'justification', v_d.justification, 'status', v_d.status,
      'final_score', v_d.final_score, 'grade', v_d.grade,
      'decided_at', v_d.decided_at, 'valid_until', v_d.valid_until,
      'approved_at', v_d.approved_at, 'approval_note', v_d.approval_note, 'approved_role', v_d.approved_role,
      'exception_valid_until', v_d.exception_valid_until, 'approval_reasons', v_d.approval_reasons,
      'validity_basis', v_d.validity_basis,  -- 101
      'rule_version', v_d.rule_version, 'model_version', v_d.model_version,
      'config_sha256', v_d.config_sha256, 'model_hash_ok', v_d.model_hash_ok),
    -- Nome congelado na hora; sem ele (decisão anterior à 066), o nome de hoje, marcado.
    'decided_by', jsonb_build_object(
      'name', coalesce(v_d.decided_by_name, (select p.display_name from public.profiles p where p.user_id = v_d.decided_by)),
      'role', coalesce(v_d.decided_by_role, (select p.role from public.profiles p where p.user_id = v_d.decided_by)),
      'frozen', v_d.decided_by_name is not null),
    'approved_by', case when v_d.approved_by is null then null else jsonb_build_object(
      'name', coalesce(v_d.approved_by_name, (select p.display_name from public.profiles p where p.user_id = v_d.approved_by)),
      'role', v_d.approved_role,
      'frozen', v_d.approved_by_name is not null) end,
    'model_now', jsonb_build_object('version', v_m.version, 'registered_sha256', v_m.config_sha256,
                                    'current_sha256', v_sha, 'matches', v_m.config_sha256 = v_sha),
    -- Modelo alterado: outra versão vigente, ou o modelo de hoje não é o usado na decisão.
    'model_changed', v_d.model_version is not null
                     and (v_d.model_version is distinct from v_m.version or v_d.config_sha256 is distinct from v_sha),
    'snapshot', v_d.snapshot,
    'preview', v_prev);
end;
$function$;

-- 3. Tarefa do veto (R14)
create table if not exists public.vendor_veto_tasks (
  id           uuid primary key default gen_random_uuid(),
  vendor_id    uuid not null references public.vendors (id) on delete cascade,
  decision_id  uuid not null references public.vendor_decisions (id) on delete cascade,
  due_date     date not null,
  status       text not null default 'aberta' check (status in ('aberta', 'concluida', 'cancelada')),
  outcome      text check (outcome in ('uso_restrito', 'saida', 'sem_uso')),
  note         text check (char_length(note) <= 1000),
  created_at   timestamptz not null default now(),
  closed_by    uuid references auth.users (id),
  closed_at    timestamptz,
  check ((status = 'concluida') = (outcome is not null)),
  check (status <> 'concluida' or (closed_by is not null and char_length(note) >= 20))
);
comment on table public.vendor_veto_tasks is 'R14 (101): fornecedor vetado, o dono de negócio restringe o uso ou sai. Só função grava. O dono é sempre o business_owner_id atual.';
create unique index if not exists vendor_veto_tasks_one_open on public.vendor_veto_tasks (vendor_id) where status = 'aberta';
create index if not exists vendor_veto_tasks_vendor_idx on public.vendor_veto_tasks (vendor_id, created_at desc);
create index if not exists vendor_veto_tasks_decision_idx on public.vendor_veto_tasks (decision_id);

drop trigger if exists vendor_veto_tasks_audit on public.vendor_veto_tasks;
create trigger vendor_veto_tasks_audit after insert or update or delete on public.vendor_veto_tasks
  for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.vendor_veto_tasks;
create trigger zz_block_visitor_writes before insert or update or delete on public.vendor_veto_tasks
  for each statement execute function public.block_visitor_writes();
alter table public.vendor_veto_tasks enable row level security;
alter table public.vendor_veto_tasks force row level security;
revoke all on public.vendor_veto_tasks from anon, authenticated;
grant select on public.vendor_veto_tasks to authenticated;
drop policy if exists vendor_veto_tasks_select on public.vendor_veto_tasks;
create policy vendor_veto_tasks_select on public.vendor_veto_tasks for select to authenticated
  using ((select public.sees_all_vendors()) or public.can_see_vendor(vendor_id));

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente', 'ajuda_acesso', 'app_liberado', 'validade_proxima', 'solicitacao_recusada',
  'veto_fornecedor'));

create or replace function private.open_veto_task(p_vendor uuid, p_decision uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid;
  v_due date;
begin
  -- Já existe tarefa aberta: um veto novo não dá prazo novo.
  if exists (select 1 from public.vendor_veto_tasks where vendor_id = p_vendor and status = 'aberta')
     or exists (select 1 from public.vendors where id = p_vendor and status = 'encerrado') then
    return;
  end if;
  v_due := (now() at time zone 'America/Sao_Paulo')::date
           + coalesce((select sla_critico from public.org_settings limit 1), 15)::int;
  insert into public.vendor_veto_tasks (vendor_id, decision_id, due_date) values (p_vendor, p_decision, v_due) returning id into v_id;
  -- Avisa o dono de negócio; sem dono ativo, o analista (que define o dono).
  insert into public.notifications (user_id, vendor_id, kind, title, body, link, ref_id)
  select p.user_id, p_vendor, 'veto_fornecedor',
         left('Fornecedor vetado: ' || private.vendor_name(p_vendor), 200),
         'Restrinja o uso ou comece a saída até ' || to_char(v_due, 'DD/MM/YYYY') || ' e registre o que foi feito.',
         '/painel/fornecedores/' || p_vendor || '#veto', v_id
    from public.profiles p
   where p.is_active and (p.access_expires_at is null or p.access_expires_at > now())
     and p.role not in ('visitante', 'auditor')
     and case when private.veto_owner(p_vendor) is not null then p.user_id = private.veto_owner(p_vendor) else p.role = 'analyst' end;
end;
$$;

-- Dono de negócio atual, só se ainda pode agir na plataforma.
create or replace function private.veto_owner(p_vendor uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id from public.vendors v join public.profiles p on p.user_id = v.business_owner_id
   where v.id = p_vendor and p.is_active and p.role not in ('visitante', 'auditor')
     and (p.access_expires_at is null or p.access_expires_at > now());
$$;
revoke all on function private.open_veto_task(uuid, uuid) from public, anon, authenticated;
revoke all on function private.veto_owner(uuid) from public, anon, authenticated;

create or replace function public.close_veto_task(p_task uuid, p_outcome text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t     public.vendor_veto_tasks%rowtype;
  v_owner uuid;
  v_note  text := btrim(coalesce(p_note, ''));
begin
  if not coalesce(public.has_mfa() and public.is_member(), false) then
    raise exception 'Tarefa do veto: a ação pede MFA';
  end if;
  select * into v_t from public.vendor_veto_tasks where id = p_task for update;
  if not found or not public.can_see_vendor(v_t.vendor_id) or v_t.status <> 'aberta' then
    raise exception 'Tarefa do veto: não há tarefa aberta para este fornecedor';
  end if;
  v_owner := private.veto_owner(v_t.vendor_id);
  if not coalesce(auth.uid() = v_owner or (v_owner is null and public.app_role() = 'analyst'), false) then
    raise exception 'Tarefa do veto: só o dono de negócio registra o que foi feito (sem dono ativo, o analista)';
  end if;
  if p_outcome is null or p_outcome not in ('uso_restrito', 'saida', 'sem_uso') then
    raise exception 'Tarefa do veto: escolha o que foi feito';
  end if;
  if char_length(v_note) < 20 then
    raise exception 'Tarefa do veto: descreva o que foi feito (mín. 20 caracteres)';
  end if;
  if p_outcome = 'sem_uso' and exists (select 1 from public.vendors where id = v_t.vendor_id and status in ('ativo', 'em_offboarding')) then
    raise exception 'Tarefa do veto: este fornecedor está em uso. Escolha uso restrito ou saída';
  end if;
  update public.vendor_veto_tasks
     set status = 'concluida', outcome = p_outcome, note = left(v_note, 1000), closed_by = auth.uid(), closed_at = now()
   where id = p_task;
  update public.notifications set read_at = now() where kind = 'veto_fornecedor' and ref_id = p_task and read_at is null;
end;
$$;
revoke all on function public.close_veto_task(uuid, text, text) from public, anon;
grant execute on function public.close_veto_task(uuid, text, text) to authenticated;

create or replace function private.cancel_veto_task(p_vendor uuid, p_why text)
returns void
language sql
security definer
set search_path = ''
as $$
  with c as (
    update public.vendor_veto_tasks set status = 'cancelada', note = p_why, closed_by = auth.uid(), closed_at = now()
     where vendor_id = p_vendor and status = 'aberta' returning id)
  update public.notifications n set read_at = now() from c where n.kind = 'veto_fornecedor' and n.ref_id = c.id and n.read_at is null;
$$;
revoke all on function private.cancel_veto_task(uuid, text) from public, anon, authenticated;

create or replace function private.vendors_closed_veto_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.cancel_veto_task(new.id, 'Fornecedor encerrado');
  return null;
end;
$$;
revoke all on function private.vendors_closed_veto_task() from public, anon, authenticated;
drop trigger if exists vendors_closed_veto_task on public.vendors;
create trigger vendors_closed_veto_task after update of status on public.vendors
  for each row when (new.status = 'encerrado' and old.status is distinct from 'encerrado')
  execute function private.vendors_closed_veto_task();

-- 4. Entrada em vigor: validade pela data que chega primeiro, e a tarefa do veto
create or replace function public.decision_activate(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d     public.vendor_decisions%rowtype;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_lim   jsonb;
  v_until date;
  v_basis text;
begin
  select * into v_d from public.vendor_decisions where id = p_id;
  v_lim := private.decision_validity(v_d.vendor_id);
  -- Empate: ganha a causa mais específica (exceção, plano, aceite, ciclo).
  select x.d, x.b into v_until, v_basis
    from (values
      (1, 'excecao', case when v_d.is_exception then v_d.exception_valid_until end),
      (2, 'plano', case when (select requires_plan from public.score_verdicts where id = v_d.verdict) then (v_lim ->> 'plan')::date end),
      (3, 'aceite', case when v_d.verdict <> 'vetado' then (v_lim ->> 'acceptance')::date end),
      (4, 'ciclo', (v_lim ->> 'cycle')::date)) as x(o, b, d)
   where x.d is not null
   order by x.d, x.o limit 1;
  update public.vendor_decisions d set status = 'substituida'
   where d.vendor_id = v_d.vendor_id and d.status = 'vigente' and d.id <> p_id;
  update public.vendor_decisions
     set status = 'vigente', valid_until = greatest(v_until, v_hoje), validity_basis = v_basis  -- plano já vencido: vale só hoje
   where id = p_id;
  -- 099: a reavaliação é no fim da decisão.
  update public.vendors set next_review_at = greatest(v_until, v_hoje) where id = v_d.vendor_id;
  if v_d.verdict = 'vetado' then
    perform private.open_veto_task(v_d.vendor_id, p_id);
  else
    perform private.cancel_veto_task(v_d.vendor_id, 'Decisão nova substituiu o veto');
  end if;
end;
$$;
revoke all on function public.decision_activate(uuid) from public, anon, authenticated;

-- 5. Vetos que já estão em vigor ganham a tarefa, com prazo contado de hoje
do $$
declare r record;
begin
  for r in select d.id, d.vendor_id from public.vendor_decisions d
            where d.status = 'vigente' and d.verdict = 'vetado'
              and not exists (select 1 from public.vendor_veto_tasks t where t.decision_id = d.id) loop
    perform private.open_veto_task(r.vendor_id, r.id);
  end loop;
end $$;

-- 6. Texto do limite de privacidade igual ao número (6). Versão nova, mesmo valor; a antiga fica no histórico.
with antiga as (
  update public.risk_appetite set status = 'substituido', superseded_at = now()
   where category = 'privacidade' and status = 'vigente' and max_residual = 6
     and statement = 'Baixa tolerância: risco ao titular de dados acima de baixo exige tratamento ou o comitê.'
  returning max_residual, next_review_at)
insert into public.risk_appetite (category, max_residual, statement, rationale, status, decided_at, decision_note, next_review_at)
select 'privacidade', max_residual, 'Baixa tolerância: aceitamos risco ao titular de dados até 6. Acima disso, só com tratamento ou aceite do comitê.',
       'Texto corrigido para dizer o mesmo número que o sistema já confere', 'vigente', now(),
       'Correção de texto da migração 101, sem mudar o limite', next_review_at
  from antiga;
