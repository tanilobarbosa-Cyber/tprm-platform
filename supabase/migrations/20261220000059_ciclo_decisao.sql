-- =====================================================================
-- TPRM Platform - Migração 059: ciclo de vida da decisão do fornecedor
--
--   Etapa 1b, fatia C2.2 do ROADMAP (revisão independente A5, M1 e M2 =
--   achados U7, U11 e U12). Casos T02, T03, T04, D05 e D09.
--
--   Problemas:
--     T04  "em contratação" e "ativo" eram texto livre: fornecedor sem
--          avaliação nenhuma virava ativo.
--     D09  a decisão comum não vencia; só a exceção tinha validade.
--     T02  o analista mudava a data da reavaliação (next_review_at) para 2035
--          e o fornecedor sumia do indicador de vencidos.
--     T03  o analista desmarcava "crítico" sozinho, e "crítico" define a alçada
--          do comitê no aceite e na exceção.
--     D05  exceção aprovada pelo CISO continuava vigente quando o fornecedor
--          virava crítico (o aceite de risco já era invalidado; a decisão não).
--
--   Correção (NIST CSF 2.0 GV.SC-06 e GV.SC-07; ISO 27001 A.5.19 a A.5.22):
--     1. Passar a "em contratação" ou "ativo" exige decisão vigente, não
--        vetada e dentro da validade.
--     2. Toda decisão vence na próxima reavaliação: ao entrar em vigor, a
--        reavaliação do fornecedor é recalculada pelo tier (12, 24 ou 36
--        meses) e vira a validade da decisão (a exceção vence no que vier
--        antes). Decisão vencida vira "vencida" (pg_cron diário, se ativo).
--     3. A data da reavaliação não muda por UPDATE direto: só o banco calcula.
--     4. Desmarcar "crítico" só por CISO ou comitê, com MFA, na função
--        uncheck_vendor_critical. Marcar continua com o analista.
--     5. Fornecedor que vira crítico devolve ao comitê a exceção vigente que
--        não foi aprovada pelo comitê (status volta a pendente).
--   O papel de quem aprovou a exceção passa a ser gravado (approved_role).
--   Tudo na trilha (audit_row_change em vendors e vendor_decisions).
--
--   Teste: supabase/tests/regressao/r31_c22_ciclo_decisao.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 058.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. Validade e papel de quem aprovou ------------------------------------------------------------
alter table public.vendor_decisions
  add column if not exists valid_until   date,
  add column if not exists approved_role text check (approved_role in ('ciso', 'committee'));
comment on column public.vendor_decisions.valid_until is 'C2.2: a decisão vale até a próxima reavaliação (a exceção, até o que vier antes).';
comment on column public.vendor_decisions.approved_role is 'C2.2: papel de quem aprovou a exceção, gravado pelo banco na aprovação.';

-- Antes da regra: papel atual de quem aprovou; validade = reavaliação do fornecedor.
update public.vendor_decisions d
   set approved_role = p.role
  from public.profiles p
 where d.approved_by = p.user_id and d.approved_role is null and p.role in ('ciso', 'committee');
update public.vendor_decisions d
   set valid_until = case when d.is_exception
                          then least(d.exception_valid_until, coalesce(v.next_review_at, (d.decided_at + interval '12 months')::date))
                          else coalesce(v.next_review_at, (d.decided_at + interval '12 months')::date) end
  from public.vendors v
 where v.id = d.vendor_id and d.status = 'vigente' and d.valid_until is null;

grant select (valid_until, approved_role) on public.vendor_decisions to authenticated;

create or replace function public.vendor_decisions_approver_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.approved_by is null then
    new.approved_role := null;
  elsif new.approved_by is distinct from old.approved_by then
    new.approved_role := public.app_role();
  else
    new.approved_role := old.approved_role;
  end if;
  return new;
end;
$$;
revoke all on function public.vendor_decisions_approver_role() from public, anon, authenticated;
drop trigger if exists vendor_decisions_approver_role on public.vendor_decisions;
create trigger vendor_decisions_approver_role
  before update of approved_by, approved_role on public.vendor_decisions
  for each row execute function public.vendor_decisions_approver_role();

-- 2. Entrar em vigor recalcula a reavaliação e dá a validade ----------------------------------
create or replace function public.decision_activate(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor uuid;
  v_tier   smallint;
  v_next   date;
begin
  select d.vendor_id, v.tier into v_vendor, v_tier
    from public.vendor_decisions d join public.vendors v on v.id = d.vendor_id
   where d.id = p_id;
  v_next := current_date + make_interval(months => case v_tier when 1 then 12 when 2 then 24 when 3 then 36 else 12 end);
  update public.vendor_decisions d set status = 'substituida'
   where d.vendor_id = v_vendor and d.status = 'vigente' and d.id <> p_id;
  update public.vendor_decisions
     set status = 'vigente',
         valid_until = case when is_exception then least(exception_valid_until, v_next) else v_next end
   where id = p_id;
  update public.vendors set next_review_at = v_next where id = v_vendor;
end;
$$;
revoke all on function public.decision_activate(uuid) from public, anon, authenticated;

-- Decisão válida para contratar ou manter ativo.
create or replace function public.vendor_has_valid_decision(p_vendor uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.vendor_decisions
     where vendor_id = p_vendor and status = 'vigente' and verdict <> 'vetado'
       and valid_until >= current_date);
$$;
revoke all on function public.vendor_has_valid_decision(uuid) from public, anon;
grant execute on function public.vendor_has_valid_decision(uuid) to authenticated;

-- Vencimento: vigente fora da validade vira "vencida" (roda agora e todo dia com pg_cron).
create or replace function public.expire_vendor_decisions_due()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.vendor_decisions set status = 'vencida'
   where status = 'vigente' and valid_until < current_date;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.expire_vendor_decisions_due() from public, anon, authenticated;

-- 3. Travas do ciclo de vida no fornecedor ------------------------------------------------------
--   Não é security definer de propósito: current_user = 'authenticated' quer dizer
--   UPDATE direto pela API; dentro das funções do banco current_user é o dono.
create or replace function public.vendors_lifecycle_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new; -- SQL Editor (carga, correção): caminho confiável, ainda na trilha
  end if;
  if new.status in ('em_contratacao', 'ativo')
     and (tg_op = 'INSERT' or new.status is distinct from old.status)
     and not public.vendor_has_valid_decision(new.id) then
    raise exception 'Ciclo de vida: para "Em contratação" ou "Ativo" o fornecedor precisa de decisão vigente, não vetada e dentro da validade';
  end if;
  if tg_op = 'UPDATE' and current_user = 'authenticated' then
    if new.next_review_at is distinct from old.next_review_at and new.tier is not distinct from old.tier then
      raise exception 'Ciclo de vida: a data da reavaliação é calculada pelo banco (tier e decisão) e não muda à mão';
    end if;
    if old.is_critical and not new.is_critical then
      raise exception 'Ciclo de vida: só CISO ou comitê desmarca fornecedor crítico';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.vendors_lifecycle_guard() from public, anon, authenticated;
-- Nome depois de vendors_compute (gatilhos rodam em ordem alfabética): vê o tier já calculado.
drop trigger if exists vendors_lifecycle_guard on public.vendors;
create trigger vendors_lifecycle_guard
  before insert or update on public.vendors
  for each row execute function public.vendors_lifecycle_guard();

-- 4. Desmarcar crítico: CISO ou comitê ---------------------------------------------------------
create or replace function public.uncheck_vendor_critical(p_vendor uuid, p_justification text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_just text := btrim(coalesce(p_justification, ''));
begin
  if not (public.has_mfa() and coalesce(public.app_role() in ('ciso', 'committee'), false)) then
    raise exception 'Ciclo de vida: só CISO ou comitê desmarca fornecedor crítico';
  end if;
  if char_length(v_just) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres) para marcar ou desmarcar fornecedor crítico';
  end if;
  if not public.can_see_vendor(p_vendor) then
    raise exception 'Ciclo de vida: fornecedor não encontrado';
  end if;
  update public.vendors set is_critical = false, critical_justification = left(v_just, 1000)
   where id = p_vendor and is_critical;
  if not found then
    raise exception 'Ciclo de vida: este fornecedor não está marcado como crítico';
  end if;
end;
$$;
revoke all on function public.uncheck_vendor_critical(uuid, text) from public, anon;
grant execute on function public.uncheck_vendor_critical(uuid, text) to authenticated;

-- 5. Virou crítico: exceção sem o comitê volta para o comitê -----------------------------------
create or replace function public.vendors_critical_decision_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_critical and not old.is_critical then
    update public.vendor_decisions
       set status = 'pendente', approved_by = null, approved_at = null,
           exception_valid_until = null, valid_until = null,
           approval_note = 'Voltou ao comitê: o fornecedor passou a crítico'
     where vendor_id = new.id and is_exception and status = 'vigente'
       and approved_role is distinct from 'committee';
  end if;
  return null;
end;
$$;
revoke all on function public.vendors_critical_decision_check() from public, anon, authenticated;
drop trigger if exists vendors_critical_decision_check on public.vendors;
create trigger vendors_critical_decision_check
  after update of is_critical on public.vendors
  for each row execute function public.vendors_critical_decision_check();

-- 6. Roda o vencimento agora e agenda (se pg_cron estiver ativo) --------------------------------
select public.expire_vendor_decisions_due();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'expire-vendor-decisions';
    perform cron.schedule('expire-vendor-decisions', '10 9 * * *', 'select public.expire_vendor_decisions_due()');
  else
    raise notice 'pg_cron não está ativo: as telas já tratam decisão fora da validade como vencida';
  end if;
end;
$$;

commit;
