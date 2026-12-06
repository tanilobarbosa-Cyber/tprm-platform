-- =====================================================================
-- TPRM Platform - Migration 029: Security Advisor hardening
--
--   Supabase Security Advisor (06/12/2026): 0 errors; warnings reviewed.
--   Most "SECURITY DEFINER function executable" warnings are BY DESIGN:
--   every function checks the caller inside (role, MFA, token hash or
--   key hash) and RLS/triggers apply. See docs/security-advisor.md.
--
--   This migration removes what no app user ever needs to call through
--   the API (least privilege). These run only from pg_cron or the SQL
--   Editor, as the database owner, which keeps working:
--     * expire_risk_acceptances()   - daily pg_cron job
--     * rotate_outbox_key()         - admin, once, in SQL Editor
--     * rotate_scan_key()           - admin, once, in SQL Editor
--     * orphan_auth_users()         - admin audit, in SQL Editor
--   Plus Supabase's own rls_auto_enable() event-trigger helper, when it
--   exists: event triggers fire without EXECUTE, so nobody needs it.
--
-- SYNTHETIC DATA ONLY. Run in Supabase > SQL Editor, after 028.
-- =====================================================================

begin;

revoke execute on function public.expire_risk_acceptances() from authenticated, anon, public;
revoke execute on function public.rotate_outbox_key()       from authenticated, anon, public;
revoke execute on function public.rotate_scan_key()         from authenticated, anon, public;
revoke execute on function public.orphan_auth_users()       from authenticated, anon, public;

do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    execute 'revoke execute on function public.rls_auto_enable() from anon, authenticated, public';
  end if;
end;
$$;

commit;
