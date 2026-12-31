-- 102: solicitação e cadastro de fornecedor (R3 e R9; itens 36, 37, 52, 56, 83, 89 e 118).
--   1. A solicitação pergunta acesso, dependência do negócio e o risco que ajuda a tratar.
--   2. O que foi declarado não muda depois do envio; a decisão guarda quem triou e quando.
--   3. Só o analista faz a triagem, e nunca do próprio pedido.
--   4. Todo fornecedor tem dono de negócio.
--   5. Aviso de nome repetido para quem pede, sem mostrar a lista de fornecedores.

-- 1. Perguntas novas (nulo = "Não sei") e autoria da triagem.
alter table public.vendor_requests
  add column if not exists access_need text check (access_need in ('nenhum', 'dados', 'logico')),
  add column if not exists business_crit text check (business_crit in ('baixa', 'media', 'alta')),
  add column if not exists risk_help text check (char_length(risk_help) <= 500),
  add column if not exists decided_by uuid references auth.users(id) on delete set null,
  add column if not exists decided_at timestamptz;
create index if not exists vendor_requests_decided_by_idx on public.vendor_requests (decided_by);
comment on column public.vendor_requests.access_need is '102: acesso declarado por quem pede; nulo = Não sei.';
comment on column public.vendor_requests.risk_help is '102: risco que a contratação ajuda a tratar, em texto de quem pede.';

-- 2 e 3. Guarda da solicitação e aceite.
CREATE OR REPLACE FUNCTION public.vendor_requests_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if private.trusted_backend() then
    return new; -- SQL Editor / seed
  end if;
  if tg_op = 'INSERT' then
    new.requester_id := auth.uid();
    new.status := 'enviada';
    new.vendor_id := null;
    new.is_demo := false;  -- 096: só a carga marca demonstração
    -- 102: a nota, o autor e a data da decisão são da triagem; a data do pedido é a do banco.
    new.decision_note := null;
    new.decided_by := null;
    new.decided_at := null;
    new.created_at := now();
    if new.expected_start < (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'Solicitação: a data de início não pode ficar no passado';
    end if;
    return new;
  end if;
  -- 102: o que foi declarado no pedido fica como foi enviado. Só a triagem muda, e por inteiro.
  if to_jsonb(new) - array['status', 'decision_note', 'vendor_id', 'decided_by', 'decided_at', 'updated_at']
     is distinct from
     to_jsonb(old) - array['status', 'decision_note', 'vendor_id', 'decided_by', 'decided_at', 'updated_at']
     or (new.status = old.status
         and (new.decision_note is distinct from old.decision_note or new.vendor_id is distinct from old.vendor_id)) then
    raise exception 'A solicitação não pode ser alterada depois de enviada';
  end if;
  if old.status <> 'enviada' then
    raise exception 'Esta solicitação já foi triada';
  end if;
  -- 102 (R9 e R3): a triagem é do analista, e nunca de quem fez o pedido.
  if public.app_role() is distinct from 'analyst' then
    raise exception 'Somente analista aceita ou recusa a solicitação';
  end if;
  if new.requester_id = auth.uid() then
    raise exception 'Segregação de funções: quem fez o pedido não faz a triagem dele';
  end if;
  if new.status = 'recusada' and coalesce(char_length(trim(new.decision_note)), 0) < 10 then
    raise exception 'Informe o motivo da recusa (mínimo 10 caracteres)';
  end if;
  if new.status = 'em_avaliacao'
     and (new.vendor_id is null or private.op_get('app.request_start') is distinct from new.id::text) then
    raise exception 'Use "Iniciar avaliação" para aceitar a solicitação';
  end if;
  new.decided_by := auth.uid();
  new.decided_at := now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.start_vendor_assessment(p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_req public.vendor_requests%rowtype;
  v_vendor uuid;
begin
  -- 102 (R9): o administrador vê e configura; quem faz a triagem é o analista.
  if not public.is_staff() or public.app_role() is distinct from 'analyst' then
    raise exception 'Somente analista aceita ou recusa a solicitação';
  end if;
  select * into v_req from public.vendor_requests where id = p_request for update;
  if v_req.id is null or v_req.status <> 'enviada' then
    raise exception 'Esta solicitação já foi triada';
  end if;
  if v_req.requester_id = auth.uid() then
    raise exception 'Segregação de funções: quem fez o pedido não faz a triagem dele';
  end if;

  insert into public.vendors (name, service_category, solution_type, status, request_id, area_id, is_demo, created_by,
                              t_data_type, t_access_level, t_business_crit)
  values (v_req.vendor_name, left(v_req.service_description, 100), v_req.solution_type, 'em_due_diligence',
          v_req.id, v_req.area_id, v_req.is_demo, auth.uid(),
          -- UX-17b: "Não sei" (nulo) conta como dado pessoal até o analista confirmar.
          case when coalesce(v_req.handles_personal_data, true) then 'pessoal' else null end,
          -- 102: ponto de partida declarado por quem pediu. O volume fica vazio, então o tier só sai
          -- depois que o analista classifica.
          v_req.access_need, v_req.business_crit)
  returning id into v_vendor;

  perform private.op_set('app.request_start', p_request::text, true);
  update public.vendor_requests set status = 'em_avaliacao', vendor_id = v_vendor where id = p_request;
  perform private.op_set('app.request_start', '', true);
  return v_vendor;
end;
$function$;

-- 4. Dono de negócio obrigatório.
CREATE OR REPLACE FUNCTION public.vendors_business_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_req     public.vendor_requests%rowtype;
  v_manager uuid;
begin
  -- Inherit area and owner from the request on creation.
  if tg_op = 'INSERT' and new.request_id is not null then
    select * into v_req from public.vendor_requests where id = new.request_id;
    new.area_id := coalesce(new.area_id, v_req.area_id);
    if new.business_owner_id is null and public.is_eligible_owner(v_req.requester_id) then
      new.business_owner_id := v_req.requester_id;
    end if;
  end if;

  -- Fallback: area manager.
  if new.area_id is not null then
    select manager_id into v_manager from public.business_areas where id = new.area_id;
  end if;
  if new.business_owner_id is null and v_manager is not null then
    new.business_owner_id := v_manager;
  end if;

  if new.business_owner_id is not null
     and (tg_op = 'INSERT' or new.business_owner_id is distinct from old.business_owner_id)
     and not public.is_eligible_owner(new.business_owner_id) then
    raise exception 'Dono de negócio precisa ser uma pessoa ativa com papel "dono de risco"';
  end if;

  -- 102: todo fornecedor tem dono de negócio, no cadastro e depois dele.
  if new.business_owner_id is null
     and (tg_op = 'INSERT' or old.business_owner_id is not null)
     and not private.trusted_backend() then
    raise exception 'Escolha o dono de negócio, ou uma área que já tenha gestor';
  end if;

  if tg_op = 'UPDATE' and new.business_owner_id is distinct from old.business_owner_id
     and new.business_owner_id is not null
     and not private.trusted_backend()
     and coalesce(private.op_get('app.owner_transfer'), 'off') <> 'on' then
    if old.business_owner_id is null then
      -- First owner: the area manager is the automatic rule; anyone else needs a reason.
      if new.business_owner_id is distinct from v_manager
         and (coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
              or new.owner_change_reason is not distinct from old.owner_change_reason) then
        raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para definir o dono de negócio';
      end if;
    else
      if coalesce(char_length(trim(new.owner_change_reason)), 0) < 10
         or new.owner_change_reason is not distinct from old.owner_change_reason then
        raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para trocar o dono de negócio';
      end if;
    end if;
    new.owner_transferred_at := null;
  end if;

  return new;
end;
$function$;

-- 5. Nome repetido: responde só sim ou não.
create or replace function private.normalize_vendor_name(p_name text)
returns text
language sql
immutable
set search_path to ''
as $$
  -- Mesma regra de normalizarNome (lib/vendors/cadastro.ts): sem acento, caixa, pontuação e sufixo societário.
  select btrim(regexp_replace(regexp_replace(regexp_replace(
           lower(regexp_replace(normalize(coalesce(p_name, ''), NFD), U&'[\0300-\036F]', '', 'g')),
           '\(.*?\)|[^a-z0-9 ]+', ' ', 'g'),
           '\m(ltda|s ?a|me|epp|eireli|inc|llc|ltd|cia|companhia)\M', ' ', 'g'),
           '\s+', ' ', 'g'));
$$;
revoke all on function private.normalize_vendor_name(text) from public, anon, authenticated;

create or replace function public.vendor_name_exists(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_name text := private.normalize_vendor_name(left(p_name, 200));
begin
  if not public.is_member() or public.app_role() in ('visitante', 'auditor') or char_length(v_name) < 3 then
    return false;
  end if;
  return exists (select 1 from public.vendors v where private.normalize_vendor_name(v.name) = v_name)
      or exists (select 1 from public.vendor_requests r
                  where r.status = 'enviada' and private.normalize_vendor_name(r.vendor_name) = v_name);
end;
$$;
revoke all on function public.vendor_name_exists(text) from public, anon;
grant execute on function public.vendor_name_exists(text) to authenticated;
