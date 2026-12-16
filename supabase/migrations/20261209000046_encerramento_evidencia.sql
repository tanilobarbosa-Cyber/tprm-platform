-- 046: Ajustes dos testes de 16/12/2026 (decisões de Tanilo).
--
-- 1. Arquivo de evidência ao encerrar risco (boa prática de auditoria: guardar o documento,
--    não só o número). Mesmo bucket privado "evidencias" e mesmas regras da 015 e da 023:
--    PDF, PNG ou JPG até 5 MB, tipo conferido pelos primeiros bytes no servidor, SHA-256,
--    sem trocar nem apagar, download por link assinado de 60 s. Caminho:
--    r/<risk_id>/<uuid>.<ext>. Só analista ou admin envia, só para risco não encerrado, até 3
--    arquivos por risco. Em offboarding, a evidência pode ser o arquivo ou a referência em texto.
-- 2. Motivo com conteúdo: "TESTE TESTE" passava (11 caracteres). Agora motivo de encerrar risco
--    e de trocar gestor precisa de 10 caracteres e de pelo menos duas palavras diferentes. Não
--    prova que o motivo é bom; barra o preenchimento só para passar.
-- 3. Gestor novo assume os fornecedores sem dono da área (a tela de Áreas já dizia isso, o banco
--    só fazia no cadastro). Cada um fica marcado como "dono transferido" para ele confirmar, e os
--    riscos abertos sem dono desses fornecedores seguem o mesmo caminho.
-- 4. Riscos encerrados antes da 041 sem motivo recebem um motivo honesto: "motivo não registrado".
-- Idempotente.

begin;

-- 1. Motivo com conteúdo ----------------------------------------------------------------------
create or replace function public.reason_ok(p_text text, p_min int default 10)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(char_length(btrim(p_text)), 0) >= p_min
     and (select count(distinct lower(w))
            from regexp_split_to_table(coalesce(p_text, ''), '[^[:alnum:]]+') as w
           where char_length(w) >= 2) >= 2;
$$;

revoke all on function public.reason_ok(text, int) from public, anon;
grant execute on function public.reason_ok(text, int) to authenticated;

-- 2. Arquivos de encerramento de risco ------------------------------------------------------
create table if not exists public.risk_closure_files (
  id           uuid primary key default gen_random_uuid(),
  risk_id      uuid not null references public.vendor_risks (id) on delete restrict,
  object_path  text not null unique,
  file_name    text not null check (char_length(file_name) between 1 and 200),
  mime         text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg')),
  size_bytes   integer not null check (size_bytes between 1 and 5242880),
  sha256       text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by  uuid not null,
  created_at   timestamptz not null default now()
);

create index if not exists risk_closure_files_risk_idx on public.risk_closure_files (risk_id);

drop trigger if exists risk_closure_files_immutable on public.risk_closure_files;
create trigger risk_closure_files_immutable
  before update or delete on public.risk_closure_files
  for each row execute function public.evidence_files_immutable();

drop trigger if exists risk_closure_files_audit on public.risk_closure_files;
create trigger risk_closure_files_audit
  after insert on public.risk_closure_files
  for each row execute function public.audit_row_change();

alter table public.risk_closure_files enable row level security;
alter table public.risk_closure_files force row level security;

drop policy if exists risk_closure_files_select on public.risk_closure_files;
create policy risk_closure_files_select on public.risk_closure_files
  for select to authenticated
  using ((select public.sees_all_vendors()) or public.can_see_risk(risk_id));

revoke all on public.risk_closure_files from anon, authenticated;
grant select on public.risk_closure_files to authenticated;

-- r/<risk_id>/<uuid>.<ext>
create or replace function public.risk_file_path_risk(p_path text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_path ~ '^r/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg)$'
    then split_part(p_path, '/', 2)::uuid
  end;
$$;

create or replace function public.can_upload_risk_file(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_risk uuid := public.risk_file_path_risk(p_path);
begin
  if v_risk is null or not public.is_staff() then
    return false;
  end if;
  return exists (select 1 from public.vendor_risks r where r.id = v_risk and r.status <> 'encerrado')
     and (select count(*) from storage.objects o
           where o.bucket_id = 'evidencias' and o.name like 'r/' || v_risk::text || '/%') < 3;
end;
$$;

create or replace function public.can_read_risk_file(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.risk_file_path_risk(p_path) is not null
     and public.is_member()
     and (public.sees_all_vendors() or public.can_see_risk(public.risk_file_path_risk(p_path)));
$$;

revoke all on function public.risk_file_path_risk(text) from public, anon;
revoke all on function public.can_upload_risk_file(text) from public, anon;
revoke all on function public.can_read_risk_file(text) from public, anon;
grant execute on function public.risk_file_path_risk(text) to authenticated;
grant execute on function public.can_upload_risk_file(text) to authenticated;
grant execute on function public.can_read_risk_file(text) to authenticated;

-- Storage: inserir e ler só nos caminhos r/. Sem UPDATE nem DELETE (arquivo imutável).
drop policy if exists evidencias_insert_risk on storage.objects;
create policy evidencias_insert_risk on storage.objects
  for insert to authenticated
  with check (bucket_id = 'evidencias' and (select public.can_upload_risk_file(name)));

drop policy if exists evidencias_select_risk on storage.objects;
create policy evidencias_select_risk on storage.objects
  for select to authenticated
  using (bucket_id = 'evidencias' and (select public.can_read_risk_file(name)));

-- Download pela rota existente /evidencia/<id>: agora também acha arquivo de encerramento.
create or replace function public.evidence_file_path(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_path text;
  v_name text;
begin
  select object_path, file_name into v_path, v_name from public.evidence_files where id = p_id;
  if v_path is null then
    select object_path, file_name into v_path, v_name from public.answer_evidence_files where id = p_id;
  end if;
  if v_path is not null then
    if not public.can_read_evidence(v_path) then
      return null;
    end if;
    return jsonb_build_object('path', v_path, 'name', v_name);
  end if;
  select object_path, file_name into v_path, v_name from public.risk_closure_files where id = p_id;
  if v_path is null or not public.can_read_risk_file(v_path) then
    return null;
  end if;
  return jsonb_build_object('path', v_path, 'name', v_name);
end;
$$;

-- 3. Encerrar risco: motivo com conteúdo e, opcionalmente, arquivo -----------------------------
drop function if exists public.close_vendor_risk(uuid, text, text);

create or replace function public.close_vendor_risk(
  p_risk uuid, p_reason text, p_evidence text default null,
  p_file_path text default null, p_file_name text default null, p_sha256 text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor_status text;
  v_risk_status   text;
  v_obj           record;
  v_has_file      boolean := p_file_path is not null;
  v_evidence      text := nullif(left(btrim(coalesce(p_evidence, '')), 500), '');
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin encerra o risco';
  end if;
  if not public.reason_ok(p_reason, 10) then
    raise exception 'Informe o motivo do encerramento (mínimo 10 caracteres e duas palavras diferentes)';
  end if;

  select r.status, v.status into v_risk_status, v_vendor_status
    from public.vendor_risks r left join public.vendors v on v.id = r.vendor_id
   where r.id = p_risk
   for update of r;
  if v_risk_status is null or v_risk_status = 'encerrado' then
    raise exception 'Este risco não pode ser encerrado';
  end if;

  if v_has_file then
    if public.risk_file_path_risk(p_file_path) is distinct from p_risk or coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' then
      raise exception 'Arquivo de evidência inválido';
    end if;
    select o.metadata ->> 'mimetype' as mime, (o.metadata ->> 'size')::bigint as size,
           coalesce(o.owner_id, o.owner::text) as owner
      into v_obj
      from storage.objects o
     where o.bucket_id = 'evidencias' and o.name = p_file_path;
    if v_obj.owner is distinct from auth.uid()::text then
      raise exception 'Arquivo de evidência inválido';
    end if;
    if v_obj.mime not in ('application/pdf', 'image/png', 'image/jpeg') or v_obj.size not between 1 and 5242880 then
      raise exception 'Arquivo de evidência fora do padrão (PDF, PNG ou JPG até 5 MB)';
    end if;
  end if;

  if v_vendor_status in ('em_offboarding', 'encerrado')
     and not v_has_file and coalesce(char_length(v_evidence), 0) < 3 then
    raise exception 'Informe a evidência do encerramento: anexe o arquivo ou escreva a referência (ex.: certificado de destruição dos dados)';
  end if;

  if v_has_file then
    insert into public.risk_closure_files (risk_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by)
    values (p_risk, p_file_path,
            left(coalesce(nullif(btrim(regexp_replace(coalesce(p_file_name, ''), '[[:cntrl:]/\\]', '', 'g')), ''), 'evidencia'), 200),
            v_obj.mime, v_obj.size, p_sha256, auth.uid());
  end if;

  perform set_config('app.risk_close', 'on', true);
  update public.vendor_risks
     set status           = 'encerrado',
         closed_at        = now(),
         closed_by        = auth.uid(),
         closure_reason   = left(btrim(p_reason), 1000),
         closure_evidence = coalesce(v_evidence, case when v_has_file then 'Arquivo anexado' end)
   where id = p_risk;
  perform set_config('app.risk_close', 'off', true);
  perform public.close_risk_acceptances(p_risk, 'invalidado', 'Risco encerrado: ' || left(btrim(p_reason), 270));
end;
$$;

revoke all on function public.close_vendor_risk(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.close_vendor_risk(uuid, text, text, text, text, text) to authenticated;

-- 4. Troca de gestor: motivo com conteúdo; gestor novo assume quem está sem dono ----------------
drop function if exists public.set_area_manager(uuid, uuid, text);
create function public.set_area_manager(p_area uuid, p_manager uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer := 0;
  v_r integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode trocar o gestor da área';
  end if;
  if not public.reason_ok(p_reason, 10) then
    raise exception 'Informe o motivo da troca de gestor (mínimo 10 caracteres e duas palavras diferentes)';
  end if;
  perform set_config('app.area_manager', 'on', true);
  update public.business_areas
     set manager_id = p_manager, manager_change_reason = left(btrim(p_reason), 500)
   where id = p_area and manager_id is distinct from p_manager;
  perform set_config('app.area_manager', 'off', true);

  if p_manager is not null then
    perform set_config('app.owner_transfer', 'on', true);
    update public.vendors
       set business_owner_id = p_manager,
           owner_change_reason = 'Sem dono: assumido pelo gestor da área (confirme ou troque)',
           owner_transferred_at = now()
     where area_id = p_area and business_owner_id is null;
    get diagnostics v_n = row_count;
    update public.vendor_risks r
       set risk_owner_id = p_manager,
           owner_change_reason = 'Sem dono: assumido pelo gestor da área (confirme ou troque)',
           owner_transferred_at = now()
      from public.vendors v
     where v.id = r.vendor_id and v.area_id = p_area and r.risk_owner_id is null and r.status <> 'encerrado';
    get diagnostics v_r = row_count;
    perform set_config('app.owner_transfer', 'off', true);
  end if;
  return v_n + v_r;
end;
$$;

revoke all on function public.set_area_manager(uuid, uuid, text) from public, anon;
grant execute on function public.set_area_manager(uuid, uuid, text) to authenticated;

-- 5. Áreas que já têm gestor: fornecedores e riscos abertos sem dono passam para ele agora,
--    marcados como "dono transferido" para confirmação (caminho do dono do banco, na trilha).
update public.vendors v
   set business_owner_id = a.manager_id,
       owner_change_reason = 'Sem dono: assumido pelo gestor da área (confirme ou troque)',
       owner_transferred_at = now()
  from public.business_areas a
 where a.id = v.area_id and v.business_owner_id is null and a.manager_id is not null
   and public.is_eligible_owner(a.manager_id);

update public.vendor_risks r
   set risk_owner_id = v.business_owner_id,
       owner_change_reason = 'Sem dono: assumido pelo gestor da área (confirme ou troque)',
       owner_transferred_at = now()
  from public.vendors v
 where v.id = r.vendor_id and r.risk_owner_id is null and r.status <> 'encerrado'
   and v.business_owner_id is not null;

-- 6. Riscos encerrados antes da 041, sem motivo ------------------------------------------------
update public.vendor_risks
   set closure_reason = 'Encerrado antes da regra de motivo (migração 041); motivo não registrado'
 where status = 'encerrado' and closure_reason is null;

commit;

-- Conferência: áreas com gestor e fornecedor ainda sem dono (esperado: 0 linhas).
select a.name as area, count(*) as sem_dono
  from public.vendors v join public.business_areas a on a.id = v.area_id
 where v.business_owner_id is null and a.manager_id is not null
 group by a.name order by a.name;
