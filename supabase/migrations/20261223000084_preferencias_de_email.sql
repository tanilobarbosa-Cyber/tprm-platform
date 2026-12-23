-- =====================================================================
-- 084 · UX-15b (item 36, Minha conta > Avisos por e-mail)
--
-- Cada pessoa da equipe escolhe quais avisos também chegam por e-mail.
-- O sino continua recebendo tudo: desligar o e-mail nunca apaga o aviso.
-- Mercado (conferência em docs/propostas/ux-telas-centerline.md): GitHub,
-- Atlassian e ServiceNow deixam a pessoa desligar o e-mail por tipo de
-- aviso e mantêm o aviso dentro do produto.
--
--  1) email_preferences: uma linha por pessoa, com os tipos desligados.
--     Só a própria pessoa lê; grava só por set_email_preferences (MFA,
--     papel que grava). Cada mudança vai para a trilha (audit_row_change).
--  2) claim_email_outbox (base: 078) marca como 'ignorado' o e-mail de um
--     tipo que a pessoa desligou. O aviso no sino fica igual.
-- =====================================================================

begin;

create table if not exists public.email_preferences (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  off_kinds  text[] not null default '{}',
  updated_at timestamptz not null default now(),
  constraint email_preferences_kinds_check check (off_kinds <@ array[
    'aprovacao_pendente', 'questionario_respondido', 'evidencia_recebida', 'revisar_risco',
    'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo']::text[])
);

alter table public.email_preferences enable row level security;
alter table public.email_preferences force row level security;
revoke all on public.email_preferences from anon, authenticated;
grant select on public.email_preferences to authenticated;

drop policy if exists email_preferences_select_own on public.email_preferences;
create policy email_preferences_select_own on public.email_preferences
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_mfa()));

drop trigger if exists email_preferences_audit on public.email_preferences;
create trigger email_preferences_audit
  after insert or update on public.email_preferences
  for each row execute function public.audit_row_change();

-- Visitante e auditor não gravam (mesma trava de todas as tabelas, 027 e 064).
drop trigger if exists zz_block_visitor_writes on public.email_preferences;
create trigger zz_block_visitor_writes before insert or update or delete on public.email_preferences
  for each statement execute function public.block_visitor_writes();

create or replace function public.set_email_preferences(p_off text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_off text[] := coalesce((select array_agg(distinct k order by k) from unnest(coalesce(p_off, '{}')) k), '{}');
begin
  if auth.uid() is null or not public.has_mfa() or not public.is_member() then
    raise exception using message = 'Entre com MFA para mudar os avisos por e-mail';
  end if;
  if public.app_role() in ('visitante', 'auditor') then
    raise exception using message = 'Conta só de leitura: os avisos por e-mail não mudam';
  end if;
  if not v_off <@ array['aprovacao_pendente', 'questionario_respondido', 'evidencia_recebida', 'revisar_risco',
                        'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo']::text[] then
    raise exception using message = 'Tipo de aviso desconhecido';
  end if;
  insert into public.email_preferences (user_id, off_kinds, updated_at)
  values (auth.uid(), v_off, now())
  on conflict (user_id) do update
    set off_kinds = excluded.off_kinds, updated_at = now()
    where public.email_preferences.off_kinds is distinct from excluded.off_kinds;
end;
$$;
revoke all on function public.set_email_preferences(text[]) from public, anon;
grant execute on function public.set_email_preferences(text[]) to authenticated;

-- claim_email_outbox: corpo da 078, com o tipo desligado pela pessoa no "ignorado".
create or replace function public.claim_email_outbox(p_key text, p_limit int default 20)
returns table (id uuid, recipient text, subject text, body text, link text, kind text, due date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_left int;
begin
  if not public.outbox_key_ok(p_key) then
    raise exception using message = 'Chave da fila inválida';
  end if;

  -- Skip what must never leave: synthetic domains, inactive contacts, old items,
  -- and (084) kinds the person turned off for e-mail. The bell keeps them.
  update public.notifications n
     set email_status = 'ignorado', emailed_at = now()
   where n.emailed_at is null
     and (n.created_at < now() - interval '3 days'
          or exists (select 1 from public.vendor_contacts c where c.id = n.contact_id
                     and (not c.active or c.email ~* '(@example\.(com|org|net)|\.(test|invalid|example|localhost))$'))
          or exists (select 1 from auth.users u where u.id = n.user_id
                     and coalesce(u.email, '') ~* '(@example\.(com|org|net)|\.(test|invalid|example|localhost))$')
          or exists (select 1 from public.email_preferences p where p.user_id = n.user_id and n.kind = any (p.off_kinds))
          or n.email_attempts >= 3);

  select greatest(0, 400 - count(*)) into v_left
  from public.notifications where email_status = 'enviado' and emailed_at > now() - interval '1 day';

  return query
  with picked as (
    select n.id from public.notifications n
    where n.emailed_at is null
      and (n.email_claimed_at is null or n.email_claimed_at < now() - interval '10 minutes')
    order by n.created_at
    limit least(greatest(p_limit, 0), 50, v_left)
    for update skip locked
  ), claimed as (
    update public.notifications n
       set email_claimed_at = now(), email_attempts = n.email_attempts + 1
      from picked where n.id = picked.id
    returning n.*
  )
  select c.id,
         coalesce(vc.email, u.email)::text,
         c.title,
         coalesce(c.body, ''),
         c.link,
         c.kind,
         coalesce(a.due_date, ra.due_date)
  from claimed c
  left join public.vendor_contacts vc on vc.id = c.contact_id
  left join auth.users u on u.id = c.user_id
  left join public.assessments a
         on a.id = c.ref_id and c.kind in ('questionario_enviado', 'questionario_devolvido', 'prazo_proximo')
  left join public.remediation_actions ra
         on ra.id = c.ref_id and c.kind in ('acao_nova', 'acao_devolvida', 'prazo_proximo')
  where coalesce(vc.email, u.email) is not null;
end;
$$;
revoke all on function public.claim_email_outbox(text, int) from public;
grant execute on function public.claim_email_outbox(text, int) to anon, authenticated;

commit;
