-- =====================================================================
-- 085 · UX-15c (item 29, ajuda no acesso; páginas 46-47 do desenho)
--
-- Quem perdeu o app autenticador e não tem app reserva pede ajuda na
-- própria tela do código. O administrador confere quem é a pessoa por
-- outro canal e libera um app novo (Tanilo escolheu em 23/12/2026; é como
-- Okta e Microsoft Entra fazem o "reset de MFA" pelo administrador).
--
--  1) Avisos novos: 'ajuda_acesso' (para os administradores) e
--     'app_liberado' (para a pessoa, também por e-mail: aviso de segurança).
--  2) request_access_help(): chamada SEM MFA (a pessoa só passou da senha),
--     um pedido aberto por pessoa (outro só depois que o administrador
--     resolver ou ler o aviso). Só avisa; não muda nenhum acesso.
--  3) reset_member_mfa(): só administrador com MFA, nunca para si mesmo,
--     com motivo. Apaga os apps autenticadores da pessoa e encerra as
--     sessões dela; no próximo login ela cadastra um app novo. Fica em
--     mfa_resets (só inclusão) e na trilha de auditoria.
--  4) member_access_info(): último acesso, se a pessoa tem app e se pediu
--     ajuda, só para o administrador (tela Áreas e pessoas).
-- =====================================================================

begin;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente', 'ajuda_acesso', 'app_liberado'));

-- Registro de cada liberação (quem, para quem, por quê). Só inclusão.
create table if not exists public.mfa_resets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  reset_by   uuid not null references auth.users (id),
  reason     text not null check (char_length(reason) between 10 and 500),
  factors    int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.mfa_resets enable row level security;
alter table public.mfa_resets force row level security;
revoke all on public.mfa_resets from anon, authenticated;
grant select on public.mfa_resets to authenticated;

drop policy if exists mfa_resets_select on public.mfa_resets;
create policy mfa_resets_select on public.mfa_resets
  for select to authenticated
  using ((select public.has_mfa()) and ((select public.is_admin()) or (select public.app_role()) = 'auditor'));

drop trigger if exists mfa_resets_audit on public.mfa_resets;
create trigger mfa_resets_audit
  after insert on public.mfa_resets
  for each row execute function public.audit_row_change();

create or replace function public.mfa_resets_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using message = 'mfa_resets é só de inclusão';
end;
$$;
drop trigger if exists mfa_resets_no_change on public.mfa_resets;
create trigger mfa_resets_no_change before update or delete on public.mfa_resets
  for each row execute function public.mfa_resets_append_only();

drop trigger if exists zz_block_visitor_writes on public.mfa_resets;
create trigger zz_block_visitor_writes before insert or update or delete on public.mfa_resets
  for each statement execute function public.block_visitor_writes();

-- 2) Pedido de ajuda: só avisa os administradores. Sem MFA de propósito
-- (quem perdeu o app só passou da senha). Limite: um pedido aberto por vez.
create or replace function public.request_access_help()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me   uuid := auth.uid();
  v_name text;
begin
  if v_me is null then
    raise exception using message = 'Entre com e-mail e senha para pedir ajuda';
  end if;
  select p.display_name into v_name
  from public.profiles p
  where p.user_id = v_me and p.is_active and p.role not in ('visitante')
    and (p.access_expires_at is null or p.access_expires_at > now());
  if v_name is null then
    return; -- sem perfil ativo da equipe: nada a avisar (resposta igual para não revelar nada)
  end if;
  if exists (select 1 from public.notifications n
             where n.kind = 'ajuda_acesso' and n.ref_id = v_me and n.read_at is null) then
    return;
  end if;
  insert into public.notifications (user_id, kind, title, body, link, ref_id)
  select a.user_id, 'ajuda_acesso',
         left('Pedido de ajuda no acesso: ' || v_name, 200),
         'Perdeu o app autenticador e não tem app reserva. Confirme quem é por outro canal antes de liberar um app novo.',
         '/painel/areas?pessoa=' || v_me::text, v_me
  from public.profiles a
  where a.role = 'admin' and a.is_active and a.user_id <> v_me;
end;
$$;
revoke all on function public.request_access_help() from public, anon;
grant execute on function public.request_access_help() to authenticated;

-- 3) Liberar um app novo: apaga os apps da pessoa e encerra as sessões dela.
create or replace function public.reset_member_mfa(p_user uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason  text := btrim(coalesce(p_reason, ''));
  v_factors int;
begin
  if auth.uid() is null or not public.has_mfa() or not public.is_admin() then
    raise exception using message = 'Só administrador, com MFA, libera um app novo';
  end if;
  if p_user = auth.uid() then
    raise exception using message = 'Você não libera o seu próprio app: peça a outro administrador';
  end if;
  if char_length(v_reason) < 10 then
    raise exception using message = 'Motivo da liberação: diga como confirmou quem é a pessoa';
  end if;
  if not exists (select 1 from public.profiles p
                 where p.user_id = p_user and p.is_active and p.role <> 'visitante') then
    raise exception using message = 'Pessoa não encontrada ou desativada';
  end if;

  delete from auth.mfa_factors f where f.user_id = p_user;
  get diagnostics v_factors = row_count;
  delete from auth.sessions s where s.user_id = p_user;

  insert into public.mfa_resets (user_id, reset_by, reason, factors)
  values (p_user, auth.uid(), left(v_reason, 500), v_factors);

  update public.notifications n set read_at = now()
  where n.kind = 'ajuda_acesso' and n.ref_id = p_user and n.read_at is null;

  insert into public.notifications (user_id, kind, title, body, link, ref_id)
  values (p_user, 'app_liberado', 'O administrador liberou um app autenticador novo',
          'No próximo login, cadastre o app pelo QR. Se não foi você que pediu, avise o administrador.',
          '/painel/conta', p_user);
end;
$$;
revoke all on function public.reset_member_mfa(uuid, text) from public, anon;
grant execute on function public.reset_member_mfa(uuid, text) to authenticated;

-- 4) Último acesso e se tem app: só administrador com MFA.
create or replace function public.member_access_info()
returns table (user_id uuid, last_sign_in_at timestamptz, has_app boolean, asked_help boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id, u.last_sign_in_at,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.user_id and f.status = 'verified'),
         exists (select 1 from public.notifications n
                 where n.kind = 'ajuda_acesso' and n.ref_id = p.user_id and n.read_at is null)
  from public.profiles p
  join auth.users u on u.id = p.user_id
  where public.has_mfa() and public.is_admin();
$$;
revoke all on function public.member_access_info() from public, anon;
grant execute on function public.member_access_info() to authenticated;

commit;
