-- =====================================================================
-- TPRM Platform - Migration 032: correção da 031 (UPDATE sem WHERE)
--
-- No Supabase, chamadas pela API (PostgREST) rodam com a extensão
-- pg_safeupdate, que recusa UPDATE/DELETE sem WHERE ("UPDATE requires
-- a WHERE clause"). Na 031, decide_mandatory_control (ao aprovar) e
-- declare_no_mandatory_controls atualizavam org_settings sem WHERE, e a
-- tela mostrava "Não foi possível salvar.". org_settings tem uma linha
-- só (id = true); as duas funções passam a filtrar por ela.
-- Mesmas regras, permissões e mensagens da 031. Idempotente.
-- =====================================================================

create or replace function public.decide_mandatory_control(p_id uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m    public.mandatory_controls%rowtype;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and public.app_role() in ('ciso', 'committee')) then
    raise exception 'Só CISO ou comitê aprova controle obrigatório';
  end if;
  select * into v_m from public.mandatory_controls where id = p_id for update;
  if not found or v_m.status <> 'proposto' then
    raise exception 'Esta proposta não está pendente';
  end if;
  if v_m.proposed_by = auth.uid() then
    raise exception 'Segregação de funções: quem propôs não aprova';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres)';
  end if;
  update public.mandatory_controls
     set status = case when p_approve then 'aprovado' else 'recusado' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = left(v_note, 1000)
   where id = p_id;
  if p_approve then
    update public.org_settings set mandatory_none_by = null, mandatory_none_at = null, mandatory_none_note = null
     where id = true;
  end if;
end;
$$;

create or replace function public.declare_no_mandatory_controls(p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not (public.has_mfa() and public.app_role() in ('ciso', 'committee')) then
    raise exception 'Só CISO ou comitê registra a decisão';
  end if;
  if exists (select 1 from public.mandatory_controls where status = 'aprovado') then
    raise exception 'Há controles obrigatórios aprovados; retire-os antes';
  end if;
  if char_length(v_note) < 10 then
    raise exception 'Justificativa obrigatória (mínimo 10 caracteres)';
  end if;
  update public.org_settings
     set mandatory_none_by = auth.uid(), mandatory_none_at = now(), mandatory_none_note = left(v_note, 1000)
   where id = true;
end;
$$;

revoke all on function public.decide_mandatory_control(uuid, boolean, text) from public, anon;
revoke all on function public.declare_no_mandatory_controls(text) from public, anon;
grant execute on function public.decide_mandatory_control(uuid, boolean, text) to authenticated;
grant execute on function public.declare_no_mandatory_controls(text) to authenticated;
