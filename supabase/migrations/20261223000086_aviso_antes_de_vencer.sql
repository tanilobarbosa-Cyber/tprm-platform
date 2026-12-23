-- =====================================================================
-- 086 · UX-16 (item 41 da revisão de UX): aviso antes de vencer
--
-- Antes: a plataforma só lembrava prazo de questionário e de ação. Uma
-- decisão sobre fornecedor (com ou sem exceção) ou um aceite de risco
-- vencia sem ninguém ser avisado; as telas só mostravam depois de abrir.
-- Mercado (conferência em docs/propostas/ux-telas-centerline.md): ServiceNow
-- (Policy Exceptions, VRM) e OneTrust avisam o dono antes da validade
-- acabar, em mais de uma janela, com link para o item.
--
-- Agora:
--  1) Tipo novo de aviso 'validade_proxima'.
--  2) private.notify_upcoming_expirations(), uma vez por dia (pg_cron):
--       decisão vigente que vence em até 60 dias e de novo em até 15 dias
--         -> analistas e dono do negócio do fornecedor;
--            se for exceção, também CISO e comitê
--       aceite de risco aprovado que vence em até 30 dias e em até 7 dias
--         -> dono do risco e quem pediu o aceite
--     Um aviso por item, janela e pessoa (dedupe_key): rodar de novo não
--     repete. Só pessoas ativas, com acesso dentro da validade; visitante e
--     auditor não recebem. O aviso só leva o link: renovar continua sendo
--     feito na plataforma, com login e MFA.
--  3) Minha conta > Avisos por e-mail ganha o tipo novo (base: 084).
-- =====================================================================

begin;

-- 1. Tipo novo (lista da 085 + 'validade_proxima') ------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'questionario_enviado', 'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo',
  'questionario_respondido', 'evidencia_recebida', 'revisar_risco', 'questionario_devolvido',
  'aprovacao_pendente', 'ajuda_acesso', 'app_liberado', 'validade_proxima'));

-- 2. Avisos antes de vencer -----------------------------------------------------------------------
create or replace function private.notify_upcoming_expirations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer := 0;
  v_rows integer;
begin
  -- Decisões vigentes: janelas de 60 e 15 dias.
  with alvo as (
    select d.id, d.vendor_id, d.valid_until, d.is_exception, v.name as vendor_name, v.business_owner_id,
           case when d.valid_until - current_date <= 15 then '15' else '60' end as janela
      from public.vendor_decisions d
      join public.vendors v on v.id = d.vendor_id
     where d.status = 'vigente'
       and d.valid_until is not null
       and d.valid_until >= current_date
       and d.valid_until <= current_date + 60
  ),
  quem as (
    select a.*, p.user_id
      from alvo a
      join public.profiles p
        on p.is_active
       and (p.access_expires_at is null or p.access_expires_at > now())
       and p.role not in ('visitante', 'auditor')
       and (p.role = 'analyst'
            or p.user_id = a.business_owner_id
            or (a.is_exception and p.role in ('ciso', 'committee')))
  )
  insert into public.notifications (user_id, vendor_id, kind, title, body, link, ref_id, dedupe_key)
  select distinct on (q.user_id, q.id)
         q.user_id, q.vendor_id, 'validade_proxima',
         left(case when q.is_exception then 'Exceção' else 'Decisão' end || ' de ' || q.vendor_name
              || ' vence em ' || to_char(q.valid_until, 'DD/MM/YYYY'), 200),
         'Faltam ' || (q.valid_until - current_date) || ' dia(s). Reavalie o fornecedor antes da data para não ficar sem decisão vigente.',
         '/painel/decisoes?aba=vencem',
         q.id,
         'validade:decisao:' || q.id || ':' || q.janela
    from quem q
  on conflict (coalesce(contact_id, user_id), dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics v_rows = row_count;
  v_n := v_n + v_rows;

  -- Aceites de risco aprovados: janelas de 30 e 7 dias.
  with alvo as (
    select ra.id, ra.risk_id, ra.valid_until, ra.requested_by, r.risk_owner_id, r.vendor_id, r.title,
           case when ra.valid_until - current_date <= 7 then '7' else '30' end as janela
      from public.risk_acceptances ra
      join public.vendor_risks r on r.id = ra.risk_id
     where ra.status = 'aprovado'
       and ra.valid_until >= current_date
       and ra.valid_until <= current_date + 30
  ),
  quem as (
    select a.*, p.user_id
      from alvo a
      join public.profiles p
        on p.is_active
       and (p.access_expires_at is null or p.access_expires_at > now())
       and p.role not in ('visitante', 'auditor')
       and p.user_id in (a.risk_owner_id, a.requested_by)
  )
  insert into public.notifications (user_id, vendor_id, kind, title, body, link, ref_id, dedupe_key)
  select distinct on (q.user_id, q.id)
         q.user_id, q.vendor_id, 'validade_proxima',
         left('Aceite do risco "' || q.title || '" vence em ' || to_char(q.valid_until, 'DD/MM/YYYY'), 200),
         'Faltam ' || (q.valid_until - current_date) || ' dia(s). Peça um aceite novo ou trate o risco antes da data.',
         '/painel/riscos/' || q.risk_id,
         q.id,
         'validade:aceite:' || q.id || ':' || q.janela
    from quem q
  on conflict (coalesce(contact_id, user_id), dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics v_rows = row_count;
  return v_n + v_rows;
end;
$$;
revoke all on function private.notify_upcoming_expirations() from public, anon, authenticated;

-- 3. Avisos por e-mail: o tipo novo pode ser desligado (base: 084) ---------------------------------
alter table public.email_preferences drop constraint if exists email_preferences_kinds_check;
alter table public.email_preferences add constraint email_preferences_kinds_check check (off_kinds <@ array[
  'aprovacao_pendente', 'questionario_respondido', 'evidencia_recebida', 'revisar_risco',
  'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo', 'validade_proxima']::text[]);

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
                        'acao_nova', 'acao_devolvida', 'acao_validada', 'prazo_proximo', 'validade_proxima']::text[] then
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

-- 4. Roda agora e agenda (se pg_cron estiver ativo) -----------------------------------------------
select private.notify_upcoming_expirations();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'notify-upcoming-expirations';
    perform cron.schedule('notify-upcoming-expirations', '20 9 * * *', 'select private.notify_upcoming_expirations()');
  else
    raise notice 'pg_cron não está ativo: os avisos antes de vencer não saem sozinhos (as telas continuam mostrando o que vence)';
  end if;
end;
$$;

commit;
