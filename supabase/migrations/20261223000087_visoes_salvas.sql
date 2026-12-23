-- =====================================================================
-- 087 · UX-16b (item 40, página 13 do desenho): visões salvas
--
-- Cada pessoa da equipe guarda os filtros que usa sempre ("Tier 1 de TI",
-- "Reavaliar este mês") e volta a eles com um clique, sem refazer a busca.
-- Mercado (conferência em docs/propostas/ux-telas-centerline.md): Jira
-- (filtros salvos), Linear e ServiceNow (visões de lista pessoais) guardam
-- só os filtros, por pessoa; o dado continua passando pela permissão de
-- quem abre a visão.
--
--  1) saved_views: uma linha por visão, da própria pessoa. Guarda só o
--     texto dos filtros (query string), nunca dado de fornecedor. Quem abre
--     a visão continua vendo só o que a RLS das tabelas deixa.
--  2) save_view / delete_view: únicas formas de gravar. MFA, papel que
--     grava (visitante e auditor não), nome de 1 a 40 caracteres, filtro só
--     com as chaves conhecidas, no máximo 20 visões por pessoa e tela.
--  3) Trilha: criar e apagar vão para audit_log (audit_row_change).
-- =====================================================================

begin;

create table if not exists public.saved_views (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  page       text not null,
  name       text not null,
  query      text not null default '',
  created_at timestamptz not null default now(),
  constraint saved_views_page_check check (page in ('fornecedores')),
  constraint saved_views_name_check check (char_length(btrim(name)) between 1 and 40),
  -- Só chaves de filtro conhecidas, com valores curtos e sem caracteres de marcação.
  constraint saved_views_query_check check (
    char_length(query) <= 300
    and query ~ '^((q|tier|area|status|critico|dono|reavaliar)=[A-Za-z0-9%._~+-]{0,120}(&|$))*$'
  )
);

create unique index if not exists saved_views_user_page_name
  on public.saved_views (user_id, page, lower(btrim(name)));

alter table public.saved_views enable row level security;
alter table public.saved_views force row level security;
revoke all on public.saved_views from anon, authenticated;
grant select on public.saved_views to authenticated;

drop policy if exists saved_views_select_own on public.saved_views;
create policy saved_views_select_own on public.saved_views
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_mfa()));

drop trigger if exists saved_views_audit on public.saved_views;
create trigger saved_views_audit
  after insert or update or delete on public.saved_views
  for each row execute function public.audit_row_change();

-- Visitante e auditor não gravam (mesma trava de todas as tabelas, 027 e 064).
drop trigger if exists zz_block_visitor_writes on public.saved_views;
create trigger zz_block_visitor_writes before insert or update or delete on public.saved_views
  for each statement execute function public.block_visitor_writes();

create or replace function public.save_view(p_page text, p_name text, p_query text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_query text := coalesce(p_query, '');
  v_id    uuid;
begin
  if auth.uid() is null or not public.has_mfa() or not public.is_member() then
    raise exception using message = 'Entre com MFA para salvar a visão';
  end if;
  if public.app_role() in ('visitante', 'auditor') then
    raise exception using message = 'Conta só de leitura: a visão não pode ser salva';
  end if;
  if p_page is distinct from 'fornecedores' then
    raise exception using message = 'Tela sem visões salvas';
  end if;
  if char_length(v_name) not between 1 and 40 then
    raise exception using message = 'Dê um nome de até 40 caracteres para a visão';
  end if;
  if exists (select 1 from public.saved_views
              where user_id = auth.uid() and page = p_page and lower(btrim(name)) = lower(v_name)) then
    raise exception using message = 'Você já tem uma visão com esse nome';
  end if;
  if (select count(*) from public.saved_views where user_id = auth.uid() and page = p_page) >= 20 then
    raise exception using message = 'Limite de 20 visões nesta tela: apague uma antes de salvar outra';
  end if;
  insert into public.saved_views (user_id, page, name, query)
  values (auth.uid(), p_page, v_name, v_query)
  returning id into v_id;
  return v_id;
exception
  when check_violation then
    raise exception using message = 'Filtro inválido para salvar como visão';
end;
$$;
revoke all on function public.save_view(text, text, text) from public, anon;
grant execute on function public.save_view(text, text, text) to authenticated;

create or replace function public.delete_view(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_mfa() or not public.is_member() then
    raise exception using message = 'Entre com MFA para apagar a visão';
  end if;
  if public.app_role() in ('visitante', 'auditor') then
    raise exception using message = 'Conta só de leitura: a visão não pode ser apagada';
  end if;
  delete from public.saved_views where id = p_id and user_id = auth.uid();
  if not found then
    raise exception using message = 'Visão não encontrada';
  end if;
end;
$$;
revoke all on function public.delete_view(uuid) from public, anon;
grant execute on function public.delete_view(uuid) to authenticated;

commit;
