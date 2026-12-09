-- 038: RBAC, contatos do fornecedor (passo 5 do I2b, docs/rbac.md).
--
-- Antes: a política vendor_contacts_select_member (migração 011) deixava qualquer membro ler
-- nome e e-mail dos contatos do portal, inclusive dono de risco, CISO, comitê e visitante.
-- Contato do portal é dado pessoal de terceiro (LGPD art. 6º III, necessidade) e quem precisa
-- dele é quem dá acesso ao portal e conversa com o fornecedor.
--
-- Depois (decisão registrada em docs/rbac.md, seção 3.1):
--   * lê:   analista e admin (dão acesso ao portal) e Encarregado (canal com o operador em
--           incidente e pedido de titular);
--   * não lê: dono de risco, CISO, comitê e visitante. O visitante fica de fora também na
--           demo, porque contato do portal pode ser e-mail real de quem testa o login.
--   * escrita sem mudança: só analista e admin (is_staff), como na 011.
-- O portal do fornecedor não muda: ele lê o próprio contato por current_vendor_contact()
-- (security definer). Idempotente.

begin;

create or replace function public.can_read_vendor_contacts()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() in ('admin', 'analyst', 'dpo');
$$;

revoke all on function public.can_read_vendor_contacts() from public, anon;
grant execute on function public.can_read_vendor_contacts() to authenticated;

drop policy if exists vendor_contacts_select_member on public.vendor_contacts;
drop policy if exists vendor_contacts_select on public.vendor_contacts;
create policy vendor_contacts_select on public.vendor_contacts
  for select to authenticated using ((select public.can_read_vendor_contacts()));

commit;

-- Conferência: deve mostrar só a política vendor_contacts_select para SELECT.
select policyname, cmd, qual from pg_policies
where schemaname = 'public' and tablename = 'vendor_contacts' order by cmd, policyname;
