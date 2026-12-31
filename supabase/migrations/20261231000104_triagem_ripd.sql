-- 104: triagem de RIPD. Conclui com o que está na tela, devolve com perguntas, liga ao risco que já está
-- aberto, marca a triagem substituída e guarda quem preencheu (R12, parte da R15).
-- Itens 21, 25, 44, 47 e 65. Pode rodar mais de uma vez.

-- 1. Colunas do fluxo. Só as funções e o gatilho gravam.
alter table public.ripd_screenings add column if not exists filled_by uuid;
alter table public.ripd_screenings add column if not exists returned_at timestamptz;
alter table public.ripd_screenings add column if not exists returned_by uuid;
alter table public.ripd_screenings add column if not exists return_questions text;
alter table public.ripd_screenings add column if not exists return_answer text;
alter table public.ripd_screenings add column if not exists answered_at timestamptz;
alter table public.ripd_screenings add column if not exists answered_by uuid;
alter table public.ripd_screenings add column if not exists superseded_by uuid references public.ripd_screenings (id);
alter table public.ripd_screenings add column if not exists condition text;
alter table public.ripd_screenings add column if not exists condition_due date;
create index if not exists ripd_screenings_superseded_idx on public.ripd_screenings (superseded_by) where superseded_by is not null;
create index if not exists ripd_screenings_risk_idx on public.ripd_screenings (risk_id) where risk_id is not null;
alter table public.ripd_screenings drop constraint if exists ripd_screenings_return_check;
alter table public.ripd_screenings add constraint ripd_screenings_return_check check (
  char_length(return_questions) between 10 and 1000 and char_length(return_answer) between 10 and 1000);
alter table public.ripd_screenings drop constraint if exists ripd_screenings_condition_check;
alter table public.ripd_screenings add constraint ripd_screenings_condition_check check (
  (condition is null) = (condition_due is null) and char_length(condition) between 10 and 180);
comment on column public.ripd_screenings.filled_by is '104 (R12): quem preencheu ou mudou os critérios por último. Se for quem concluiu, a tela mostra que foi a mesma pessoa.';
comment on column public.ripd_screenings.return_questions is '104: perguntas do Encarregado na última devolução. As anteriores ficam na trilha.';
comment on column public.ripd_screenings.superseded_by is '104: triagem concluída depois para a mesma operação. Nulo = é a que vale.';
comment on column public.ripd_screenings.condition is '104 (R15): condição do parecer do Encarregado, sempre com prazo.';

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente', 'ajuda_acesso', 'app_liberado', 'validade_proxima', 'solicitacao_recusada',
  'veto_fornecedor', 'aceite_recusado', 'decisao_recusada', 'ripd_devolvida', 'ripd_respondida'));

-- 2. Guarda da triagem (versão anterior: 063).
create or replace function public.ripd_screenings_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_act public.processing_activities%rowtype;
  v_flow boolean := coalesce(private.op_get('app.ripd_conclude'), 'off') = 'on';
  v_superseded uuid;
begin
  if tg_op = 'INSERT' then
    -- Read the operation as the owner: the caller already passed RLS on the insert (can_fill_ripd).
    select * into v_act from public.processing_activities where id = new.activity_id;
    if v_act.id is null then
      raise exception 'RIPD: operação do ROPA não encontrada';
    end if;
    if v_act.status = 'encerrada' then
      raise exception 'RIPD: a operação está encerrada no ROPA';
    end if;
    new.code := 'RIPD-' || lpad(nextval('public.ripd_screenings_code_seq')::text, 3, '0');
    new.activity_code := v_act.code;
    new.activity_name := v_act.name;
    new.area_id := v_act.area_id;
    new.status := 'rascunho';
    new.dpo_opinion := null;
    new.concluded_by := null;
    new.concluded_at := null;
    new.risk_id := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.filled_by := new.created_by;
    new.returned_at := null;
    new.returned_by := null;
    new.return_questions := null;
    new.return_answer := null;
    new.answered_at := null;
    new.answered_by := null;
    new.superseded_by := null;
    new.condition := null;
    new.condition_due := null;
  else
    if old.status = 'concluida' then
      -- 104: a única mudança numa triagem concluída é apontar a que veio depois, uma vez.
      if v_flow and old.superseded_by is null and new.superseded_by is not null then
        v_superseded := new.superseded_by;
        new := old;
        new.superseded_by := v_superseded;
        return new;
      end if;
      raise exception 'RIPD: triagem concluída não muda; abra uma nova triagem para a operação';
    end if;
    new.code := old.code;
    new.activity_id := old.activity_id;
    new.activity_code := old.activity_code;
    new.activity_name := old.activity_name;
    new.area_id := old.area_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.superseded_by := null;
    -- 104 (R12): quem muda critério ou justificativa passa a ser quem preencheu.
    new.filled_by := case
      when (new.g_large_scale, new.g_significant_effect, new.s_new_technology, new.s_public_monitoring,
            new.s_automated_decision, new.s_sensitive_or_vulnerable, new.justification)
           is distinct from
           (old.g_large_scale, old.g_significant_effect, old.s_new_technology, old.s_public_monitoring,
            old.s_automated_decision, old.s_sensitive_or_vulnerable, old.justification)
      then coalesce(auth.uid(), old.filled_by) else old.filled_by end;
    -- Campos da conclusão e da devolução: só por conclude_ripd_screening() e return_ripd_screening().
    if not v_flow then
      new.status := old.status;
      new.dpo_opinion := old.dpo_opinion;
      new.concluded_by := old.concluded_by;
      new.concluded_at := old.concluded_at;
      new.risk_id := old.risk_id;
      new.condition := old.condition;
      new.condition_due := old.condition_due;
      new.returned_at := old.returned_at;
      new.returned_by := old.returned_by;
      new.return_questions := old.return_questions;
      new.answered_at := old.answered_at;
      new.answered_by := old.answered_by;
      -- A resposta entra uma vez por devolução, e não de quem perguntou.
      if old.returned_at is not null and old.answered_at is null and new.return_answer is not null
         and auth.uid() is distinct from old.returned_by then
        if not public.reason_ok(new.return_answer, 10) or char_length(btrim(new.return_answer)) > 1000 then
          raise exception 'RIPD: escreva a resposta ao Encarregado, entre 10 e 1000 caracteres';
        end if;
        new.return_answer := btrim(new.return_answer);
        new.answered_at := now();
        new.answered_by := auth.uid();
        perform public.notify_user(old.returned_by, null, 'ripd_respondida', 'Resposta na triagem ' || old.code || ': ' || old.activity_name,
          'Resposta: ' || left(new.return_answer, 300), '/painel/privacidade/ripd/' || old.id, old.id);
        update public.notifications set read_at = now() where ref_id = old.id and kind = 'ripd_devolvida' and read_at is null;
      else
        new.return_answer := old.return_answer;
      end if;
    end if;
    select * into v_act from public.processing_activities where id = new.activity_id;
  end if;

  -- A fact from the ROPA cannot be denied in the screening.
  if (v_act.has_sensitive or v_act.has_children) and not new.s_sensitive_or_vulnerable then
    raise exception 'RIPD: a operação tem dado sensível ou de criança/adolescente no ROPA; marque o critério específico (d)';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

-- 3. Devolver com perguntas (item 44). Continua rascunho, com quem preencheu.
create or replace function public.return_ripd_screening(p_id uuid, p_questions text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.ripd_screenings%rowtype;
begin
  if not coalesce(public.has_mfa() and public.app_role() = 'dpo', false) then
    raise exception 'RIPD: só o Encarregado (com MFA) devolve a triagem';
  end if;
  select * into v_s from public.ripd_screenings where id = p_id for update;
  if v_s.id is null then
    raise exception 'RIPD: triagem não encontrada';
  end if;
  if v_s.status <> 'rascunho' then
    raise exception 'RIPD: esta triagem já foi concluída';
  end if;
  if v_s.returned_at is not null and v_s.answered_at is null then
    raise exception 'RIPD: esta triagem já foi devolvida e espera a resposta';
  end if;
  if coalesce(v_s.filled_by, v_s.created_by) = auth.uid() then
    raise exception 'RIPD: foi você que preencheu esta triagem; ajuste os critérios e conclua';
  end if;
  if not public.reason_ok(p_questions, 10) or char_length(btrim(p_questions)) > 1000 then
    raise exception 'RIPD: escreva o que falta responder, entre 10 e 1000 caracteres';
  end if;
  perform private.op_set('app.ripd_conclude', 'on', true);
  update public.ripd_screenings
     set returned_at = now(), returned_by = auth.uid(), return_questions = btrim(p_questions),
         return_answer = null, answered_at = null, answered_by = null
   where id = p_id;
  perform private.op_set('app.ripd_conclude', 'off', true);
  -- Sem ninguém registrado (carga), quem responde é o gestor da área.
  perform public.notify_user(
    coalesce(v_s.filled_by, v_s.created_by, (select a.manager_id from public.business_areas a where a.id = v_s.area_id)),
    null, 'ripd_devolvida', 'Triagem ' || v_s.code || ' devolvida: ' || v_s.activity_name,
    'O Encarregado perguntou: ' || left(btrim(p_questions), 300), '/painel/privacidade/ripd/' || p_id, p_id);
end;
$$;
revoke all on function public.return_ripd_screening(uuid, text) from public, anon;
grant execute on function public.return_ripd_screening(uuid, text) to authenticated;

-- 4. Concluir com os critérios da tela (item 21). A versão antiga, que lia o rascunho salvo, sai.
drop function if exists public.conclude_ripd_screening(uuid, text, integer, integer);
create or replace function public.conclude_ripd_screening(
  p_id uuid, p_opinion text, p_likelihood integer, p_impact integer,
  p_criteria jsonb, p_seen timestamptz, p_condition text default null, p_condition_due date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_s public.ripd_screenings%rowtype;
  v_owner uuid;
  v_risk uuid;
  v_linked boolean := false;
  v_k text;
begin
  -- 044: coalesce, senão "not (true and null)" é nulo e o IF não barra
  if not coalesce(public.has_mfa() and public.app_role() = 'dpo', false) then
    raise exception 'RIPD: só o Encarregado (com MFA) conclui a triagem';
  end if;
  select * into v_s from public.ripd_screenings where id = p_id for update;
  if v_s.id is null then
    raise exception 'RIPD: triagem não encontrada';
  end if;
  if v_s.status <> 'rascunho' then
    raise exception 'RIPD: esta triagem já foi concluída';
  end if;
  if coalesce(char_length(btrim(p_opinion)), 0) < 20 then
    raise exception 'RIPD: escreva o parecer do Encarregado (mínimo 20 caracteres)';
  end if;
  foreach v_k in array array['g_large_scale', 'g_significant_effect', 's_new_technology', 's_public_monitoring',
                             's_automated_decision', 's_sensitive_or_vulnerable'] loop
    if jsonb_typeof(p_criteria -> v_k) is distinct from 'boolean' then
      raise exception 'RIPD: faltam os critérios da tela; recarregue a página e confira';
    end if;
  end loop;
  if char_length(btrim(coalesce(p_criteria ->> 'justification', ''))) not between 20 and 3000 then
    raise exception 'RIPD: escreva a justificativa, entre 20 e 3000 caracteres';
  end if;
  if p_seen is distinct from v_s.updated_at then
    raise exception 'RIPD: a triagem mudou depois que você abriu a página; confira os critérios e conclua de novo';
  end if;
  p_condition := nullif(btrim(p_condition), '');
  if (p_condition is not null or p_condition_due is not null)
     and (not public.reason_ok(p_condition, 10) or char_length(p_condition) > 180
          or p_condition_due is null or p_condition_due < (now() at time zone 'America/Sao_Paulo')::date) then
    raise exception 'RIPD: a condição precisa de texto (10 a 180 caracteres) e de prazo a partir de hoje';
  end if;

  -- Grava o que a tela mostra e só então lê o resultado, calculado pelo banco.
  update public.ripd_screenings
     set g_large_scale = (p_criteria ->> 'g_large_scale')::boolean,
         g_significant_effect = (p_criteria ->> 'g_significant_effect')::boolean,
         s_new_technology = (p_criteria ->> 's_new_technology')::boolean,
         s_public_monitoring = (p_criteria ->> 's_public_monitoring')::boolean,
         s_automated_decision = (p_criteria ->> 's_automated_decision')::boolean,
         s_sensitive_or_vulnerable = (p_criteria ->> 's_sensitive_or_vulnerable')::boolean,
         justification = btrim(p_criteria ->> 'justification')
   where id = p_id
  returning * into v_s;

  if v_s.result = 'alto_risco' then
    -- Item 47: a operação já tem risco aberto por outra triagem? Usa o mesmo, sem mexer na nota.
    select r.id into v_risk
      from public.ripd_screenings s join public.vendor_risks r on r.id = s.risk_id
     where s.activity_id = v_s.activity_id and r.status <> 'encerrado'
     order by s.concluded_at desc limit 1;
    v_linked := v_risk is not null;
  end if;
  if v_s.result = 'alto_risco' and not v_linked then
    if p_likelihood is null or p_impact is null or p_likelihood not between 1 and 5 or p_impact not between 1 and 5 then
      raise exception 'RIPD: informe probabilidade e impacto (1 a 5) do risco que será aberto';
    end if;
    select a.manager_id into v_owner from public.business_areas a where a.id = v_s.area_id;
    if v_owner is null then
      raise exception 'RIPD: a área da operação não tem gestor; defina o gestor em Áreas e pessoas antes de concluir';
    end if;
    perform private.op_set('app.risk_origin', 'on', true);
    insert into public.vendor_risks
      (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact,
       existing_controls, source, source_ref, risk_owner_id, is_demo, created_by)
    values
      (null, left('Privacidade: tratamento de alto risco sem RIPD (' || v_s.activity_code || ' ' || v_s.activity_name || ')', 200),
       'privacidade', p_likelihood, p_impact, p_likelihood, p_impact,
       'Residual igual ao inerente até o RIPD ser elaborado e as medidas aplicadas.',
       'privacidade', v_s.code, v_owner, false, auth.uid())
    returning id into v_risk;
    perform private.op_set('app.risk_origin', 'off', true);
  end if;

  perform private.op_set('app.ripd_conclude', 'on', true);
  update public.ripd_screenings
     set status = 'concluida', dpo_opinion = btrim(p_opinion), concluded_by = auth.uid(),
         concluded_at = now(), risk_id = v_risk, condition = p_condition, condition_due = p_condition_due
   where id = p_id;
  -- Item 65: a triagem que valia até agora aponta para esta.
  update public.ripd_screenings set superseded_by = p_id
   where activity_id = v_s.activity_id and status = 'concluida' and superseded_by is null and id <> p_id;
  perform private.op_set('app.ripd_conclude', 'off', true);
  update public.notifications set read_at = now()
   where ref_id = p_id and kind in ('ripd_devolvida', 'ripd_respondida') and read_at is null;
  return jsonb_build_object('risk_id', v_risk, 'linked', v_linked);
end;
$$;
revoke all on function public.conclude_ripd_screening(uuid, text, integer, integer, jsonb, timestamptz, text, date) from public, anon;
grant execute on function public.conclude_ripd_screening(uuid, text, integer, integer, jsonb, timestamptz, text, date) to authenticated;

-- 5. Quem lê as triagens usa só a que vale, e cada risco conta uma vez (versões anteriores: 103, 092 e 048).
CREATE OR REPLACE FUNCTION public.acceptance_context(p_acceptance uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_r public.vendor_risks%rowtype;
begin
  if not public.can_see_acceptance(p_acceptance) then
    return null;
  end if;
  select r.* into v_r from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id where a.id = p_acceptance;
  return jsonb_build_object(
    'other_risks', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'category', o.category,
                             'residual', o.residual_score, 'status', o.status) order by o.residual_score desc, o.title), '[]')
                      from public.vendor_risks o
                     where o.vendor_id = v_r.vendor_id and o.id <> v_r.id and o.status <> 'encerrado'),
    -- O parecer do Encarregado só vai para quem já lê as triagens ou para o dono que assina este risco.
    'privacy_opinions', case when public.can_read_ripd_all() or v_r.risk_owner_id = auth.uid() then
        (select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'activity', s.activity_name, 'result', s.result,
                  'opinion', s.dpo_opinion, 'at', s.concluded_at,
                  'condition', s.condition, 'condition_due', s.condition_due) order by s.concluded_at desc), '[]')
           from public.ripd_screenings s
          where s.status = 'concluida' and s.dpo_opinion is not null and s.superseded_by is null  -- 104: só a que vale
            and (exists (select 1 from public.ripd_screenings o where o.risk_id = v_r.id and o.activity_id = s.activity_id)
                 or exists (select 1 from public.processing_activity_vendors l
                             where l.activity_id = s.activity_id and l.vendor_id = v_r.vendor_id and l.ended_at is null)))
      else '[]'::jsonb end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.privacy_indicator_detail(p_code text)
 RETURNS TABLE(item_ref text, item_name text, area_name text, note text, critical boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role   text := public.app_role();
  v_scoped boolean;
  v_today  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not coalesce(public.is_member() and v_role in ('admin', 'analyst', 'dpo', 'risk_owner', 'visitante', 'auditor'), false) then
    raise exception 'Indicadores: o detalhe é só para Encarregado, analista, admin e dono de risco (CISO e comitê veem os números)';
  end if;
  v_scoped := v_role = 'risk_owner';

  if p_code = 'PRIV-01' then
    return query
    select pa.code, pa.name, a.name,
           case pa.legal_basis when 'legitimo_interesse' then 'Legítimo interesse: registrar o teste de balanceamento'
                               else 'Consentimento: registrar forma de coleta e de revogação' end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao') and pa.legal_basis in ('legitimo_interesse', 'consentimento')
       and case pa.legal_basis when 'legitimo_interesse' then nullif(btrim(pa.lia_ref), '') is null
                               else nullif(btrim(pa.consent_evidence), '') is null end  -- 074: só o que falta
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by pa.code;

  elsif p_code = 'PRIV-02' then
    return query
    select pa.code, pa.name, a.name,
           case when exists (select 1 from public.ripd_screenings s where s.activity_id = pa.id and s.status = 'rascunho')
                then 'Triagem em rascunho' else 'Sem triagem' end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao')
       and not exists (select 1 from public.ripd_screenings s where s.activity_id = pa.id and s.status = 'concluida')
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by (pa.has_sensitive or pa.has_children) desc, pa.code;

  elsif p_code = 'PRIV-03' then
    return query
    select s.code, s.activity_code || ' ' || s.activity_name, a.name,
           'Alto risco há ' || (v_today - (s.concluded_at at time zone 'America/Sao_Paulo')::date) || ' dias; risco ' || r.status,
           s.concluded_at < now() - interval '90 days'
      from public.ripd_screenings s
      join public.vendor_risks r on r.id = s.risk_id and r.source_ref = s.code  -- 104: a triagem que abriu o risco
      join public.business_areas a on a.id = s.area_id
     where s.status = 'concluida' and s.result = 'alto_risco' and r.status in ('aberto', 'em_tratamento')
       and (not v_scoped or public.in_my_areas(s.area_id))
     order by s.concluded_at;

  elsif p_code = 'PRIV-04' then
    return query
    select null::text, v.name, a.name, 'Papel: ' || v.privacy_role || '; nenhuma operação viva no ROPA', false
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
       and not exists (select 1 from public.processing_activity_vendors l
                         join public.processing_activities pa on pa.id = l.activity_id
                        where l.vendor_id = v.id and l.ended_at is null and pa.status in ('ativa', 'em_revisao'))
       and (not v_scoped or public.can_see_vendor(v.id))
     order by v.name;

  elsif p_code = 'PRIV-05' then
    return query
    select null::text, v.name, a.name, 'Dado ' || v.t_data_type || '; papel no tratamento não classificado',
           v.tier = 1 or v.is_critical
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null
       and (not v_scoped or public.can_see_vendor(v.id))
     order by (v.tier = 1 or v.is_critical) desc, v.name;

  elsif p_code = 'PRIV-06' then
    return query
    select pa.code, v.name, a.name,
           'Operação com dado sensível; tiering do fornecedor: ' || coalesce(v.t_data_type, 'não informado'), true
      from public.processing_activity_vendors l
      join public.processing_activities pa on pa.id = l.activity_id
      join public.vendors v on v.id = l.vendor_id
      join public.business_areas a on a.id = pa.area_id
     where l.ended_at is null and pa.status in ('ativa', 'em_revisao') and v.status <> 'encerrado'
       and pa.has_sensitive and v.t_data_type is distinct from 'sensivel'
       and (not v_scoped or (public.in_my_areas(pa.area_id) and public.can_see_vendor(v.id)))
     order by pa.code, v.name;

  elsif p_code = 'PRIV-07' then
    return query
    select pa.code, pa.name, a.name,
           case when pa.reviewed_at is null then 'Nunca revisada' else 'Última revisão em ' || to_char(pa.reviewed_at, 'DD/MM/YYYY') end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao')
       and (pa.reviewed_at is null or pa.reviewed_at < v_today - interval '12 months')
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by (pa.has_sensitive or pa.has_children) desc, pa.code;

  elsif p_code = 'PRIV-08' then
    return query
    select left(r.id::text, 8), r.title, null::text,
           'Residual ' || r.residual_score || ' acima do apetite ' || ap.max_residual, true
      from public.vendor_risks r
      cross join (select x.max_residual from public.risk_appetite x
                   where x.category = 'privacidade' and x.status = 'vigente'
                   order by x.decided_at desc nulls last limit 1) ap
     where r.category = 'privacidade' and r.status in ('aberto', 'em_tratamento')
       and r.residual_score > ap.max_residual
       and not exists (select 1 from public.risk_acceptances ac
                        where ac.risk_id = r.id and ac.status = 'aprovado' and ac.valid_until >= v_today)
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.residual_score desc;

  elsif p_code = 'PRIV-09' then
    return query
    select null::text, v.name, a.name,
           case when not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
                then 'Sem decisão vigente' else 'Reavaliação vencida em ' || to_char(v.next_review_at, 'DD/MM/YYYY') end,
           bool_or(pa.has_sensitive)
      from public.vendors v
      join public.processing_activity_vendors l on l.vendor_id = v.id and l.ended_at is null
      join public.processing_activities pa on pa.id = l.activity_id and pa.status in ('ativa', 'em_revisao')
      left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.privacy_role in ('operador', 'suboperador')
       and (not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
            or v.next_review_at < v_today)
       and (not v_scoped or (public.can_see_vendor(v.id) and public.in_my_areas(pa.area_id)))
     group by v.id, v.name, a.name, v.next_review_at
     order by bool_or(pa.has_sensitive) desc, v.name;

  elsif p_code = 'PRIV-10' then
    return query
    select s.code, s.activity_code || ' ' || s.activity_name, a.name,
           round((extract(epoch from (s.concluded_at - s.created_at)) / 86400.0)::numeric, 1) || ' dias',
           (s.concluded_at - s.created_at) > interval '15 days'
      from public.ripd_screenings s join public.business_areas a on a.id = s.area_id
     where s.status = 'concluida' and s.concluded_at >= now() - interval '90 days'
       and (not v_scoped or public.in_my_areas(s.area_id))
     order by s.concluded_at desc;

  else
    raise exception 'Indicadores: código % não existe no módulo de Privacidade', p_code;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public._privacy_indicator_values(p_scoped boolean, p_area uuid DEFAULT NULL::uuid)
 RETURNS TABLE(code text, value numeric, denominator numeric, critical_value numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with
  today as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  ops_scope as (
    select pa.* from public.processing_activities pa
     where pa.status in ('ativa', 'em_revisao')
       and (not p_scoped or public.in_my_areas(pa.area_id))
  ),
  -- Com p_area (foto por área, 048), cada item conta na área dele: operação e triagem pela própria
  -- área, fornecedor pela área do cadastro, risco por public._risk_area_id().
  ops as (select o.* from ops_scope o where p_area is null or o.area_id = p_area),
  ven_scope as (
    select v.* from public.vendors v
     where v.status <> 'encerrado'
       and (not p_scoped or public.can_see_vendor(v.id))
  ),
  ven as (select v.* from ven_scope v where p_area is null or v.area_id = p_area),
  links_scope as (
    select l.activity_id, l.vendor_id, o.has_sensitive, o.area_id
      from public.processing_activity_vendors l
      join ops_scope o on o.id = l.activity_id
     where l.ended_at is null
  ),
  links as (select lk.* from links_scope lk where p_area is null or lk.area_id = p_area),
  appetite as (
    select a.max_residual from public.risk_appetite a
     where a.category = 'privacidade' and a.status = 'vigente'
     order by a.decided_at desc nulls last limit 1
  ),
  operators as (
    select v.id, bool_or(lk.has_sensitive) as sensitive,
           (not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
            or v.next_review_at < (select d from today)) as lacking
      from ven v join links_scope lk on lk.vendor_id = v.id
     where v.privacy_role in ('operador', 'suboperador')
     group by v.id, v.next_review_at
  ),
  triage as (
    select extract(epoch from (s.concluded_at - s.created_at)) / 86400.0 as days
      from public.ripd_screenings s
     where s.status = 'concluida'
       and s.concluded_at >= now() - interval '90 days'
       and (not p_scoped or public.in_my_areas(s.area_id))
       and (p_area is null or s.area_id = p_area)
  )
  -- PRIV-01 v2 (074): legítimo interesse sem referência ao teste de balanceamento ou consentimento sem
  -- registro de coleta e revogação, sobre as operações com essas bases; recorte crítico = sensível ou criança
  select 'PRIV-01', count(*) filter (where x.missing)::numeric, count(*)::numeric,
         count(*) filter (where x.missing and (x.has_sensitive or x.has_children))::numeric
    from (select o.has_sensitive, o.has_children,
                 case o.legal_basis when 'legitimo_interesse' then nullif(btrim(o.lia_ref), '') is null
                                    else nullif(btrim(o.consent_evidence), '') is null end as missing
            from ops o where o.legal_basis in ('legitimo_interesse', 'consentimento')) x
  union all
  -- PRIV-02: operação viva sem triagem concluída; recorte crítico = sensível ou criança
  select 'PRIV-02', count(*) filter (where not x.done)::numeric, count(*)::numeric,
         count(*) filter (where not x.done and (x.has_sensitive or x.has_children))::numeric
    from (select o.has_sensitive, o.has_children,
                 exists (select 1 from public.ripd_screenings s where s.activity_id = o.id and s.status = 'concluida') as done
            from ops o) x
  union all
  -- PRIV-03: triagem de alto risco com o risco ainda aberto há mais de 90 dias
  select 'PRIV-03',
         count(*) filter (where s.concluded_at < now() - interval '90 days')::numeric,
         count(*)::numeric, null::numeric
    from public.ripd_screenings s
    join public.vendor_risks r on r.id = s.risk_id and r.source_ref = s.code  -- 104: cada risco conta uma vez
   where s.status = 'concluida' and s.result = 'alto_risco'
     and r.status in ('aberto', 'em_tratamento')
     and (not p_scoped or public.in_my_areas(s.area_id))
     and (p_area is null or s.area_id = p_area)
  union all
  -- PRIV-04: operador sem vínculo ativo em operação viva de qualquer área (092), igual ao detalhe
  select 'PRIV-04', count(*)::numeric, null::numeric, null::numeric
    from ven v
   where v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
     and not exists (select 1 from public.processing_activity_vendors l
                       join public.processing_activities pa on pa.id = l.activity_id
                      where l.vendor_id = v.id and l.ended_at is null and pa.status in ('ativa', 'em_revisao'))
  union all
  -- PRIV-05: dado pessoal sem papel; recorte crítico = Tier 1 ou crítico
  select 'PRIV-05', count(*)::numeric, null::numeric,
         count(*) filter (where v.tier = 1 or v.is_critical)::numeric
    from ven v
   where v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null
  union all
  -- PRIV-06: vínculo em operação sensível com fornecedor fora do tier de dado sensível
  select 'PRIV-06', count(*)::numeric, null::numeric, count(*)::numeric
    from links lk join ven_scope v on v.id = lk.vendor_id
   where lk.has_sensitive and v.t_data_type is distinct from 'sensivel'
  union all
  -- PRIV-07: operação viva sem revisão em 12 meses; recorte crítico = sensível ou criança
  select 'PRIV-07',
         count(*) filter (where o.reviewed_at is null or o.reviewed_at < (select d from today) - interval '12 months')::numeric,
         count(*)::numeric,
         count(*) filter (where (o.reviewed_at is null or o.reviewed_at < (select d from today) - interval '12 months')
                            and (o.has_sensitive or o.has_children))::numeric
    from ops o
  union all
  -- PRIV-08: risco de privacidade aberto acima do apetite vigente, sem aceite aprovado e válido
  select 'PRIV-08', n, null::numeric, n
    from (select case when not exists (select 1 from appetite) then null
                 else count(*) filter (where r.residual_score > (select max_residual from appetite)
                        and not exists (select 1 from public.risk_acceptances a
                                         where a.risk_id = r.id and a.status = 'aprovado'
                                           and a.valid_until >= (select d from today)))::numeric end as n
            from public.vendor_risks r
           where r.category = 'privacidade' and r.status in ('aberto', 'em_tratamento')
             and (not p_scoped or public.can_see_risk(r.id))
             and (p_area is null or public._risk_area_id(r.id) = p_area)) q
  union all
  -- PRIV-09: operador no ROPA sem decisão vigente ou com reavaliação vencida; crítico = sensível
  select 'PRIV-09', count(*) filter (where op.lacking)::numeric, count(*)::numeric,
         count(*) filter (where op.lacking and op.sensitive)::numeric
    from operators op
  union all
  -- PRIV-10: mediana, em dias, das triagens concluídas nos últimos 90 dias
  select 'PRIV-10', round((percentile_cont(0.5) within group (order by t.days))::numeric, 1),
         count(*)::numeric, null::numeric
    from triage t;
$function$;

-- 6. O que já existe: as concluídas antigas apontam para a seguinte. Rascunho antigo sem filled_by conta quem abriu.
do $$
begin
  perform private.op_set('app.ripd_conclude', 'on', true);
  update public.ripd_screenings s set superseded_by = n.next_id
    from (select id, lead(id) over (partition by activity_id order by concluded_at, code) as next_id
            from public.ripd_screenings where status = 'concluida') n
   where n.id = s.id and n.next_id is not null and s.superseded_by is null;
  perform private.op_set('app.ripd_conclude', 'off', true);
end $$;
