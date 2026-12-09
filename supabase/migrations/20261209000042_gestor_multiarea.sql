-- 042: Gestor com várias áreas (decisão de Tanilo em 09/12/2026).
--
-- Antes: o dono de risco via só a área do próprio perfil (`my_area()`). No teste da 040, o
-- Gerente de RH, que também é gestor de Marketing, não via os fornecedores de Marketing.
-- Depois, visão por área (grupo):
--   * Todo dono de risco lotado numa área (perfil) vê os fornecedores, o ROPA e as triagens de
--     RIPD dela. Dois gestores da mesma área: os dois ficam lotados nela e os dois veem.
--   * O gestor da área (`business_areas.manager_id`) vê também as áreas que gere, mesmo lotado
--     em outra, e pode preencher triagem de RIPD delas.
--   * A responsabilidade (Accountable, no RACI) continua única: um dono do negócio por
--     fornecedor e um dono por risco. Visão não muda quem assina aceite nem quem responde.
--   * Delegação temporária com prazo (férias, ausência) fica no ROADMAP.
--   * Quem gere uma área passa a dar acesso; por isso a troca de gestor fica mais controlada:
--     só admin (RLS já exigia), só pela função set_area_manager(), com motivo obrigatório, que
--     fica na própria área e na trilha. Desativar o gestor limpa a área com motivo automático.
-- Trocar o gestor ou a área de alguém muda o acesso na hora; a mudança fica na trilha
-- (business_areas e profiles já são auditadas). Idempotente.

begin;

-- 1. Helper ------------------------------------------------------------------------------------
-- Áreas da pessoa: a do perfil e as que gere.
create or replace function public.in_my_areas(p_area uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_area is not null and (
    p_area = public.my_area()
    or exists (select 1 from public.business_areas a where a.id = p_area and a.manager_id = auth.uid())
  );
$$;

revoke all on function public.in_my_areas(uuid) from public, anon;
grant execute on function public.in_my_areas(uuid) to authenticated;

-- 2. Troca de gestor: só admin, só pela função, com motivo --------------------------------------
alter table public.business_areas
  add column if not exists manager_change_reason text check (char_length(manager_change_reason) <= 500),
  add column if not exists manager_changed_at    timestamptz;

create or replace function public.business_areas_manager_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.manager_change_reason := case when new.manager_id is not null then 'Gestor definido na criação da área' end;
    new.manager_changed_at := case when new.manager_id is not null then now() end;
    return new;
  end if;
  if new.manager_id is not distinct from old.manager_id then
    new.manager_change_reason := old.manager_change_reason; -- motivo só muda junto com o gestor
    new.manager_changed_at := old.manager_changed_at;
    return new;
  end if;
  new.manager_changed_at := now();
  if coalesce(current_setting('app.area_manager', true), 'off') = 'on' then
    return new; -- set_area_manager(): motivo já validado
  end if;
  if new.manager_id is null and not exists (
       select 1 from public.profiles p where p.user_id = old.manager_id and p.is_active) then
    new.manager_change_reason := 'Gestor desativado: área sem gestor até o admin definir outro';
    return new; -- deactivate_member()
  end if;
  if auth.uid() is null then
    if new.manager_change_reason is not distinct from old.manager_change_reason then
      new.manager_change_reason := 'Alterado pelo dono do banco (SQL Editor)';
    end if;
    return new;
  end if;
  raise exception 'Troca de gestor da área: use "Áreas e pessoas", com motivo';
end;
$$;

revoke all on function public.business_areas_manager_guard() from public, anon, authenticated;

drop trigger if exists business_areas_manager_guard on public.business_areas;
create trigger business_areas_manager_guard
  before insert or update on public.business_areas
  for each row execute function public.business_areas_manager_guard();

create or replace function public.set_area_manager(p_area uuid, p_manager uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode trocar o gestor da área';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 10 then
    raise exception 'Informe o motivo da troca de gestor (mínimo 10 caracteres)';
  end if;
  perform set_config('app.area_manager', 'on', true);
  update public.business_areas
     set manager_id = p_manager, manager_change_reason = left(btrim(p_reason), 500)
   where id = p_area and manager_id is distinct from p_manager;
  perform set_config('app.area_manager', 'off', true);
end;
$$;

revoke all on function public.set_area_manager(uuid, uuid, text) from public, anon;
grant execute on function public.set_area_manager(uuid, uuid, text) to authenticated;

-- 3. Fornecedores (040): área do perfil -> áreas que vê ----------------------------------------
create or replace function public.can_see_vendor(p_vendor uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member() and (
    public.app_role() <> 'risk_owner'
    or exists (
      select 1 from public.vendors v
      where v.id = p_vendor
        and (public.in_my_areas(v.area_id) or v.business_owner_id = auth.uid())
    )
    or exists (select 1 from public.vendor_risks r where r.vendor_id = p_vendor and r.risk_owner_id = auth.uid())
  );
$$;

-- 4. ROPA (036) ---------------------------------------------------------------------------------
drop policy if exists ropa_select on public.processing_activities;
create policy ropa_select on public.processing_activities
  for select to authenticated
  using (
    (select public.can_read_ropa_all())
    or ((select public.has_mfa()) and (select public.app_role()) = 'risk_owner' and public.in_my_areas(area_id))
  );

-- 5. Triagem de RIPD (037): leitura e preenchimento pelas áreas da pessoa -----------------
drop policy if exists ripd_select on public.ripd_screenings;
create policy ripd_select on public.ripd_screenings
  for select to authenticated
  using (
    (select public.can_read_ripd_all())
    or ((select public.has_mfa()) and (select public.app_role()) = 'risk_owner' and public.in_my_areas(area_id))
  );

create or replace function public.can_fill_ripd(p_area uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_mfa() and (
    public.app_role() in ('analyst', 'dpo')
    or (public.app_role() = 'risk_owner' and public.in_my_areas(p_area))
  );
$$;

commit;

-- Conferência: quem vê cada área (lotados + gestor). Área sem ninguém só é vista pela equipe.
select a.name as area, pm.display_name as gestor,
       (select string_agg(p.display_name, ', ' order by p.display_name) from public.profiles p
         where p.area_id = a.id and p.role = 'risk_owner' and p.is_active) as lotados
  from public.business_areas a
  left join public.profiles pm on pm.user_id = a.manager_id
 order by a.name;
