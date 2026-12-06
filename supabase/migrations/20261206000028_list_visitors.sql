-- =====================================================================
-- TPRM Platform - Migration 028: list visitors for the admin screen
--
--   The admin invites, renews and ends visitor access in
--   Configuração > Visitantes (invite_visitor / extend_visitor, 027).
--   This function feeds the list: open invites and accounts, with
--   expiry and last access. Admin with MFA only; everyone else gets
--   zero rows. Visitor e-mails never reach any other role.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 027.
-- =====================================================================

begin;

create or replace function public.list_visitors()
returns table (email text, display_name text, status text, access_expires_at timestamptz,
               last_access timestamptz, invited_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email), p.display_name,
         case when p.access_expires_at > now() and p.is_active then 'ativo' else 'encerrado' end,
         p.access_expires_at,
         (select max(a.at) from public.access_log a where a.user_id = p.user_id),
         p.created_at
  from public.profiles p join auth.users u on u.id = p.user_id
  where p.role = 'visitante' and public.is_admin()
  union all
  select i.email, i.display_name,
         case when i.created_at > now() - interval '7 days' then 'convite_aberto' else 'convite_vencido' end,
         null, null, i.created_at
  from public.visitor_invites i
  where i.used_at is null and public.is_admin()
  order by 6 desc;
$$;

revoke all on function public.list_visitors() from public, anon;
grant execute on function public.list_visitors() to authenticated;

commit;
