-- 039: RBAC, contato da avaliação e e-mail no cadastro do fornecedor (passo 5 do I2b).
--
-- Continuação da 038. Além de vendor_contacts, havia dado pessoal de contato em duas colunas
-- que qualquer membro lia (RLS de linha `is_member()`):
--   * assessments.contact_name e contact_email: a pessoa que recebe o questionário;
--   * vendors.contact_email: e-mail de contato do cadastro do fornecedor.
-- RLS filtra linha, não coluna. Por isso a correção usa privilégio de coluna:
--   1. o papel `authenticated` perde o SELECT da tabela e ganha SELECT coluna a coluna,
--      menos as colunas de contato (e assessments.token_hash, que a tela nunca lê);
--   2. quem pode ler contato (can_read_vendor_contacts(), 038: analista, admin e Encarregado,
--      com MFA) lê por duas funções security definer: assessment_contacts() e
--      vendor_contact_email(). Os demais recebem zero linhas ou null.
-- Gravar não muda: INSERT e UPDATE continuam como estavam (analista e admin, pelo RLS).
-- As funções do portal do fornecedor já são security definer e não mudam.
--
-- ATENÇÃO para migrações futuras: coluna nova em `vendors` ou `assessments` nasce SEM
-- leitura para `authenticated`. Rode de novo o bloco 1 abaixo (ele é idempotente) ou dê
-- `grant select (coluna)` na própria migração; senão a tela recebe "permission denied".
-- Idempotente.

begin;

-- 1. Leitura coluna a coluna ------------------------------------------------------------------
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'vendors'
    and column_name not in ('contact_email');
  revoke select on public.vendors from anon, authenticated;
  execute format('grant select (%s) on public.vendors to authenticated', v_cols);

  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'assessments'
    and column_name not in ('contact_name', 'contact_email', 'token_hash');
  revoke select on public.assessments from anon, authenticated;
  execute format('grant select (%s) on public.assessments to authenticated', v_cols);
end $$;

-- 2. Leitura do contato por quem pode ----------------------------------------------------------
create or replace function public.assessment_contacts(p_ids uuid[])
returns table (id uuid, contact_name text, contact_email text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.contact_name, a.contact_email
  from public.assessments a
  where public.can_read_vendor_contacts() and a.id = any(p_ids);
$$;

create or replace function public.vendor_contact_email(p_vendor uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select v.contact_email from public.vendors v
  where public.can_read_vendor_contacts() and v.id = p_vendor;
$$;

revoke all on function public.assessment_contacts(uuid[]) from public, anon;
revoke all on function public.vendor_contact_email(uuid) from public, anon;
grant execute on function public.assessment_contacts(uuid[]) to authenticated;
grant execute on function public.vendor_contact_email(uuid) to authenticated;

commit;

-- Conferência: as colunas de contato não aparecem para `authenticated` (deve voltar 0 linhas).
select table_name, column_name from information_schema.column_privileges
where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'SELECT'
  and (table_name, column_name) in (('vendors', 'contact_email'), ('assessments', 'contact_name'),
                                    ('assessments', 'contact_email'), ('assessments', 'token_hash'));
