-- =====================================================================
-- Migração 078 (UX-3, itens 34 e 35 da revisão de UX): aviso de aprovação
-- pendente e dados para o e-mail com a marca.
--
-- Antes: CISO e comitê só descobriam uma exceção, um aceite de risco ou uma
-- proposta esperando por eles se abrissem a tela certa. O e-mail saía com o
-- assunto "[TPRM] ...", sem prazo, e o servidor não sabia de que tipo era o
-- aviso para escolher o texto do botão.
-- Mercado: ServiceNow (VRM e Policy Exceptions) e OneTrust avisam o aprovador
-- por e-mail com link para o item; a decisão é feita na plataforma. GOV.UK
-- Notify: assunto que diz o que é e até quando; um botão só.
--
-- Agora:
--  1) Tipo novo de aviso 'aprovacao_pendente', criado por gatilho quando
--     nasce algo que espera CISO, comitê ou dono do risco:
--       exceção ao veredito (decisão pendente) .......... CISO e comitê
--                                                        (fornecedor crítico: só comitê)
--       aceite de risco, por nível exigido ............ dono do risco, CISO, comitê
--       queda grande do risco (revisão pendente) ...... CISO e comitê
--       controle obrigatório proposto ................. CISO e comitê
--       apetite de risco proposto ..................... comitê
--       versão nova do modelo do scorecard ............ comitê
--     Quem pediu nunca recebe o próprio pedido (segregação de funções), e só
--     pessoas ativas, com acesso dentro da validade, recebem. O aviso só leva
--     o link: aprovar continua exigindo login com MFA na plataforma.
--  2) claim_email_outbox devolve também o tipo do aviso e o prazo (da
--     avaliação ou da ação), para o servidor montar o assunto com o prazo e
--     o botão certo. Nada muda em quem recebe nem no limite diário.
-- =====================================================================

begin;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente'));

-- Avisa todas as pessoas ativas dos papéis pedidos, menos quem pediu.
create or replace function private.notify_approvers(
  p_roles text[], p_exclude uuid, p_vendor uuid, p_title text, p_body text, p_link text, p_ref uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, vendor_id, kind, title, body, link, ref_id)
  select p.user_id, p_vendor, 'aprovacao_pendente', left(p_title, 200), left(p_body, 500), p_link, p_ref
  from public.profiles p
  where p.role = any (p_roles)
    and p.is_active
    and (p.access_expires_at is null or p.access_expires_at > now())
    and p.user_id is distinct from p_exclude;
$$;
revoke all on function private.notify_approvers(text[], uuid, uuid, text, text, text, uuid) from public, anon, authenticated;

create or replace function private.vendor_name(p_vendor uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select name from public.vendors where id = p_vendor), 'fornecedor'); $$;
revoke all on function private.vendor_name(uuid) from public, anon, authenticated;

-- Exceção ao veredito.
create or replace function private.vendor_decisions_notify_approvers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_critical boolean;
begin
  if new.status <> 'pendente' or (tg_op = 'UPDATE' and old.status = 'pendente') then
    return null;
  end if;
  select coalesce(is_critical, false) into v_critical from public.vendors where id = new.vendor_id;
  perform private.notify_approvers(
    case when v_critical then array['committee'] else array['ciso', 'committee'] end,
    new.decided_by, new.vendor_id,
    'Exceção para aprovar: ' || private.vendor_name(new.vendor_id),
    'Veredito calculado: ' || initcap(replace(coalesce(new.computed_verdict, '-'), '_', ' ')) || '. Pedido: '
      || initcap(replace(coalesce(new.verdict, '-'), '_', ' ')) || '. A decisão é feita na plataforma, com seu login.',
    '/painel/fornecedores/' || new.vendor_id || '/perfil-risco', new.id);
  return null;
end;
$$;
drop trigger if exists vendor_decisions_notify_approvers on public.vendor_decisions;
create trigger vendor_decisions_notify_approvers
  after insert or update of status on public.vendor_decisions
  for each row execute function private.vendor_decisions_notify_approvers();

-- Aceite de risco: um aviso por nível exigido.
create or replace function private.risk_acceptances_notify_approvers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_risk public.vendor_risks%rowtype;
  v_title text;
  v_body text;
begin
  if new.status <> 'pendente' or (tg_op = 'UPDATE' and old.status = 'pendente') then
    return null;
  end if;
  select * into v_risk from public.vendor_risks where id = new.risk_id;
  v_title := 'Aceite de risco para assinar: ' || private.vendor_name(v_risk.vendor_id);
  v_body := 'Risco "' || left(coalesce(v_risk.title, ''), 120) || '", válido até '
    || to_char(new.valid_until, 'DD/MM/YYYY') || '. A assinatura é feita na plataforma, com seu login.';
  if 'owner' = any (new.required_levels) and v_risk.risk_owner_id is distinct from new.requested_by
     and v_risk.risk_owner_id is distinct from v_risk.created_by then
    perform public.notify_user(v_risk.risk_owner_id, v_risk.vendor_id, 'aprovacao_pendente', v_title, v_body,
                               '/painel/riscos/aceites', new.id);
  end if;
  if 'ciso' = any (new.required_levels) then
    perform private.notify_approvers(array['ciso'], new.requested_by, v_risk.vendor_id, v_title, v_body,
                                     '/painel/riscos/aceites', new.id);
  end if;
  if 'committee' = any (new.required_levels) then
    perform private.notify_approvers(array['committee'], new.requested_by, v_risk.vendor_id, v_title, v_body,
                                     '/painel/riscos/aceites', new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists risk_acceptances_notify_approvers on public.risk_acceptances;
create trigger risk_acceptances_notify_approvers
  after insert or update of status on public.risk_acceptances
  for each row execute function private.risk_acceptances_notify_approvers();

-- Queda grande do risco (G-04).
create or replace function private.risk_review_requests_notify_approvers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor uuid;
  v_title text;
begin
  if tg_op <> 'INSERT' or new.status <> 'pendente' then
    return null;
  end if;
  select vendor_id, title into v_vendor, v_title from public.vendor_risks where id = new.risk_id;
  perform private.notify_approvers(array['ciso', 'committee'], new.requested_by, v_vendor,
    'Queda de risco para aprovar: ' || private.vendor_name(v_vendor),
    'Risco "' || left(coalesce(v_title, ''), 120) || '": pedido para baixar o risco. A decisão é feita na plataforma, com seu login.',
    '/painel/fornecedores/' || v_vendor, new.id);
  return null;
end;
$$;
drop trigger if exists risk_review_requests_notify_approvers on public.risk_review_requests;
create trigger risk_review_requests_notify_approvers
  after insert on public.risk_review_requests
  for each row execute function private.risk_review_requests_notify_approvers();

-- Controle obrigatório proposto.
create or replace function private.mandatory_controls_notify_approvers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if new.status <> 'proposto' or (tg_op = 'UPDATE' and old.status = 'proposto') then
    return null;
  end if;
  select code into v_code from public.controls where id = new.control_id;
  perform private.notify_approvers(array['ciso', 'committee'], new.proposed_by, null,
    'Controle obrigatório para aprovar: ' || coalesce(v_code, 'controle'),
    'Proposta de tornar o controle obrigatório. A decisão é feita na plataforma, com seu login.',
    '/painel/biblioteca', new.id);
  return null;
end;
$$;
drop trigger if exists mandatory_controls_notify_approvers on public.mandatory_controls;
create trigger mandatory_controls_notify_approvers
  after insert or update of status on public.mandatory_controls
  for each row execute function private.mandatory_controls_notify_approvers();

-- Apetite de risco proposto.
create or replace function private.risk_appetite_notify_approvers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'proposto' or (tg_op = 'UPDATE' and old.status = 'proposto') then
    return null;
  end if;
  perform private.notify_approvers(array['committee'], new.proposed_by, null,
    'Apetite de risco para aprovar: ' || replace(coalesce(new.category, ''), '_', ' '),
    'Proposta de apetite de risco. A decisão é feita na plataforma, com seu login.',
    '/painel/riscos/apetite', new.id);
  return null;
end;
$$;
drop trigger if exists risk_appetite_notify_approvers on public.risk_appetite;
create trigger risk_appetite_notify_approvers
  after insert or update of status on public.risk_appetite
  for each row execute function private.risk_appetite_notify_approvers();

-- Versão nova do modelo do scorecard.
create or replace function private.scorecard_model_proposals_notify_approvers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' or new.status <> 'pendente' then
    return null;
  end if;
  perform private.notify_approvers(array['committee'], new.proposed_by, null,
    'Modelo do scorecard para aprovar: proposta sobre ' || new.base_version,
    'O CISO propôs uma versão nova do modelo. A decisão é feita na plataforma, com seu login.',
    '/painel/modelo-scorecard', new.id);
  return null;
end;
$$;
drop trigger if exists scorecard_model_proposals_notify_approvers on public.scorecard_model_proposals;
create trigger scorecard_model_proposals_notify_approvers
  after insert on public.scorecard_model_proposals
  for each row execute function private.scorecard_model_proposals_notify_approvers();

-- claim_email_outbox: mesmo corpo da 013, mais tipo e prazo. A troca do tipo
-- de retorno exige drop e create; os grants voltam iguais.
drop function if exists public.claim_email_outbox(text, int);
create function public.claim_email_outbox(p_key text, p_limit int default 20)
returns table (id uuid, recipient text, subject text, body text, link text, kind text, due date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_left int;
begin
  if not public.outbox_key_ok(p_key) then
    raise exception using message = 'Chave da fila inválida';
  end if;

  -- Skip what must never leave: synthetic domains, inactive contacts, old items.
  update public.notifications n
     set email_status = 'ignorado', emailed_at = now()
   where n.emailed_at is null
     and (n.created_at < now() - interval '3 days'
          or exists (select 1 from public.vendor_contacts c where c.id = n.contact_id
                     and (not c.active or c.email ~* '(@example\.(com|org|net)|\.(test|invalid|example|localhost))$'))
          or exists (select 1 from auth.users u where u.id = n.user_id
                     and coalesce(u.email, '') ~* '(@example\.(com|org|net)|\.(test|invalid|example|localhost))$')
          or n.email_attempts >= 3);

  select greatest(0, 400 - count(*)) into v_left
  from public.notifications where email_status = 'enviado' and emailed_at > now() - interval '1 day';

  return query
  with picked as (
    select n.id from public.notifications n
    where n.emailed_at is null
      and (n.email_claimed_at is null or n.email_claimed_at < now() - interval '10 minutes')
    order by n.created_at
    limit least(greatest(p_limit, 0), 50, v_left)
    for update skip locked
  ), claimed as (
    update public.notifications n
       set email_claimed_at = now(), email_attempts = n.email_attempts + 1
      from picked where n.id = picked.id
    returning n.*
  )
  select c.id,
         coalesce(vc.email, u.email)::text,
         c.title,
         coalesce(c.body, ''),
         c.link,
         c.kind,
         coalesce(a.due_date, ra.due_date)
  from claimed c
  left join public.vendor_contacts vc on vc.id = c.contact_id
  left join auth.users u on u.id = c.user_id
  left join public.assessments a
         on a.id = c.ref_id and c.kind in ('questionario_enviado', 'questionario_devolvido', 'prazo_proximo')
  left join public.remediation_actions ra
         on ra.id = c.ref_id and c.kind in ('acao_nova', 'acao_devolvida', 'prazo_proximo')
  where coalesce(vc.email, u.email) is not null;
end;
$$;
revoke all on function public.claim_email_outbox(text, int) from public;
grant execute on function public.claim_email_outbox(text, int) to anon, authenticated;

commit;
