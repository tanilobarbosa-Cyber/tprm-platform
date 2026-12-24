-- 094 (UX-17h5): convidar de novo quando o convite de visitante venceu.
--
-- O problema: a tela diz "convide de novo", mas a invite_visitor recusava com "Já existe convite
-- aberto", porque o convite vencido (7 dias) sem uso continua sem used_at. A pré-autorização de
-- cadastro (signup_allowlist, 7 dias) tinha a mesma trava pelo índice único.
-- A correção: o convite vencido e a pré-autorização vencida saem antes do convite novo. Os dois
-- apagamentos ficam na trilha (gatilhos de auditoria das duas tabelas). Convite ainda válido segue barrado.
-- Base: a função da 063 (private.trusted_backend). Assinatura, dono e permissões não mudam.
create or replace function public.invite_visitor(p_email text, p_name text, p_days integer default 30)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_id uuid;
begin
  if not private.trusted_backend() and not public.is_admin() then
    raise exception 'Somente admin convida visitante';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'Acesso de visitante: de 1 a 30 dias';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'Este e-mail já tem conta. Use extend_visitor para renovar o acesso';
  end if;
  if exists (select 1 from public.vendor_contacts c where lower(c.email) = v_email) then
    raise exception 'Este e-mail é de contato de fornecedor';
  end if;
  -- Mesmo prazo da list_visitors (028): 7 dias sem uso = vencido.
  delete from public.visitor_invites i
   where lower(i.email) = v_email and i.used_at is null and i.created_at <= now() - interval '7 days';
  if exists (select 1 from public.visitor_invites i where lower(i.email) = v_email and i.used_at is null) then
    raise exception 'Já existe convite aberto para este e-mail';
  end if;
  delete from public.signup_allowlist a
   where lower(a.email) = v_email and a.used_at is null and a.expires_at <= now();
  insert into public.signup_allowlist (email, reason)
  values (v_email, 'Convite de visitante da demo (' || p_days || ' dias de acesso)');
  insert into public.visitor_invites (email, display_name, access_days)
  values (v_email, btrim(p_name), p_days)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.invite_visitor(text, text, integer) from public, anon;
grant execute on function public.invite_visitor(text, text, integer) to authenticated;
