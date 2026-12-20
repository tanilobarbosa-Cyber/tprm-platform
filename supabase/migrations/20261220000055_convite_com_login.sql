-- TPRM Platform - Migração 055: o link do fornecedor vira convite; responder exige login.
-- Fatia S1 (homologação da 053, 20/12/2026): pelo link anônimo qualquer pessoa com o link
-- respondia como o fornecedor e a trilha registrava "fornecedor_portal" sem usuário.
-- Decisão do Tanilo (20/12): o fornecedor só responde autenticado (código no e-mail),
-- como Vanta (link mágico pessoal) e ServiceNow (conta de contato).
--
-- O que muda:
--   1. anon e authenticated perdem o EXECUTE de portal_open, portal_save, portal_submit,
--      portal_actions_open e portal_action_submit. As funções ficam no banco só para as
--      cargas de demonstração, que rodam como dono (SQL Editor), e para reverter.
--   2. Novas portal_invite e portal_action_invite: com o token válido, devolvem só o
--      mínimo para a tela de login do convite (fornecedor, prazo, dica do e-mail com
--      máscara). Nenhuma resposta, controle ou ação sai por elas.
--   3. Responder, anexar e enviar seguem só pelas funções do portal com login
--      (vendor_assessment_*, vendor_action_submit), que conferem o contato pelo auth.uid().
--      Assim a trilha (audit_log.actor_id) sempre tem a pessoa.

-- E-mail com máscara: duas primeiras letras e o domínio (co•••••@fornecedor.example).
create or replace function public.mask_email(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_email is null or position('@' in p_email) < 2 then null
    else left(split_part(p_email, '@', 1), 2) || '•••••@' || split_part(p_email, '@', 2)
  end;
$$;
revoke all on function public.mask_email(text) from public, anon, authenticated;

-- 1. Fim da resposta anônima.
revoke execute on function public.portal_open(text) from public, anon, authenticated;
revoke execute on function public.portal_save(text, int, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.portal_submit(text) from public, anon, authenticated;
revoke execute on function public.portal_actions_open(text) from public, anon, authenticated;
revoke execute on function public.portal_action_submit(text, uuid, text) from public, anon, authenticated;

-- 2. Convite do questionário: o token só diz para qual avaliação o login leva.
create or replace function public.portal_invite(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype := public.portal_assessment(p_token);
begin
  if v_a.id is null then
    return null; -- mesma resposta para link errado, vencido ou revogado
  end if;
  return jsonb_build_object(
    'assessment_id', v_a.id,
    'vendor', (select name from public.vendors where id = v_a.vendor_id),
    'due_date', v_a.due_date,
    'email_hint', public.mask_email(v_a.contact_email),
    -- o e-mail do convite já pode entrar no portal? (senão a equipe precisa cadastrá-lo)
    'contact_has_portal', exists (
      select 1 from public.vendor_contacts c
       where c.vendor_id = v_a.vendor_id and c.active
         and lower(c.email) = lower(v_a.contact_email)));
end;
$$;
revoke all on function public.portal_invite(text) from public;
grant execute on function public.portal_invite(text) to anon, authenticated;

-- Convite do plano de ação: idem, leva ao login do portal (aba de ações).
create or replace function public.portal_action_invite(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_vendor uuid := public.portal_action_vendor(p_token);
begin
  if v_vendor is null then
    return null;
  end if;
  return jsonb_build_object('vendor', (select name from public.vendors where id = v_vendor));
end;
$$;
revoke all on function public.portal_action_invite(text) from public;
grant execute on function public.portal_action_invite(text) to anon, authenticated;

-- Avaliações abertas cujo contato ainda não tem acesso ao portal: depois desta migração,
-- o link delas leva a um login que esse e-mail não consegue fazer. A equipe cadastra o
-- contato (Fornecedor > Contatos do portal). A lista sai no aviso abaixo e na prova
-- supabase/tests/055_prova_staging.sql.
do $$
declare
  v_n int;
begin
  select count(*) into v_n
    from public.assessments a
   where a.status in ('enviado', 'em_andamento')
     and not exists (select 1 from public.vendor_contacts c
                      where c.vendor_id = a.vendor_id and c.active
                        and lower(c.email) = lower(a.contact_email));
  raise notice '055: % avaliação(ões) aberta(s) com contato sem acesso ao portal', v_n;
end;
$$;
