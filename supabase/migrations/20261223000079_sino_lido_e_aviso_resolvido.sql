-- =====================================================================
-- Migração 079 (UX-3b): aviso lido ao abrir e aviso de aprovação que sai
-- sozinho quando o pedido é decidido.
--
-- Antes (achado na homologação da 078, em 22/12/2026): abrir um aviso não o
-- marcava como lido (só o "Marcar como lidas" marcava todos), e o aviso de
-- aprovação continuava no sino do comitê depois que o CISO cancelou a
-- proposta, levando a uma tela sem nada para decidir.
-- Mercado: GitHub, Jira e a fila de aprovações do ServiceNow marcam o aviso
-- como lido ao abrir e tiram da fila o pedido que já foi decidido.
--
-- Agora:
--  1) mark_notification_read(id): marca só aquele aviso, e só se for da
--     pessoa (equipe com MFA ou contato do fornecedor). Devolve o link
--     gravado no aviso; o app nunca usa um link vindo do navegador.
--  2) Gatilho nas seis tabelas de pedido da 078: quando o pedido sai de
--     "pendente" ou "proposto" (aprovado, recusado, cancelado, vencido...),
--     os avisos 'aprovacao_pendente' dele ficam como lidos.
--     Os avisos de pedidos que já tinham sido decididos antes desta migração
--     também ficam como lidos.
--  3) Título do aviso de apetite com o nome da categoria ("Segurança", não
--     "seguranca"), como na tela (lib/vendors/labels.ts). Redefinida a partir
--     da 078, a versão mais recente.
--  Nada é apagado: o aviso continua no banco, só com read_at preenchido.
-- =====================================================================

begin;

create or replace function public.mark_notification_read(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_c    public.vendor_contacts%rowtype;
  v_link text;
begin
  if v_uid is null or p_id is null then
    return null;
  end if;
  if exists (select 1 from public.profiles where user_id = v_uid) then
    if not public.has_mfa() then
      return null;
    end if;
    update public.notifications set read_at = coalesce(read_at, now())
     where id = p_id and user_id = v_uid
     returning link into v_link;
  else
    v_c := public.current_vendor_contact();
    if v_c.id is null then
      return null;
    end if;
    update public.notifications set read_at = coalesce(read_at, now())
     where id = p_id and contact_id = v_c.id
     returning link into v_link;
  end if;
  return v_link;
end;
$$;
revoke all on function public.mark_notification_read(uuid) from public, anon;
grant execute on function public.mark_notification_read(uuid) to authenticated;

-- Pedido decidido: o aviso de aprovação dele vira lido para todos que o receberam.
create or replace function private.close_approval_notices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status in ('pendente', 'proposto') and new.status is distinct from old.status then
    update public.notifications set read_at = now()
     where kind = 'aprovacao_pendente' and ref_id = new.id and read_at is null;
  end if;
  return null;
end;
$$;
revoke all on function private.close_approval_notices() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['vendor_decisions', 'risk_acceptances', 'risk_review_requests',
                           'mandatory_controls', 'risk_appetite', 'scorecard_model_proposals'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_close_approval_notices', t);
    execute format('create trigger %I after update of status on public.%I for each row '
                   'execute function private.close_approval_notices()', t || '_close_approval_notices', t);
  end loop;
end;
$$;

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
    'Apetite de risco para aprovar: ' || case new.category
      when 'seguranca' then 'Segurança'
      when 'privacidade' then 'Privacidade'
      when 'continuidade' then 'Continuidade'
      when 'concentracao' then 'Concentração em terceiro'
      when 'regulatorio' then 'Regulatório'
      else replace(coalesce(new.category, ''), '_', ' ') end,
    'Proposta de apetite de risco. A decisão é feita na plataforma, com seu login.',
    '/painel/riscos/apetite', new.id);
  return null;
end;
$$;
revoke all on function private.risk_appetite_notify_approvers() from public, anon, authenticated;

-- Avisos que já estavam no sino de pedidos decididos antes desta migração (ex.: a proposta
-- cancelada na homologação da 078) ficam como lidos.
update public.notifications n set read_at = now()
 where n.kind = 'aprovacao_pendente' and n.read_at is null
   and (exists (select 1 from public.vendor_decisions x where x.id = n.ref_id and x.status <> 'pendente')
     or exists (select 1 from public.risk_acceptances x where x.id = n.ref_id and x.status <> 'pendente')
     or exists (select 1 from public.risk_review_requests x where x.id = n.ref_id and x.status <> 'pendente')
     or exists (select 1 from public.mandatory_controls x where x.id = n.ref_id and x.status <> 'proposto')
     or exists (select 1 from public.risk_appetite x where x.id = n.ref_id and x.status <> 'proposto')
     or exists (select 1 from public.scorecard_model_proposals x where x.id = n.ref_id and x.status <> 'pendente'));

-- Avisos antigos de apetite que ainda estão no sino ganham o mesmo nome.
update public.notifications n
   set title = 'Apetite de risco para aprovar: ' || case split_part(n.title, ': ', 2)
      when 'seguranca' then 'Segurança' when 'privacidade' then 'Privacidade'
      when 'continuidade' then 'Continuidade' when 'concentracao' then 'Concentração em terceiro'
      when 'regulatorio' then 'Regulatório' else split_part(n.title, ': ', 2) end
 where n.kind = 'aprovacao_pendente' and n.title like 'Apetite de risco para aprovar: %';

create index if not exists notifications_ref_idx on public.notifications (ref_id)
  where kind = 'aprovacao_pendente' and read_at is null;

commit;
