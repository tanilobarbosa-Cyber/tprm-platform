-- 035: papel do fornecedor no tratamento de dados pessoais (LGPD art. 5º VI, VII e IX).
--
-- Passo 2 da sequência do I2b (ROADMAP). Base do ROPA (passo 3): cada operação de
-- tratamento vai apontar para fornecedores e herdar este papel como padrão.
--
-- Papéis (relação da empresa com o fornecedor):
--   nao_trata            o fornecedor não trata dado pessoal da empresa
--   operador             trata em nome da empresa, que é a controladora (art. 5º VII)
--   suboperador          contratado por um operador da empresa (guia da ANPD sobre agentes
--                        de tratamento); aponta para o operador que o contratou
--   controlador          recebe o dado e decide a finalidade por conta própria
--   controlador_conjunto decide a finalidade junto com a empresa
--
-- Quem define: analista, admin ou Encarregado (docs/rbac.md, seção 4), só pela função
-- set_vendor_privacy_role. O Encarregado não ganha UPDATE na tabela vendors.
-- Regras no banco (valem também para o UPDATE direto da equipe):
--   * "não trata" não combina com tipo de dado pessoal ou sensível no tiering;
--   * suboperador exige o operador que o contratou, que precisa ser outro fornecedor
--     cadastrado como operador ou suboperador;
--   * mudar o papel exige um motivo (mínimo 10 caracteres), que fica na trilha.
-- Idempotente.

alter table public.vendors
  add column if not exists privacy_role text,
  add column if not exists privacy_role_parent_id uuid references public.vendors(id) on delete set null,
  add column if not exists privacy_role_note text,
  add column if not exists privacy_role_by uuid,
  add column if not exists privacy_role_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vendors_privacy_role_check') then
    alter table public.vendors add constraint vendors_privacy_role_check
      check (privacy_role is null or privacy_role in ('nao_trata', 'operador', 'suboperador', 'controlador', 'controlador_conjunto'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vendors_privacy_role_note_len') then
    alter table public.vendors add constraint vendors_privacy_role_note_len
      check (privacy_role_note is null or char_length(privacy_role_note) <= 1000);
  end if;
end $$;

create index if not exists vendors_privacy_parent_idx on public.vendors (privacy_role_parent_id)
  where privacy_role_parent_id is not null;

create or replace function public.vendors_privacy_role_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_parent_role text;
begin
  if new.privacy_role is distinct from 'suboperador' then
    new.privacy_role_parent_id := null;
  end if;

  if new.privacy_role = 'nao_trata' and new.t_data_type in ('pessoal', 'sensivel') then
    raise exception 'Papel no tratamento: o tiering diz que o fornecedor trata dado pessoal, então ele não pode ser "não trata"';
  end if;
  if new.t_data_type = 'nenhum' and new.privacy_role in ('operador', 'suboperador', 'controlador', 'controlador_conjunto') then
    raise exception 'Papel no tratamento: o tiering diz "nenhum dado pessoal". Corrija o tipo de dado antes de definir o papel';
  end if;

  if new.privacy_role = 'suboperador' then
    if new.privacy_role_parent_id is null then
      raise exception 'Papel no tratamento: informe o operador que contratou este suboperador';
    end if;
    if new.privacy_role_parent_id = new.id then
      raise exception 'Papel no tratamento: o fornecedor não pode ser suboperador de si mesmo';
    end if;
    select privacy_role into v_parent_role from public.vendors where id = new.privacy_role_parent_id;
    if v_parent_role is null or v_parent_role not in ('operador', 'suboperador') then
      raise exception 'Papel no tratamento: o contratante do suboperador precisa estar cadastrado como operador';
    end if;
  end if;

  -- Changing the role records who and when; the reason is mandatory once a role exists.
  if tg_op = 'INSERT' or new.privacy_role is distinct from old.privacy_role
     or new.privacy_role_parent_id is distinct from old.privacy_role_parent_id then
    if tg_op = 'UPDATE' and old.privacy_role is not null and auth.uid() is not null
       and coalesce(char_length(btrim(new.privacy_role_note)), 0) < 10 then
      raise exception 'Papel no tratamento: informe o motivo da mudança (mínimo 10 caracteres)';
    end if;
    if new.privacy_role is not null then
      new.privacy_role_by := auth.uid();
      new.privacy_role_at := now();
    else
      new.privacy_role_by := null;
      new.privacy_role_at := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists vendors_privacy_role_check on public.vendors;
create trigger vendors_privacy_role_check
  before insert or update on public.vendors
  for each row execute function public.vendors_privacy_role_check();

-- An operator cannot stop being an operator while suboperators still point to it.
create or replace function public.vendors_privacy_parent_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.privacy_role in ('operador', 'suboperador')
     and new.privacy_role is distinct from old.privacy_role
     and new.privacy_role is distinct from 'operador'
     and new.privacy_role is distinct from 'suboperador'
     and exists (select 1 from public.vendors c where c.privacy_role_parent_id = new.id) then
    raise exception 'Papel no tratamento: este fornecedor tem suboperadores ligados a ele. Mude ou desligue os suboperadores primeiro';
  end if;
  return new;
end;
$$;

drop trigger if exists vendors_privacy_parent_guard on public.vendors;
create trigger vendors_privacy_parent_guard
  before update of privacy_role on public.vendors
  for each row execute function public.vendors_privacy_parent_guard();

-- The only path for the Encarregado (dpo). Staff may also use it. Updates only these columns.
create or replace function public.set_vendor_privacy_role(
  p_vendor uuid,
  p_role text,
  p_parent uuid default null,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.is_staff() or (public.has_mfa() and public.app_role() = 'dpo')) then
    raise exception 'Somente analista, admin ou Encarregado definem o papel no tratamento';
  end if;
  if p_role is not null and p_role not in ('nao_trata', 'operador', 'suboperador', 'controlador', 'controlador_conjunto') then
    raise exception 'Papel no tratamento: valor inválido';
  end if;
  update public.vendors
     set privacy_role = p_role,
         privacy_role_parent_id = case when p_role = 'suboperador' then p_parent end,
         privacy_role_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_vendor;
  if not found then
    raise exception 'Papel no tratamento: fornecedor não encontrado';
  end if;
end;
$$;

revoke all on function public.set_vendor_privacy_role(uuid, text, uuid, text) from public, anon;
grant execute on function public.set_vendor_privacy_role(uuid, text, uuid, text) to authenticated;
