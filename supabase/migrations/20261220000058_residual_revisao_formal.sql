-- =====================================================================
-- TPRM Platform - Migração 058: risco só muda por revisão formal; queda grande pede segunda pessoa
--
--   Etapa 1b, fatia C2.1 do ROADMAP (revisão independente A4 = achado U6;
--   auditoria 3.7). Casos R02 e R03.
--
--   Problema: authenticated tinha UPDATE na tabela vendor_risks inteira. O
--   analista baixava residual, inerente, categoria e resposta por UPDATE
--   direto, sem nota, sem próxima revisão e sem ninguém conferir (R02). E a
--   revisão formal (review_risk) aceitava qualquer queda: um risco crítico
--   virava baixo com uma frase (R03).
--
--   Correção (prática de mercado: mudança de avaliação de risco com
--   justificativa e, quando relevante, segregação de funções; ISO 31000 6.6,
--   ISO 27001 6.1.3 e 9.3):
--     1. UPDATE direto só nas colunas de dono (risk_owner_id e
--        owner_change_reason, troca de dono que já tem regra própria). O
--        resto muda só por funções security definer.
--     2. review_risk passa a aceitar também inerente (P x I), categoria e
--        resposta (opcionais; nulo = não muda). Exige nota, como antes.
--     3. Queda grande = nível do residual ou do inerente cai dois níveis ou
--        mais (crítico > médio, alto > baixo) ou a nota cai mais de 8
--        pontos. Nesse caso a revisão vira pedido pendente
--        (risk_review_requests) e só vale quando CISO ou comitê aprova;
--        quem pediu não aprova. Pedido recusado não muda o risco.
--   Tudo na trilha (audit_row_change nas duas tabelas).
--
--   Teste: supabase/tests/regressao/r30_c21_residual.sql (R02, R03 e positivos).
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 057.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

-- 1. UPDATE direto só nas colunas de dono ------------------------------------------------------
revoke update on public.vendor_risks from authenticated;
grant update (risk_owner_id, owner_change_reason) on public.vendor_risks to authenticated;

-- 2. Pedidos de revisão com queda grande ----------------------------------------------------------
create table if not exists public.risk_review_requests (
  id              uuid primary key default gen_random_uuid(),
  risk_id         uuid not null references public.vendor_risks (id) on delete cascade,
  likelihood      smallint not null check (likelihood between 1 and 5),
  impact          smallint not null check (impact between 1 and 5),
  res_likelihood  smallint not null check (res_likelihood between 1 and 5),
  res_impact      smallint not null check (res_impact between 1 and 5),
  tgt_likelihood  smallint check (tgt_likelihood between 1 and 5),
  tgt_impact      smallint check (tgt_impact between 1 and 5),
  tgt_date        date,
  category        text not null check (category in
    ('seguranca', 'privacidade', 'continuidade', 'concentracao', 'regulatorio')),
  response        text not null check (response in ('tratar', 'aceitar', 'evitar', 'transferir')),
  before_inherent smallint not null,
  before_residual smallint not null,
  note            text not null check (char_length(note) between 10 and 1000),
  status          text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada')),
  requested_by    uuid not null references auth.users (id),
  requested_at    timestamptz not null default now(),
  decided_by      uuid references auth.users (id),
  decided_at      timestamptz,
  decision_note   text check (char_length(decision_note) <= 1000),
  constraint risk_review_requests_sod check (decided_by is null or decided_by <> requested_by),
  constraint risk_review_requests_residual_le_inherent check (res_likelihood <= likelihood and res_impact <= impact)
);
comment on table public.risk_review_requests is 'C2.1: revisão de risco com queda grande (dois níveis ou mais de 8 pontos), pendente até CISO ou comitê aprovar.';
create unique index if not exists risk_review_requests_one_open on public.risk_review_requests (risk_id) where status = 'pendente';

drop trigger if exists risk_review_requests_audit on public.risk_review_requests;
create trigger risk_review_requests_audit
  after insert or update or delete on public.risk_review_requests
  for each row execute function public.audit_row_change();

alter table public.risk_review_requests enable row level security;
alter table public.risk_review_requests force row level security;
drop policy if exists risk_review_requests_select on public.risk_review_requests;
create policy risk_review_requests_select on public.risk_review_requests
  for select to authenticated using (
    (select public.is_member()) and exists (
      select 1 from public.vendor_risks r
       where r.id = risk_id and (r.vendor_id is null or public.can_see_vendor(r.vendor_id))));
revoke all on public.risk_review_requests from anon, authenticated;
grant select on public.risk_review_requests to authenticated;

-- Queda grande: nível cai dois ou mais, ou a nota cai mais de 8 pontos.
create or replace function public.risk_big_drop(p_before int, p_after int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_after < p_before and (
    p_before - p_after > 8
    or (case public.risk_level(p_before) when 'critico' then 4 when 'alto' then 3 when 'medio' then 2 else 1 end)
     - (case public.risk_level(p_after)  when 'critico' then 4 when 'alto' then 3 when 'medio' then 2 else 1 end) >= 2);
$$;
revoke all on function public.risk_big_drop(int, int) from public, anon;
grant execute on function public.risk_big_drop(int, int) to authenticated;

-- Aplica a revisão (uso interno: review_risk e approve_risk_review).
create or replace function public.risk_review_apply(
  p_risk uuid, p_likelihood int, p_impact int, p_res_likelihood int, p_res_impact int,
  p_tgt_likelihood int, p_tgt_impact int, p_tgt_date date, p_category text, p_response text, p_note text, p_by uuid)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next date;
begin
  v_next := (now() at time zone 'America/Sao_Paulo')::date
            + make_interval(months => public.risk_review_months(p_res_likelihood * p_res_impact));
  perform set_config('app.risk_review', 'on', true);
  update public.vendor_risks
     set likelihood          = p_likelihood,
         impact              = p_impact,
         category            = p_category,
         response            = p_response,
         residual_likelihood = p_res_likelihood,
         residual_impact     = p_res_impact,
         target_likelihood   = p_tgt_likelihood,
         target_impact       = p_tgt_impact,
         target_date         = p_tgt_date,
         next_review_at      = v_next,
         last_reviewed_at    = now(),
         last_reviewed_by    = p_by,
         last_review_note    = left(btrim(p_note), 1000)
   where id = p_risk and status <> 'encerrado';
  if not found then
    perform set_config('app.risk_review', 'off', true);
    raise exception 'Este risco não pode ser revisado';
  end if;
  perform set_config('app.risk_review', 'off', true);
  return v_next;
end;
$$;
revoke all on function public.risk_review_apply(uuid, int, int, int, int, int, int, date, text, text, text, uuid) from public, anon, authenticated;

-- 3. review_risk: também inerente, categoria e resposta; queda grande vira pedido ----------------
drop function if exists public.review_risk(uuid, int, int, int, int, date, text);
create or replace function public.review_risk(
  p_risk uuid, p_res_likelihood int, p_res_impact int,
  p_tgt_likelihood int, p_tgt_impact int, p_tgt_date date, p_note text,
  p_likelihood int default null, p_impact int default null, p_category text default null, p_response text default null)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r   public.vendor_risks%rowtype;
  v_l   int;
  v_i   int;
  v_cat text;
  v_rsp text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin revisa o risco';
  end if;
  if coalesce(char_length(btrim(p_note)), 0) < 10 then
    raise exception 'Informe o que mudou na revisão (mínimo 10 caracteres)';
  end if;
  if (p_tgt_likelihood is null) <> (p_tgt_impact is null) then
    raise exception 'Informe probabilidade e impacto do risco alvo';
  end if;
  select * into v_r from public.vendor_risks where id = p_risk;
  if not found or v_r.status = 'encerrado' or (v_r.vendor_id is not null and not public.can_see_vendor(v_r.vendor_id)) then
    raise exception 'Este risco não pode ser revisado';
  end if;
  v_l := coalesce(p_likelihood, v_r.likelihood);
  v_i := coalesce(p_impact, v_r.impact);
  v_cat := coalesce(p_category, v_r.category);
  v_rsp := coalesce(p_response, v_r.response);
  -- Aceitar o risco tem fluxo próprio (risk_acceptances, com alçada): a revisão não troca para 'aceitar'.
  if v_rsp = 'aceitar' and v_r.response <> 'aceitar' then
    raise exception 'Revisão de risco: para aceitar o risco use o fluxo de aceite (com alçada)';
  end if;
  if p_res_likelihood > v_l or p_res_impact > v_i then
    raise exception 'Revisão de risco: o residual não pode ser maior que o inerente';
  end if;

  if public.risk_big_drop(v_r.residual_likelihood * v_r.residual_impact, p_res_likelihood * p_res_impact)
     or public.risk_big_drop(v_r.likelihood * v_r.impact, v_l * v_i) then
    if exists (select 1 from public.risk_review_requests where risk_id = p_risk and status = 'pendente') then
      raise exception 'Revisão de risco: já existe um pedido de queda grande aguardando CISO ou comitê';
    end if;
    insert into public.risk_review_requests (risk_id, likelihood, impact, res_likelihood, res_impact, tgt_likelihood, tgt_impact,
                                             tgt_date, category, response, before_inherent, before_residual, note, requested_by)
    values (p_risk, v_l, v_i, p_res_likelihood, p_res_impact, p_tgt_likelihood, p_tgt_impact, p_tgt_date, v_cat, v_rsp,
            v_r.likelihood * v_r.impact, v_r.residual_likelihood * v_r.residual_impact, left(btrim(p_note), 1000), auth.uid());
    return null;  -- pendente: nada muda até a segunda pessoa aprovar
  end if;

  return public.risk_review_apply(p_risk, v_l, v_i, p_res_likelihood, p_res_impact, p_tgt_likelihood, p_tgt_impact,
                                  p_tgt_date, v_cat, v_rsp, p_note, auth.uid());
end;
$$;
revoke all on function public.review_risk(uuid, int, int, int, int, date, text, int, int, text, text) from public, anon;
grant execute on function public.review_risk(uuid, int, int, int, int, date, text, int, int, text, text) to authenticated;

-- 4. Segunda pessoa: CISO ou comitê aprova ou recusa ---------------------------------------------
create or replace function public.approve_risk_review(p_request uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q    public.risk_review_requests%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and coalesce(public.app_role() in ('ciso', 'committee'), false)) then
    raise exception 'Revisão de risco: só CISO ou comitê, com MFA, aprova queda grande do risco';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mín. 10 caracteres)';
  end if;
  select * into v_q from public.risk_review_requests where id = p_request for update;
  if not found or v_q.status <> 'pendente' then
    raise exception 'Revisão de risco: o pedido não existe ou já foi decidido';
  end if;
  if not exists (select 1 from public.vendor_risks r where r.id = v_q.risk_id
                  and (r.vendor_id is null or public.can_see_vendor(r.vendor_id))) then
    raise exception 'Revisão de risco: o pedido não existe ou já foi decidido';
  end if;
  if v_q.requested_by = auth.uid() then
    raise exception 'Revisão de risco: quem pediu a queda não aprova o próprio pedido';
  end if;
  update public.risk_review_requests
     set status = case when p_approve then 'aprovada' else 'recusada' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000)
   where id = p_request;
  if p_approve then
    perform public.risk_review_apply(v_q.risk_id, v_q.likelihood, v_q.impact, v_q.res_likelihood, v_q.res_impact,
                                     v_q.tgt_likelihood, v_q.tgt_impact, v_q.tgt_date, v_q.category, v_q.response,
                                     v_q.note || ' (queda aprovada: ' || left(v_note, 200) || ')', v_q.requested_by);
  end if;
end;
$$;
revoke all on function public.approve_risk_review(uuid, boolean, text) from public, anon;
grant execute on function public.approve_risk_review(uuid, boolean, text) to authenticated;

commit;
