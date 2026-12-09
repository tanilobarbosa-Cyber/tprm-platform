-- 041: Offboarding com risco aberto (decisão de Tanilo em 09/12/2026: "bloquear até tratar").
--
-- Antes: um fornecedor podia ir para "encerrado" com risco aberto (achado no teste da 040:
-- Sigma encerrada com risco 16 em tratamento e vencido), e não havia como encerrar um risco
-- pela tela, nem registro do motivo.
-- Depois:
--   * O banco recusa "encerrado" enquanto o fornecedor tiver risco "aberto" ou "em_tratamento".
--     Risco "aceito" (aceite formal assinado) não bloqueia.
--   * Fornecedor "ativo" passa obrigatoriamente por "em_offboarding" antes de "encerrado"
--     (fase em que se revogam acessos, se recebem os dados de volta ou a prova de destruição).
--     Quem nunca chegou a ativo (planejado, due diligence, contratação) pode ser encerrado direto.
--   * Encerrar um risco só pela função close_vendor_risk(), com justificativa (mínimo 10
--     caracteres) e, se o fornecedor está em offboarding ou encerrado, referência da evidência
--     (por exemplo, certificado de destruição dos dados). Quem e quando ficam no próprio risco
--     e na trilha de auditoria (o gatilho de auditoria já existe).
-- Base: NIST CSF 2.0 GV.SC-10; ISO/IEC 27001:2022 A.5.19 a A.5.22; ISO/IEC 27036; LGPD art. 16
-- (eliminação ao fim do tratamento); Resolução CD/ANPD 2/2022.
-- O SQL Editor (dono do banco, sem usuário logado) continua livre para seeds e correções, e
-- tudo continua na trilha. Idempotente.

begin;

-- 1. Registro do encerramento no próprio risco ----------------------------------------------
alter table public.vendor_risks
  add column if not exists closed_at        timestamptz,
  add column if not exists closed_by        uuid references auth.users (id) on delete restrict,
  add column if not exists closure_reason   text check (char_length(closure_reason) <= 1000),
  add column if not exists closure_evidence text check (char_length(closure_evidence) <= 500);

-- 2. Risco só vai para "encerrado" pela função -------------------------------------------------
create or replace function public.vendor_risks_close_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce(current_setting('app.risk_close', true), 'off') = 'on' then
    return new; -- SQL Editor ou close_vendor_risk(): caminhos confiáveis, ainda na trilha
  end if;
  if new.status = 'encerrado' and (tg_op = 'INSERT' or old.status <> 'encerrado') then
    raise exception 'Para encerrar o risco use "Encerrar risco", com justificativa';
  end if;
  if tg_op = 'UPDATE' then
    new.closed_at        := old.closed_at;
    new.closed_by        := old.closed_by;
    new.closure_reason   := old.closure_reason;
    new.closure_evidence := old.closure_evidence;
  else
    new.closed_at := null; new.closed_by := null; new.closure_reason := null; new.closure_evidence := null;
  end if;
  return new;
end;
$$;

drop trigger if exists vendor_risks_close_guard on public.vendor_risks;
create trigger vendor_risks_close_guard
  before insert or update on public.vendor_risks
  for each row execute function public.vendor_risks_close_guard();

create or replace function public.close_vendor_risk(p_risk uuid, p_reason text, p_evidence text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor_status text;
  v_risk_status   text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin encerra o risco';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 10 then
    raise exception 'Informe o motivo do encerramento (mínimo 10 caracteres)';
  end if;

  select r.status, v.status into v_risk_status, v_vendor_status
    from public.vendor_risks r left join public.vendors v on v.id = r.vendor_id
   where r.id = p_risk
   for update of r;
  if v_risk_status is null or v_risk_status = 'encerrado' then
    raise exception 'Este risco não pode ser encerrado';
  end if;
  if v_vendor_status in ('em_offboarding', 'encerrado') and coalesce(char_length(btrim(p_evidence)), 0) < 3 then
    raise exception 'Informe a evidência do encerramento (ex.: certificado de destruição dos dados)';
  end if;

  perform set_config('app.risk_close', 'on', true);
  update public.vendor_risks
     set status           = 'encerrado',
         closed_at        = now(),
         closed_by        = auth.uid(),
         closure_reason   = left(btrim(p_reason), 1000),
         closure_evidence = nullif(left(btrim(coalesce(p_evidence, '')), 500), '')
   where id = p_risk;
  perform set_config('app.risk_close', 'off', true);
  -- Aceite pendente perde o objeto: fecha com o motivo, para não ficar assinatura pendurada.
  perform public.close_risk_acceptances(p_risk, 'invalidado', 'Risco encerrado: ' || left(btrim(p_reason), 270));
end;
$$;

revoke all on function public.close_vendor_risk(uuid, text, text) from public, anon;
grant execute on function public.close_vendor_risk(uuid, text, text) to authenticated;

-- 3. Fornecedor só é encerrado sem risco aberto ---------------------------------------------
create or replace function public.vendors_offboarding_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open integer;
begin
  if new.status <> 'encerrado' or (tg_op = 'UPDATE' and old.status = 'encerrado') then
    return new;
  end if;
  if auth.uid() is null then
    return new; -- SQL Editor (seed, correção): caminho confiável, ainda na trilha
  end if;
  if tg_op = 'INSERT' or old.status = 'ativo' then
    raise exception 'Encerramento do fornecedor: passe antes por "Em offboarding" (revogar acessos, devolver ou destruir dados)';
  end if;
  select count(*) into v_open
    from public.vendor_risks
   where vendor_id = new.id and status in ('aberto', 'em_tratamento');
  if v_open > 0 then
    raise exception 'Fornecedor com risco aberto não pode ser encerrado: trate % risco(s) antes (mitigar, aceite formal ou "Encerrar risco" com justificativa)', v_open;
  end if;
  return new;
end;
$$;

revoke all on function public.vendors_offboarding_guard() from public, anon, authenticated;

drop trigger if exists vendors_offboarding_guard on public.vendors;
create trigger vendors_offboarding_guard
  before insert or update of status on public.vendors
  for each row execute function public.vendors_offboarding_guard();

commit;

-- Conferência: fornecedores já encerrados com risco aberto (anteriores a esta regra).
-- Trate cada um pela tela (Encerrar risco, com justificativa e evidência). Esperado: 0 linhas depois.
select v.name, v.is_demo, r.title, r.status, r.residual_likelihood * r.residual_impact as residual
  from public.vendors v join public.vendor_risks r on r.vendor_id = v.id
 where v.status = 'encerrado' and r.status in ('aberto', 'em_tratamento')
 order by v.name;
