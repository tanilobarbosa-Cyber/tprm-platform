-- 036: ROPA mínimo (registro das operações de tratamento, LGPD art. 37).
--
-- Passo 3 da sequência do I2b (ROADMAP). Cada operação de tratamento diz o que é tratado,
-- de quem, para quê, com qual base legal, por quanto tempo e com quais fornecedores.
-- Os fornecedores herdam o papel definido na migração 035 (operador, suboperador, ...).
--
-- Acesso (docs/rbac.md, seção 4, decidido em 09/12/2026). O ROPA é um mapa de onde estão os
-- dados pessoais, então nasce fechado:
--   * lê tudo:            analista, Encarregado (dpo) e admin (só leitura, para suporte);
--   * lê a própria área:  dono de risco (operações da área dele);
--   * lê na demo:         visitante (dado sintético);
--   * cria e edita:       analista e Encarregado; o admin não edita;
--   * CISO e comitê:      não leem o ROPA (veem o RIPD e os riscos, no passo 4);
--   * ninguém apaga: a operação é encerrada (status), e tudo vai para a trilha.
-- Idempotente.

-- Helpers ---------------------------------------------------------------------------------
create or replace function public.can_edit_ropa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() in ('analyst', 'dpo');
$$;

create or replace function public.can_read_ropa_all()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() in ('admin', 'analyst', 'dpo', 'visitante');
$$;

create or replace function public.my_area()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.area_id from public.profiles p where p.user_id = auth.uid() and p.is_active;
$$;

revoke all on function public.can_edit_ropa() from public, anon;
revoke all on function public.can_read_ropa_all() from public, anon;
revoke all on function public.my_area() from public, anon;
grant execute on function public.can_edit_ropa() to authenticated;
grant execute on function public.can_read_ropa_all() to authenticated;
grant execute on function public.my_area() to authenticated;

-- Operações de tratamento ------------------------------------------------------------------
create table if not exists public.processing_activities (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(name) between 3 and 200),
  purpose text not null check (char_length(purpose) between 10 and 2000),
  legal_basis text not null check (legal_basis in (
    'consentimento', 'obrigacao_legal', 'politicas_publicas', 'estudos_pesquisa',
    'execucao_contrato', 'exercicio_direitos', 'protecao_vida', 'tutela_saude',
    'legitimo_interesse', 'protecao_credito', 'prevencao_fraude')),
  area_id uuid not null references public.business_areas(id),
  data_subjects text[] not null default '{}',
  data_categories text[] not null default '{}',
  has_sensitive boolean not null default false,
  has_children boolean not null default false,
  retention text not null check (char_length(retention) between 3 and 500),
  international_transfer boolean not null default false,
  transfer_countries text check (transfer_countries is null or char_length(transfer_countries) <= 300),
  security_measures text check (security_measures is null or char_length(security_measures) <= 2000),
  status text not null default 'ativa' check (status in ('ativa', 'em_revisao', 'encerrada')),
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at date
);

create sequence if not exists public.processing_activities_code_seq;

create table if not exists public.processing_activity_vendors (
  activity_id uuid not null references public.processing_activities(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  shared_data text check (shared_data is null or char_length(shared_data) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (activity_id, vendor_id)
);
-- Demo reset deletes demo vendors (delete ... where is_demo): their links go with them, and the
-- audit trigger still records each removed link. Real vendors are closed, not deleted.
alter table public.processing_activity_vendors drop constraint if exists processing_activity_vendors_vendor_id_fkey;
alter table public.processing_activity_vendors
  add constraint processing_activity_vendors_vendor_id_fkey foreign key (vendor_id) references public.vendors(id) on delete cascade;
-- Audit trigger keys on "id"; the link table gets one for the trail.
alter table public.processing_activity_vendors add column if not exists id uuid not null default gen_random_uuid();

create index if not exists processing_activities_area_idx on public.processing_activities (area_id);
create index if not exists processing_activity_vendors_vendor_idx on public.processing_activity_vendors (vendor_id);

-- Regras ------------------------------------------------------------------------------------
create or replace function public.processing_activities_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.code := 'ROPA-' || lpad(nextval('public.processing_activities_code_seq')::text, 3, '0');
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.code := old.code;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();

  if coalesce(array_length(new.data_subjects, 1), 0) = 0 then
    raise exception 'ROPA: informe pelo menos um tipo de titular';
  end if;
  if coalesce(array_length(new.data_categories, 1), 0) = 0 then
    raise exception 'ROPA: informe pelo menos uma categoria de dado';
  end if;
  if not new.data_subjects <@ array['colaboradores', 'candidatos', 'clientes', 'prospects', 'fornecedores', 'visitantes', 'criancas'] then
    raise exception 'ROPA: tipo de titular fora da lista';
  end if;
  if not new.data_categories <@ array['identificacao', 'contato', 'financeiro', 'profissional', 'navegacao', 'localizacao', 'saude', 'biometria', 'outros_sensiveis'] then
    raise exception 'ROPA: categoria de dado fora da lista';
  end if;
  -- Derived, never typed: sensitive data (art. 5º II) and children (art. 14) come from the lists.
  new.has_sensitive := new.data_categories && array['saude', 'biometria', 'outros_sensiveis'];
  new.has_children := 'criancas' = any(new.data_subjects);
  -- LGPD art. 11: dado sensível não pode usar legítimo interesse nem proteção do crédito.
  -- Contract is covered for sensitive data by "exercício regular de direitos, inclusive em contrato" (art. 11, II, d).
  if new.has_sensitive and new.legal_basis in ('legitimo_interesse', 'protecao_credito', 'execucao_contrato') then
    raise exception 'ROPA: dado sensível não admite legítimo interesse, proteção do crédito nem execução de contrato como base legal (LGPD art. 11; para contrato, use exercício regular de direitos)';
  end if;
  -- Prevenção à fraude só existe no art. 11 (II, g), para dado sensível.
  if not new.has_sensitive and new.legal_basis = 'prevencao_fraude' then
    raise exception 'ROPA: prevenção à fraude como base legal só se aplica a dado sensível (LGPD art. 11, II, g)';
  end if;
  if new.international_transfer and coalesce(char_length(btrim(new.transfer_countries)), 0) = 0 then
    raise exception 'ROPA: informe os países da transferência internacional (LGPD art. 33)';
  end if;
  if not new.international_transfer then
    new.transfer_countries := null;
  end if;
  return new;
end;
$$;

drop trigger if exists processing_activities_guard on public.processing_activities;
create trigger processing_activities_guard
  before insert or update on public.processing_activities
  for each row execute function public.processing_activities_guard();

-- A vendor enters an operation only after its role in the processing is classified (035).
create or replace function public.processing_activity_vendors_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role text;
begin
  select privacy_role into v_role from public.vendors where id = new.vendor_id;
  if v_role is null then
    raise exception 'ROPA: classifique o papel do fornecedor no tratamento antes de ligá-lo à operação';
  end if;
  if v_role = 'nao_trata' then
    raise exception 'ROPA: o fornecedor está classificado como "não trata dado pessoal"';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  end if;
  return new;
end;
$$;

drop trigger if exists processing_activity_vendors_guard on public.processing_activity_vendors;
create trigger processing_activity_vendors_guard
  before insert or update on public.processing_activity_vendors
  for each row execute function public.processing_activity_vendors_guard();

-- Trilha e visitante (o bloqueio do visitante é por comando, igual à migração 027) -------------------------------------------------------------------------
drop trigger if exists processing_activities_audit on public.processing_activities;
create trigger processing_activities_audit
  after insert or update or delete on public.processing_activities
  for each row execute function public.audit_row_change();
drop trigger if exists processing_activity_vendors_audit on public.processing_activity_vendors;
create trigger processing_activity_vendors_audit
  after insert or update or delete on public.processing_activity_vendors
  for each row execute function public.audit_row_change();
drop trigger if exists zz_block_visitor_writes on public.processing_activities;
create trigger zz_block_visitor_writes
  before insert or update or delete on public.processing_activities
  for each statement execute function public.block_visitor_writes();
drop trigger if exists zz_block_visitor_writes on public.processing_activity_vendors;
create trigger zz_block_visitor_writes
  before insert or update or delete on public.processing_activity_vendors
  for each statement execute function public.block_visitor_writes();

-- RLS ----------------------------------------------------------------------------------------
alter table public.processing_activities enable row level security;
alter table public.processing_activity_vendors enable row level security;

drop policy if exists ropa_select on public.processing_activities;
create policy ropa_select on public.processing_activities
  for select to authenticated
  using (
    (select public.can_read_ropa_all())
    or ((select public.has_mfa()) and (select public.app_role()) = 'risk_owner' and area_id = (select public.my_area()))
  );

drop policy if exists ropa_insert on public.processing_activities;
create policy ropa_insert on public.processing_activities
  for insert to authenticated with check ((select public.can_edit_ropa()));

drop policy if exists ropa_update on public.processing_activities;
create policy ropa_update on public.processing_activities
  for update to authenticated using ((select public.can_edit_ropa())) with check ((select public.can_edit_ropa()));

drop policy if exists ropa_vendors_select on public.processing_activity_vendors;
create policy ropa_vendors_select on public.processing_activity_vendors
  for select to authenticated
  using (exists (select 1 from public.processing_activities a where a.id = activity_id));

drop policy if exists ropa_vendors_insert on public.processing_activity_vendors;
create policy ropa_vendors_insert on public.processing_activity_vendors
  for insert to authenticated with check ((select public.can_edit_ropa()));

drop policy if exists ropa_vendors_delete on public.processing_activity_vendors;
create policy ropa_vendors_delete on public.processing_activity_vendors
  for delete to authenticated using ((select public.can_edit_ropa()));

-- No DELETE policy on processing_activities: an operation is closed (status), never erased.
revoke all on public.processing_activities, public.processing_activity_vendors from anon;
grant select, insert, update on public.processing_activities to authenticated;
grant select, insert, delete on public.processing_activity_vendors to authenticated;
grant usage on sequence public.processing_activities_code_seq to authenticated;
