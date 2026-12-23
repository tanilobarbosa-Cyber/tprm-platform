-- =====================================================================
-- Migração 080 (UX-12): exportar a trilha de auditoria fica registrado.
--
-- Antes: a trilha só podia ser lida na tela, sem exportação.
-- Mercado: NIST SP 800-53 AU-7 (relatório e exportação da trilha sem
-- alterar o original) e AU-9 (proteção da trilha: quem tira cópia dela
-- também fica registrado). O desenho aprovado (risco do item 23) pede que
-- a exportação vá para a trilha.
--
-- Agora:
--  1) trail_exports: uma linha por exportação, com quem, papel, filtros e
--     número de linhas. Só se grava pela função abaixo; não se altera nem se
--     apaga (append-only, como o audit_log). Lida por admin e auditor, com
--     MFA, como a trilha.
--  2) O gatilho de auditoria de sempre (audit_row_change) põe cada
--     exportação no audit_log, então ela aparece na própria trilha.
--  3) log_trail_export(filtros, linhas): só admin ou auditor com MFA. O app
--     chama antes de entregar o arquivo; se a gravação falhar, não exporta.
--     O auditor continua sem gravar em nenhuma outra tabela.
--  4) block_visitor_writes (versão vigente, da 064) ganha uma exceção só
--     para o audit_log, e só com a marca de operação 'app.trail_export',
--     que apenas log_trail_export liga (private.op_set não é chamável pela
--     API). Sem isso o gatilho do audit_log barraria a linha da exportação
--     feita pelo auditor.
-- =====================================================================

begin;

CREATE OR REPLACE FUNCTION public.block_visitor_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- 080: a linha da trilha da exportação, gravada por log_trail_export (marca da transação).
  if tg_table_name = 'audit_log' and private.op_get('app.trail_export') = 'on' then
    return null;
  end if;
  if not private.trusted_backend() and public.is_visitor() then
    raise exception 'Somente leitura: visitante não altera dados';
  end if;
  if not private.trusted_backend() and public.is_auditor() then
    raise exception 'Somente leitura: auditor não altera dados';
  end if;
  return null;
end;
$function$;

create table if not exists public.trail_exports (
  id         uuid primary key default gen_random_uuid(),
  at         timestamptz not null default now(),
  user_id    uuid not null,
  role       text not null,
  filters    jsonb not null default '{}'::jsonb check (jsonb_typeof(filters) = 'object' and length(filters::text) <= 2000),
  row_count  integer not null check (row_count between 0 and 100000)
);

alter table public.trail_exports enable row level security;
alter table public.trail_exports force row level security;

revoke all on public.trail_exports from public, anon, authenticated;
grant select on public.trail_exports to authenticated;

drop policy if exists trail_exports_select_admin_auditor on public.trail_exports;
create policy trail_exports_select_admin_auditor on public.trail_exports
  for select to authenticated
  using ((select public.is_admin()) or ((select public.has_mfa()) and (select public.app_role()) = 'auditor'));

-- Append-only: nem o dono do banco altera ou apaga pela API.
create or replace function public.trail_exports_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'trail_exports é só de inclusão: % não é permitido', tg_op;
end;
$$;

drop trigger if exists trail_exports_no_update_delete on public.trail_exports;
create trigger trail_exports_no_update_delete
  before update or delete on public.trail_exports
  for each row execute function public.trail_exports_append_only();
drop trigger if exists trail_exports_no_truncate on public.trail_exports;
create trigger trail_exports_no_truncate
  before truncate on public.trail_exports
  for each statement execute function public.trail_exports_append_only();

drop trigger if exists trail_exports_audit on public.trail_exports;
create trigger trail_exports_audit
  after insert on public.trail_exports
  for each row execute function public.audit_row_change();

create or replace function public.log_trail_export(p_filters jsonb, p_rows integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.app_role();
  v_id   uuid;
begin
  if auth.uid() is null or not public.has_mfa() or v_role is null or v_role not in ('admin', 'auditor') then
    raise exception 'Só administrador ou auditor, com MFA, exporta a trilha';
  end if;
  if p_rows is null or p_rows < 0 or p_rows > 100000 then
    raise exception 'Número de linhas inválido';
  end if;
  perform private.op_set('app.trail_export', 'on', true);
  insert into public.trail_exports (user_id, role, filters, row_count)
  values (auth.uid(), v_role, coalesce(p_filters, '{}'::jsonb), p_rows)
  returning id into v_id;
  perform private.op_set('app.trail_export', 'off', true);
  return v_id;
end;
$$;
revoke all on function public.log_trail_export(jsonb, integer) from public, anon;
grant execute on function public.log_trail_export(jsonb, integer) to authenticated;

commit;
