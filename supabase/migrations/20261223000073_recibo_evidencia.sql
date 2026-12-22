-- Migração 073 (etapa 5.0a, aplicação): recibo assinado da evidência e link interno seguro.
-- Revisão externa do código (22/12/2026), achados de aplicação. Decisão de Tanilo em 22/12: recibo assinado (HMAC).
--
-- Antes: o servidor lia o arquivo de volta, conferia o tipo pelos primeiros bytes e calculava o SHA-256,
-- mas o banco aceitava o SHA e o tipo que chegassem na chamada. Quem chamasse a função direto, com a
-- própria sessão, registrava um hash inventado ou um tipo declarado pelo navegador.
-- Agora: o servidor assina "caminho|sha256|tipo" com uma chave que só ele e o banco conhecem
-- (EVIDENCE_RECEIPT_KEY no Vercel; private.evidence_receipt_keys no banco, fora da API). As três funções
-- de registro (ação, questionário e encerramento de risco) recusam sem recibo válido, e o tipo gravado
-- passa a ser o tipo real conferido pelo servidor.
-- Sem chave cadastrada, o envio de evidência fica fechado (falha segura) até rodar:
--   select public.rotate_evidence_receipt_key();   -- SQL Editor; copiar o resultado para o Vercel
--
-- Também: notifications.link não aceita "//" nem "/\" no começo (link para fora do site no e-mail).

begin;

-- 1. Chave do recibo: só o dono do banco lê e troca.
create table if not exists private.evidence_receipt_keys (
  id         boolean primary key default true check (id),
  key        bytea not null check (length(key) = 32),
  rotated_at timestamptz not null default now()
);
revoke all on private.evidence_receipt_keys from public, anon, authenticated;

create or replace function public.rotate_evidence_receipt_key()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.trusted_backend() then
    raise exception 'Chave do recibo: só pelo SQL Editor do projeto';
  end if;
  insert into private.evidence_receipt_keys (id, key, rotated_at)
  values (true, decode(v_key, 'hex'), now())
  on conflict (id) do update set key = excluded.key, rotated_at = now();
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (null, current_user::text, 'UPDATE', 'evidence_receipt_keys', 'rotate', null, jsonb_build_object('rotated_at', now()));
  return v_key;
end;
$$;
revoke all on function public.rotate_evidence_receipt_key() from public, anon, authenticated;

-- 2. HMAC-SHA256 (RFC 2104) com o sha256() nativo, sem depender do pgcrypto.
create or replace function private.hmac_sha256(p_key bytea, p_msg bytea)
returns bytea
language plpgsql
immutable
set search_path = ''
as $$
declare
  k bytea := p_key;
  ipad bytea;
  opad bytea;
begin
  if length(k) > 64 then k := sha256(k); end if;
  k := k || decode(repeat('00', 64 - length(k)), 'hex');
  ipad := k; opad := k;
  for i in 0..63 loop
    ipad := set_byte(ipad, i, get_byte(k, i) # 54);
    opad := set_byte(opad, i, get_byte(k, i) # 92);
  end loop;
  return sha256(opad || sha256(ipad || p_msg));
end;
$$;
revoke all on function private.hmac_sha256(bytea, bytea) from public, anon, authenticated;

-- Confere o recibo e que o objeto no Storage tem o tipo que o servidor conferiu. Devolve nada ou recusa.
create or replace function private.evidence_receipt_check(p_path text, p_sha256 text, p_receipt text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_key  bytea := (select key from private.evidence_receipt_keys where id);
  v_type text := substring(p_path from '\.(pdf|png|jpg)$');
  v_mime text;
begin
  if v_key is null then
    raise exception 'Envio de evidência indisponível: recibo não configurado';
  end if;
  if v_type is null or coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' or coalesce(p_receipt, '') !~ '^[0-9a-f]{64}$'
     or encode(private.hmac_sha256(v_key, convert_to(p_path || '|' || p_sha256 || '|' || v_type, 'UTF8')), 'hex') <> p_receipt then
    raise exception 'Envio de evidência inválido: recibo do servidor não confere';
  end if;
  select o.metadata ->> 'mimetype' into v_mime from storage.objects o where o.bucket_id = 'evidencias' and o.name = p_path;
  if v_mime is distinct from (case v_type when 'pdf' then 'application/pdf' when 'png' then 'image/png' else 'image/jpeg' end) then
    raise exception 'Envio de evidência inválido: tipo declarado não é o tipo do arquivo';
  end if;
end;
$$;
revoke all on function private.evidence_receipt_check(text, text, text) from public, anon, authenticated;

-- 3. As três funções de registro: a versão antiga vai para private (fora da API) e a nova, com recibo,
--    confere e chama a antiga. auth.uid() continua o de quem chamou (vem do JWT da requisição).
do $$
begin
  if to_regprocedure('public.register_evidence_file(text,text,text)') is not null then
    alter function public.register_evidence_file(text, text, text) set schema private;
  end if;
  if to_regprocedure('public.register_answer_evidence(text,text,text)') is not null then
    alter function public.register_answer_evidence(text, text, text) set schema private;
  end if;
  if to_regprocedure('public.close_vendor_risk(uuid,text,text,text,text,text)') is not null then
    alter function public.close_vendor_risk(uuid, text, text, text, text, text) set schema private;
  end if;
end;
$$;
revoke all on function private.register_evidence_file(text, text, text) from public, anon, authenticated;
revoke all on function private.register_answer_evidence(text, text, text) from public, anon, authenticated;
revoke all on function private.close_vendor_risk(uuid, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.register_evidence_file(p_path text, p_name text, p_sha256 text, p_receipt text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.evidence_receipt_check(p_path, p_sha256, p_receipt);
  return private.register_evidence_file(p_path, p_name, p_sha256);
end;
$$;

create or replace function public.register_answer_evidence(p_path text, p_name text, p_sha256 text, p_receipt text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.evidence_receipt_check(p_path, p_sha256, p_receipt);
  return private.register_answer_evidence(p_path, p_name, p_sha256);
end;
$$;

create or replace function public.close_vendor_risk(p_risk uuid, p_reason text, p_evidence text default null,
  p_file_path text default null, p_file_name text default null, p_sha256 text default null, p_receipt text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_file_path is not null then
    perform private.evidence_receipt_check(p_file_path, p_sha256, p_receipt);
  end if;
  perform private.close_vendor_risk(p_risk, p_reason, p_evidence, p_file_path, p_file_name, p_sha256);
end;
$$;

revoke all on function public.register_evidence_file(text, text, text, text) from public, anon;
revoke all on function public.register_answer_evidence(text, text, text, text) from public, anon;
revoke all on function public.close_vendor_risk(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.register_evidence_file(text, text, text, text) to authenticated;
grant execute on function public.register_answer_evidence(text, text, text, text) to authenticated;
grant execute on function public.close_vendor_risk(uuid, text, text, text, text, text, text) to authenticated;

-- 4. Link interno da notificação: nada de "//host" ou "/\host" (sai do site no e-mail).
alter table public.notifications drop constraint if exists notifications_link_check;
alter table public.notifications add constraint notifications_link_check
  check (link ~ '^/[A-Za-z0-9/_#?=&-]*$' and link !~ '^/[/\\]') not valid;
alter table public.notifications validate constraint notifications_link_check;

commit;
