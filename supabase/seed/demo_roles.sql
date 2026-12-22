-- =====================================================================
-- TPRM Platform - DEMO ROLES (after migration 003; the dpo row needs 034, the auditor row needs 064). FICTITIOUS USERS ONLY.
--
-- 1) Create these users first in Supabase > Authentication > Users >
--    Add user > Create new user, with "Auto Confirm User" checked:
--      analista@example.com         (TPRM analyst: decides vendors since migration 051)
--      dono.rh@example.com          (risk owner)
--      dono.compras@example.com     (risk owner)
--      ciso@example.com             (CISO)
--      comite@example.com           (committee / board)
--      encarregado@example.com      (Encarregado / DPO, migration 034)
--      dono.ti@example.com          (risk owner, manager of TI and Operações)
--      dono.financeiro@example.com  (risk owner, manager of Financeiro)
--      dono.juridico@example.com    (risk owner, manager of Jurídico)
--      auditor@example.com          (auditor, read-only with the audit trail, migration 064)
--    example.com is a reserved domain: no e-mail is ever delivered.
--    With the "Before User Created" hook on (migration 014), release each
--    e-mail first in signup_allowlist (see docs/demo/promocao-i2b.md,
--    step 3), or Auth refuses the new user.
--    Use strong, unique passwords and keep them in your password manager.
--    Each user enrolls MFA on first login (required for any access).
-- 2) Run this script in SQL Editor. It is safe to run more than once.
-- =====================================================================

begin;

insert into public.profiles (user_id, role, display_name)
select u.id, x.role, x.display_name
from auth.users u
join (values
  ('analista@example.com', 'analyst', 'Analista de TPRM (fictício)'),
  ('dono.rh@example.com', 'risk_owner', 'Gerente de RH (fictício)'),
  ('dono.compras@example.com', 'risk_owner', 'Gerente de Compras (fictício)'),
  ('ciso@example.com', 'ciso', 'CISO (fictício)'),
  ('comite@example.com', 'committee', 'Comitê de riscos (fictício)'),
  ('encarregado@example.com', 'dpo', 'Encarregado de dados (fictício)'),
  ('dono.ti@example.com', 'risk_owner', 'Gerente de TI (fictício)'),
  ('dono.financeiro@example.com', 'risk_owner', 'Gerente Financeiro (fictício)'),
  ('dono.juridico@example.com', 'risk_owner', 'Coordenador Jurídico (fictício)'),
  ('auditor@example.com', 'auditor', 'Auditoria interna (fictício)')
) as x(email, role, display_name) on lower(u.email) = x.email
on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name;

-- Give every open demo risk a risk owner (alternating between the two owners).
with owners as (
  select p.user_id, row_number() over (order by p.display_name) - 1 as n, count(*) over () as total
  from public.profiles p where p.role = 'risk_owner'
), risks as (
  select r.id, row_number() over (order by r.created_at, r.id) - 1 as n
  from public.vendor_risks r join public.vendors v on v.id = r.vendor_id
  where v.is_demo and r.risk_owner_id is null and r.status <> 'encerrado'
)
update public.vendor_risks t
set risk_owner_id = o.user_id
from risks r join owners o on o.n = r.n % o.total
where t.id = r.id;

commit;

select p.display_name, p.role from public.profiles p order by p.role, p.display_name;
