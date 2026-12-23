-- =====================================================================
-- 088 · Solicitações iguais ao desenho (UX-17b, páginas 11 e 12)
--
--  1) "Vai tratar dados pessoais?" aceita "Não sei": a coluna passa a
--     aceitar nulo (nulo = não sei). Quem pede não precisa adivinhar.
--  2) start_vendor_assessment trata "Não sei" como "Sim" (conservador):
--     o fornecedor nasce com dado pessoal até o analista confirmar.
--     Base: a única definição, na migração 004.
--  3) Recusar avisa quem pediu: tipo novo 'solicitacao_recusada' no sino
--     (e no e-mail, como os outros avisos), com o motivo da recusa.
--     Lista de tipos: a da 086 mais o novo.
-- =====================================================================

begin;

-- 1. "Não sei" ------------------------------------------------------------------------------------
alter table public.vendor_requests alter column handles_personal_data drop not null;
comment on column public.vendor_requests.handles_personal_data is
  'Vai tratar dados pessoais? true = sim, false = não, nulo = quem pediu não sabe (tratado como sim na triagem).';

-- 2. Aceitar: "Não sei" vira dado pessoal (base: 004) ---------------------------------------------
create or replace function public.start_vendor_assessment(p_request uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.vendor_requests%rowtype;
  v_vendor uuid;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode iniciar a avaliação';
  end if;
  select * into v_req from public.vendor_requests where id = p_request for update;
  if v_req.id is null or v_req.status <> 'enviada' then
    raise exception 'Esta solicitação já foi triada';
  end if;

  insert into public.vendors (name, service_category, solution_type, status, request_id, area_id, is_demo, created_by,
                              t_data_type)
  values (v_req.vendor_name, left(v_req.service_description, 100), v_req.solution_type, 'em_due_diligence',
          v_req.id, v_req.area_id, v_req.is_demo, auth.uid(),
          -- UX-17b: "Não sei" (nulo) conta como dado pessoal até o analista confirmar.
          case when coalesce(v_req.handles_personal_data, true) then 'pessoal' else null end)
  returning id into v_vendor;

  update public.vendor_requests set status = 'em_avaliacao', vendor_id = v_vendor where id = p_request;
  return v_vendor;
end;
$$;

revoke all on function public.start_vendor_assessment(uuid) from public, anon;
grant execute on function public.start_vendor_assessment(uuid) to authenticated;

-- 3. Recusa avisa quem pediu -----------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente', 'ajuda_acesso', 'app_liberado', 'validade_proxima', 'solicitacao_recusada'));

create or replace function private.notify_request_refused()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'recusada' and old.status is distinct from 'recusada'
     and new.requester_id is not null
     and new.requester_id is distinct from auth.uid() then
    insert into public.notifications (user_id, kind, title, body, link, ref_id, dedupe_key)
    select p.user_id, 'solicitacao_recusada',
           left('Sua solicitação de ' || new.vendor_name || ' foi recusada', 200),
           left('Motivo: ' || coalesce(new.decision_note, ''), 500),
           '/painel/solicitacoes?aba=recusadas&id=' || new.id,
           new.id,
           'solicitacao:recusada:' || new.id
      from public.profiles p
     where p.user_id = new.requester_id
       and p.is_active
       and (p.access_expires_at is null or p.access_expires_at > now())
       and p.role not in ('visitante', 'auditor')
    on conflict (coalesce(contact_id, user_id), dedupe_key) where dedupe_key is not null do nothing;
  end if;
  return new;
end;
$$;
revoke all on function private.notify_request_refused() from public, anon, authenticated;

drop trigger if exists vendor_requests_notify_refused on public.vendor_requests;
create trigger vendor_requests_notify_refused
  after update of status on public.vendor_requests
  for each row execute function private.notify_request_refused();

commit;
