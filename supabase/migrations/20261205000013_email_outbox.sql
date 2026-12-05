-- =====================================================================
-- TPRM Platform - Migration 013: e-mail outbox (notifications -> e-mail)
--
--   The notifications of 012 are also sent by e-mail by the app server
--   (Gmail SMTP of the project, free). The server has NO service key:
--   it calls two functions that only work with an OUTBOX KEY whose
--   SHA-256 is stored here. The key lives only in a Vercel env var.
--
--   * rotate_outbox_key(): admin (or SQL Editor) gets a new key once.
--   * claim_email_outbox(key, limit): returns pending e-mails (recipient,
--     subject, text) and locks them for 10 minutes. Skips synthetic
--     domains (example.com, .test, .invalid, .example) and inactive
--     contacts. Daily cap of 400 sends (Gmail allows ~500/day).
--   * mark_email_result(key, id, ok): records sent / error.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 012.
-- Then run:  select public.rotate_outbox_key();  and copy the result to
-- Vercel as OUTBOX_KEY (Secret). Never paste it anywhere else.
-- =====================================================================

begin;

alter table public.notifications
  add column email_status     text check (email_status in ('enviado', 'ignorado', 'erro')),
  add column email_claimed_at timestamptz,
  add column email_attempts   smallint not null default 0;

create table public.email_outbox_keys (
  id          boolean primary key default true check (id),
  key_hash    bytea not null,
  rotated_at  timestamptz not null default now(),
  rotated_by  uuid
);

alter table public.email_outbox_keys enable row level security;
alter table public.email_outbox_keys force row level security;
revoke all on public.email_outbox_keys from anon, authenticated;

create or replace function public.rotate_outbox_key()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Somente admin gera a chave da fila de e-mail';
  end if;
  insert into public.email_outbox_keys (id, key_hash, rotated_at, rotated_by)
  values (true, sha256(convert_to(v_key, 'UTF8')), now(), auth.uid())
  on conflict (id) do update set key_hash = excluded.key_hash, rotated_at = now(), rotated_by = auth.uid();
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(), coalesce(public.app_role(), current_user::text), 'UPDATE', 'email_outbox_keys', 'rotate', null,
          jsonb_build_object('rotated_at', now()));
  return v_key;
end;
$$;

revoke all on function public.rotate_outbox_key() from public, anon;
grant execute on function public.rotate_outbox_key() to authenticated;

create or replace function public.outbox_key_ok(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_key ~ '^[0-9a-f]{64}$'
     and exists (select 1 from public.email_outbox_keys where key_hash = sha256(convert_to(p_key, 'UTF8')));
$$;

revoke all on function public.outbox_key_ok(text) from public, anon, authenticated;

create or replace function public.claim_email_outbox(p_key text, p_limit int default 20)
returns table (id uuid, recipient text, subject text, body text, link text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_left int;
begin
  if not public.outbox_key_ok(p_key) then
    raise exception 'Chave da fila inválida';
  end if;

  -- Skip what must never leave: synthetic domains, inactive contacts, old items.
  update public.notifications n
     set email_status = 'ignorado', emailed_at = now()
   where n.emailed_at is null
     and (n.created_at < now() - interval '3 days'
          or exists (select 1 from public.vendor_contacts c where c.id = n.contact_id
                     and (not c.active or c.email ~* '(@example\.(com|org|net)|\.(test|invalid|example|localhost))$'))
          or exists (select 1 from auth.users u where u.id = n.user_id
                     and coalesce(u.email, '') ~* '(@example\.(com|org|net)|\.(test|invalid|example|localhost))$')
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
         c.link
  from claimed c
  left join public.vendor_contacts vc on vc.id = c.contact_id
  left join auth.users u on u.id = c.user_id
  where coalesce(vc.email, u.email) is not null;
end;
$$;

create or replace function public.mark_email_result(p_key text, p_id uuid, p_ok boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.outbox_key_ok(p_key) then
    raise exception 'Chave da fila inválida';
  end if;
  update public.notifications
     set email_status = case when p_ok then 'enviado' else 'erro' end,
         emailed_at   = case when p_ok then now() else null end,
         email_claimed_at = null
   where id = p_id and emailed_at is null;
end;
$$;

-- Called by the app server with the anon key + OUTBOX_KEY (no service key).
revoke all on function public.claim_email_outbox(text, int) from public;
revoke all on function public.mark_email_result(text, uuid, boolean) from public;
grant execute on function public.claim_email_outbox(text, int) to anon, authenticated;
grant execute on function public.mark_email_result(text, uuid, boolean) to anon, authenticated;

commit;
