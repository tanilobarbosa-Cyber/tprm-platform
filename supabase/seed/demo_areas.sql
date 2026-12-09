-- =====================================================================
-- TPRM Platform - DEMO AREAS, OWNERS AND REQUESTS (after migration 004
-- and demo_roles.sql). FICTITIOUS DATA ONLY.
--
-- * creates 8 fictitious business areas and their managers, at most
--   two areas per manager and no area without one (step 6 of I2b,
--   09/12/2026): Gerente de RH -> RH, Marketing; Gerente de Compras ->
--   Compras, Facilities; Gerente de TI -> TI, Operações; Gerente
--   Financeiro -> Financeiro; Coordenador Jurídico -> Jurídico.
--   Concentrating many areas in one manager widens what that person
--   sees (migration 042), so the demo keeps it spread out.
-- * links each demo vendor to its area: the business owner is filled
--   automatically with the area manager (rule of migration 004)
-- * open demo risks follow the vendor's business owner
-- * 3 demo hiring requests (2 waiting for triage, 1 refused)
--
-- Run in Supabase > SQL Editor. Safe to run more than once. If you
-- re-run demo_seed.sql, run this script again afterwards.
-- =====================================================================

begin;

insert into public.business_areas (name)
values ('RH'), ('Compras'), ('Financeiro'), ('TI'), ('Jurídico'), ('Operações'), ('Marketing'), ('Facilities')
on conflict (name) do nothing;

update public.business_areas a
set manager_id = u.id
from auth.users u
join (values
  ('dono.rh@example.com', 'RH'),
  ('dono.rh@example.com', 'Marketing'),
  ('dono.compras@example.com', 'Compras'),
  ('dono.compras@example.com', 'Facilities'),
  ('dono.ti@example.com', 'TI'),
  ('dono.ti@example.com', 'Operações'),
  ('dono.financeiro@example.com', 'Financeiro'),
  ('dono.juridico@example.com', 'Jurídico')
) as x(email, area) on lower(u.email) = x.email
where a.name = x.area
  and a.manager_id is distinct from u.id;

-- People belong to an area too.
update public.profiles p
set area_id = a.id
from auth.users u
join (values ('dono.rh@example.com', 'RH'), ('dono.compras@example.com', 'Compras'),
             ('dono.ti@example.com', 'TI'), ('dono.financeiro@example.com', 'Financeiro'),
             ('dono.juridico@example.com', 'Jurídico')) as x(email, area)
  on lower(u.email) = x.email
join public.business_areas a on a.name = x.area
where p.user_id = u.id;

-- Demo vendors: area from the old free-text "internal_owner".
-- The business owner is filled by the trigger (area manager).
update public.vendors v
set area_id = a.id, business_owner_id = null
from public.business_areas a
where v.is_demo and a.name = case v.internal_owner
  when 'Gerência de RH (fictícia)'       then 'RH'
  when 'Compras (fictícia)'              then 'Compras'
  when 'Gerência Financeira (fictícia)'  then 'Financeiro'
  when 'Gerência de TI (fictícia)'       then 'TI'
  when 'Jurídico (fictícia)'             then 'Jurídico'
  when 'Operações (fictícia)'            then 'Operações'
  when 'Marketing (fictícia)'            then 'Marketing'
  when 'Facilities (fictícia)'           then 'Facilities'
end;

-- Open demo risks follow the vendor's business owner.
update public.vendor_risks r
set risk_owner_id = v.business_owner_id
from public.vendors v
where v.id = r.vendor_id and v.is_demo and r.status <> 'encerrado'
  and r.risk_owner_id is distinct from v.business_owner_id;

-- Demo hiring requests.
delete from public.vendor_requests where is_demo;

insert into public.vendor_requests
  (requester_id, area_id, vendor_name, service_description, business_need, solution_type,
   handles_personal_data, expected_start, status, decision_note, is_demo, created_at)
select u.id, a.id, x.vendor, x.descr, x.need, x.sol, x.pd, current_date + x.start_in, x.status, x.note, true,
       now() - x.ago
from (values
  ('dono.rh@example.com', 'RH', 'Ômega Treinamentos Ltda',
   'Plataforma SaaS fictícia de treinamentos obrigatórios para colaboradores',
   'Substituir planilhas de controle de treinamentos e emitir certificados', 'saas', true, 30,
   'enviada', null, interval '2 days'),
  ('dono.compras@example.com', 'Compras', 'Psi Cotações S.A.',
   'Conector fictício entre o portal de cotações e o ERP',
   'Reduzir digitação manual de pedidos de compra', 'conector', false, 60,
   'enviada', null, interval '5 hours'),
  ('dono.rh@example.com', 'Marketing', 'Rô Eventos Ltda',
   'Agência fictícia para organização de evento anual',
   'Evento institucional com inscrição de convidados', 'servico', true, 45,
   'recusada', 'Já existe contrato vigente com fornecedor equivalente (fictício).', interval '10 days')
) as x(email, area, vendor, descr, need, sol, pd, start_in, status, note, ago)
join auth.users u on lower(u.email) = x.email
join public.business_areas a on a.name = x.area;

commit;

select a.name as area, coalesce(p.display_name, '(sem gestor)') as gestor,
       count(v.id) as fornecedores_demo
from public.business_areas a
left join public.profiles p on p.user_id = a.manager_id
left join public.vendors v on v.area_id = a.id and v.is_demo
group by a.name, p.display_name
order by a.name;
