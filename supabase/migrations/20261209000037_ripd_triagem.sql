-- 037: triagem de RIPD ligada ao ROPA, gerando risco no registro; e vínculo
-- operação × fornecedor encerrado com motivo em vez de apagado.
--
-- Passo 4 da sequência do I2b (ROADMAP). Texto e critérios próprios, a partir de:
--   * LGPD art. 5º XVII (relatório de impacto) e art. 38 (a ANPD pode exigir o RIPD);
--   * Resolução CD/ANPD nº 2/2022, art. 4º: tratamento de alto risco = pelo menos um
--     critério geral E pelo menos um critério específico:
--       gerais:     (a) larga escala; (b) pode afetar significativamente interesses e
--                   direitos fundamentais dos titulares;
--       específicos: (a) tecnologia emergente ou inovadora; (b) vigilância ou controle
--                   de zona acessível ao público; (c) decisão tomada unicamente por
--                   tratamento automatizado, inclusive perfil; (d) dado sensível ou de
--                   criança, adolescente ou idoso.
--   A triagem diz se o RIPD é recomendado; o RIPD completo fica para depois (ROADMAP).
--
-- Acesso (docs/rbac.md, seção 4):
--   * preenche o rascunho: analista, Encarregado, dono de risco (só operação da própria área);
--   * conclui com parecer: só o Encarregado (dpo), com MFA;
--   * lê: admin, analista, Encarregado, CISO, comitê, visitante (demo); dono de risco, a própria área;
--     a triagem guarda código, nome e área da operação, então CISO e comitê não precisam ler o ROPA;
--   * ninguém apaga; triagem concluída não muda (abre-se outra).
-- Ao concluir com resultado "alto risco", o banco cria o risco (origem privacidade,
-- categoria privacidade, dono = gestor da área da operação) e liga à triagem.
-- Idempotente.

-- =========================================================================================
-- Parte A: vínculo operação × fornecedor encerrado com motivo (corrige o "Remover" da 036)
-- =========================================================================================
alter table public.processing_activity_vendors add column if not exists ended_at timestamptz;
alter table public.processing_activity_vendors add column if not exists ended_by uuid;
alter table public.processing_activity_vendors add column if not exists end_reason text
  check (end_reason is null or char_length(end_reason) between 10 and 500);

-- The pair (activity, vendor) is unique only while active, so a vendor can come back later.
alter table public.processing_activity_vendors drop constraint if exists processing_activity_vendors_pkey;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'processing_activity_vendors_id_pkey') then
    alter table public.processing_activity_vendors add constraint processing_activity_vendors_id_pkey primary key (id);
  end if;
end $$;
create unique index if not exists processing_activity_vendors_active_uq
  on public.processing_activity_vendors (activity_id, vendor_id) where ended_at is null;

create or replace function public.processing_activity_vendors_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role text;
begin
  if tg_op = 'INSERT' then
    select privacy_role into v_role from public.vendors where id = new.vendor_id;
    if v_role is null then
      raise exception 'ROPA: classifique o papel do fornecedor no tratamento antes de ligá-lo à operação';
    end if;
    if v_role = 'nao_trata' then
      raise exception 'ROPA: o fornecedor está classificado como "não trata dado pessoal"';
    end if;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.ended_at := null;
    new.ended_by := null;
    new.end_reason := null;
    return new;
  end if;

  -- UPDATE: the only change allowed is ending an active link, once, with a reason.
  if old.ended_at is not null then
    raise exception 'ROPA: este vínculo já foi encerrado; ligue o fornecedor de novo se voltar a participar';
  end if;
  if new.activity_id is distinct from old.activity_id or new.vendor_id is distinct from old.vendor_id
     or new.shared_data is distinct from old.shared_data or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at or new.id is distinct from old.id then
    raise exception 'ROPA: o vínculo não é editado; encerre e ligue de novo';
  end if;
  if new.ended_at is null then
    raise exception 'ROPA: o vínculo não é editado; encerre e ligue de novo';
  end if;
  if coalesce(char_length(btrim(new.end_reason)), 0) < 10 then
    raise exception 'ROPA: informe o motivo para retirar o fornecedor da operação (mínimo 10 caracteres)';
  end if;
  new.ended_at := now();
  new.ended_by := auth.uid();
  return new;
end;
$$;

-- No more DELETE from the app: a link is ended with a reason (the trail keeps who, when and why).
drop policy if exists ropa_vendors_delete on public.processing_activity_vendors;
revoke delete on public.processing_activity_vendors from authenticated;
grant update (ended_at, end_reason) on public.processing_activity_vendors to authenticated;
drop policy if exists ropa_vendors_update on public.processing_activity_vendors;
create policy ropa_vendors_update on public.processing_activity_vendors
  for update to authenticated using ((select public.can_edit_ropa())) with check ((select public.can_edit_ropa()));

-- =========================================================================================
-- Parte B: triagem de RIPD
-- =========================================================================================
create or replace function public.can_read_ripd_all()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() in ('admin', 'analyst', 'dpo', 'ciso', 'committee', 'visitante');
$$;

-- Who may fill a draft for this activity: analyst and Encarregado for any; risk owner for own area.
create or replace function public.can_fill_ripd(p_area uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_mfa() and (
    public.app_role() in ('analyst', 'dpo')
    or (public.app_role() = 'risk_owner' and p_area = public.my_area())
  );
$$;

revoke all on function public.can_read_ripd_all() from public, anon;
revoke all on function public.can_fill_ripd(uuid) from public, anon;
grant execute on function public.can_read_ripd_all() to authenticated;
grant execute on function public.can_fill_ripd(uuid) to authenticated;

create sequence if not exists public.ripd_screenings_code_seq;

create table if not exists public.ripd_screenings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  activity_id uuid not null references public.processing_activities(id),
  -- Snapshot of the operation, so CISO and committee read the screening without reading the ROPA.
  activity_code text not null,
  activity_name text not null,
  area_id uuid not null references public.business_areas(id),
  -- Resolução CD/ANPD nº 2/2022, art. 4º
  g_large_scale boolean not null default false,
  g_significant_effect boolean not null default false,
  s_new_technology boolean not null default false,
  s_public_monitoring boolean not null default false,
  s_automated_decision boolean not null default false,
  s_sensitive_or_vulnerable boolean not null default false,
  justification text not null check (char_length(justification) between 20 and 3000),
  result text generated always as (
    case when (g_large_scale or g_significant_effect)
          and (s_new_technology or s_public_monitoring or s_automated_decision or s_sensitive_or_vulnerable)
         then 'alto_risco' else 'sem_alto_risco' end
  ) stored,
  status text not null default 'rascunho' check (status in ('rascunho', 'concluida')),
  dpo_opinion text check (dpo_opinion is null or char_length(dpo_opinion) between 20 and 3000),
  concluded_by uuid,
  concluded_at timestamptz,
  risk_id uuid references public.vendor_risks(id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ripd_screenings_activity_idx on public.ripd_screenings (activity_id);
-- One open draft per operation.
create unique index if not exists ripd_screenings_one_draft on public.ripd_screenings (activity_id) where status = 'rascunho';

create or replace function public.ripd_screenings_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_act public.processing_activities%rowtype;
  v_concluding boolean := coalesce(current_setting('app.ripd_conclude', true), 'off') = 'on';
begin
  if tg_op = 'INSERT' then
    -- Read the operation as the owner: the caller already passed RLS on the insert (can_fill_ripd).
    select * into v_act from public.processing_activities where id = new.activity_id;
    if v_act.id is null then
      raise exception 'RIPD: operação do ROPA não encontrada';
    end if;
    if v_act.status = 'encerrada' then
      raise exception 'RIPD: a operação está encerrada no ROPA';
    end if;
    new.code := 'RIPD-' || lpad(nextval('public.ripd_screenings_code_seq')::text, 3, '0');
    new.activity_code := v_act.code;
    new.activity_name := v_act.name;
    new.area_id := v_act.area_id;
    new.status := 'rascunho';
    new.dpo_opinion := null;
    new.concluded_by := null;
    new.concluded_at := null;
    new.risk_id := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    if old.status = 'concluida' then
      raise exception 'RIPD: triagem concluída não muda; abra uma nova triagem para a operação';
    end if;
    new.code := old.code;
    new.activity_id := old.activity_id;
    new.activity_code := old.activity_code;
    new.activity_name := old.activity_name;
    new.area_id := old.area_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- Conclusion fields only through conclude_ripd_screening().
    if not v_concluding then
      new.status := old.status;
      new.dpo_opinion := old.dpo_opinion;
      new.concluded_by := old.concluded_by;
      new.concluded_at := old.concluded_at;
      new.risk_id := old.risk_id;
    end if;
    select * into v_act from public.processing_activities where id = new.activity_id;
  end if;

  -- A fact from the ROPA cannot be denied in the screening.
  if (v_act.has_sensitive or v_act.has_children) and not new.s_sensitive_or_vulnerable then
    raise exception 'RIPD: a operação tem dado sensível ou de criança/adolescente no ROPA; marque o critério específico (d)';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.ripd_screenings_guard() from public, anon, authenticated;

drop trigger if exists ripd_screenings_guard on public.ripd_screenings;
create trigger ripd_screenings_guard
  before insert or update on public.ripd_screenings
  for each row execute function public.ripd_screenings_guard();

drop trigger if exists ripd_screenings_audit on public.ripd_screenings;
create trigger ripd_screenings_audit
  after insert or update or delete on public.ripd_screenings
  for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.ripd_screenings;
create trigger zz_block_visitor_writes
  before insert or update or delete on public.ripd_screenings
  for each statement execute function public.block_visitor_writes();

-- Conclusion by the Encarregado. High risk opens a privacy risk owned by the area manager.
create or replace function public.conclude_ripd_screening(p_id uuid, p_opinion text, p_likelihood int, p_impact int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.ripd_screenings%rowtype;
  v_owner uuid;
  v_risk uuid;
begin
  if not (public.has_mfa() and public.app_role() = 'dpo') then
    raise exception 'RIPD: só o Encarregado (com MFA) conclui a triagem';
  end if;
  select * into v_s from public.ripd_screenings where id = p_id for update;
  if v_s.id is null then
    raise exception 'RIPD: triagem não encontrada';
  end if;
  if v_s.status <> 'rascunho' then
    raise exception 'RIPD: esta triagem já foi concluída';
  end if;
  if coalesce(char_length(btrim(p_opinion)), 0) < 20 then
    raise exception 'RIPD: escreva o parecer do Encarregado (mínimo 20 caracteres)';
  end if;

  if v_s.result = 'alto_risco' then
    if p_likelihood is null or p_impact is null or p_likelihood not between 1 and 5 or p_impact not between 1 and 5 then
      raise exception 'RIPD: informe probabilidade e impacto (1 a 5) do risco que será aberto';
    end if;
    select a.manager_id into v_owner from public.business_areas a where a.id = v_s.area_id;
    if v_owner is null then
      raise exception 'RIPD: a área da operação não tem gestor; defina o gestor em Áreas e pessoas antes de concluir';
    end if;
    insert into public.vendor_risks
      (vendor_id, title, category, likelihood, impact, residual_likelihood, residual_impact,
       existing_controls, source, source_ref, risk_owner_id, is_demo, created_by)
    values
      (null, left('Privacidade: tratamento de alto risco sem RIPD (' || v_s.activity_code || ' ' || v_s.activity_name || ')', 200),
       'privacidade', p_likelihood, p_impact, p_likelihood, p_impact,
       'Residual igual ao inerente até o RIPD ser elaborado e as medidas aplicadas.',
       'privacidade', v_s.code, v_owner, false, auth.uid())
    returning id into v_risk;
  end if;

  perform set_config('app.ripd_conclude', 'on', true);
  update public.ripd_screenings
     set status = 'concluida', dpo_opinion = btrim(p_opinion), concluded_by = auth.uid(),
         concluded_at = now(), risk_id = v_risk
   where id = p_id;
  perform set_config('app.ripd_conclude', 'off', true);
  return v_risk;
end;
$$;

revoke all on function public.conclude_ripd_screening(uuid, text, int, int) from public, anon;
grant execute on function public.conclude_ripd_screening(uuid, text, int, int) to authenticated;

alter table public.ripd_screenings enable row level security;

drop policy if exists ripd_select on public.ripd_screenings;
create policy ripd_select on public.ripd_screenings
  for select to authenticated
  using (
    (select public.can_read_ripd_all())
    or ((select public.has_mfa()) and (select public.app_role()) = 'risk_owner' and area_id = (select public.my_area()))
  );

-- Insert: the area is checked against the operation (the snapshot is filled by the trigger).
drop policy if exists ripd_insert on public.ripd_screenings;
create policy ripd_insert on public.ripd_screenings
  for insert to authenticated
  with check (
    exists (select 1 from public.processing_activities a where a.id = activity_id and public.can_fill_ripd(a.area_id))
  );

drop policy if exists ripd_update on public.ripd_screenings;
create policy ripd_update on public.ripd_screenings
  for update to authenticated
  using (status = 'rascunho' and public.can_fill_ripd(area_id))
  with check (public.can_fill_ripd(area_id));

-- No DELETE policy: a screening is never erased.
revoke all on public.ripd_screenings from anon;
grant select, insert on public.ripd_screenings to authenticated;
grant update (g_large_scale, g_significant_effect, s_new_technology, s_public_monitoring,
              s_automated_decision, s_sensitive_or_vulnerable, justification)
  on public.ripd_screenings to authenticated;
grant usage on sequence public.ripd_screenings_code_seq to authenticated;
