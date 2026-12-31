-- 105: operações de tratamento (ROPA). Transferência internacional com "não sei", país da lista e mecanismo
-- legal (R18); revisão com conteúdo e no dia de São Paulo; guarda com fim; mudança importante pede nova
-- triagem; encerramento com motivo e destino dos dados (R19); operação planejada.
-- Itens 19, 22, 26, 28, 30, 34, 43 e 117. Pode rodar mais de uma vez.

-- 1. Colunas.
alter table public.processing_activities alter column international_transfer drop not null;
alter table public.processing_activities alter column international_transfer drop default;
alter table public.processing_activities add column if not exists transfer_country_codes text[];
alter table public.processing_activities add column if not exists transfer_mechanism text;
alter table public.processing_activities add column if not exists reviewed_by uuid;
alter table public.processing_activities add column if not exists review_note text;
alter table public.processing_activities add column if not exists material_changed_at timestamptz;
alter table public.processing_activities add column if not exists material_change text;
alter table public.processing_activities add column if not exists close_reason text;
alter table public.processing_activities add column if not exists data_destination text;
alter table public.processing_activities add column if not exists destination_note text;
alter table public.processing_activities add column if not exists closed_at timestamptz;
alter table public.processing_activities add column if not exists closed_by uuid;
alter table public.processing_activities add column if not exists closed_open_risks integer;

alter table public.processing_activities drop constraint if exists processing_activities_status_check;
alter table public.processing_activities add constraint processing_activities_status_check
  check (status in ('planejada', 'ativa', 'em_revisao', 'encerrada'));
alter table public.processing_activities drop constraint if exists processing_activities_mechanism_check;
alter table public.processing_activities add constraint processing_activities_mechanism_check check (transfer_mechanism in (
  'adequacao', 'clausulas_padrao', 'clausulas_equivalentes', 'clausulas_especificas', 'normas_corporativas', 'consentimento_especifico',
  'obrigacao_contrato_direitos', 'protecao_vida', 'cooperacao', 'politica_publica', 'autorizacao_anpd', 'nao_sei'));
alter table public.processing_activities drop constraint if exists processing_activities_105_text_check;
alter table public.processing_activities add constraint processing_activities_105_text_check check (
  char_length(review_note) <= 1000 and char_length(close_reason) <= 1000 and char_length(destination_note) <= 500);
alter table public.processing_activities drop constraint if exists processing_activities_destination_check;
alter table public.processing_activities add constraint processing_activities_destination_check
  check (data_destination in ('eliminados', 'anonimizados', 'devolvidos', 'transferidos', 'guardados'));

comment on column public.processing_activities.international_transfer is '105 (R18): sim, não, ou nulo quando ninguém sabe ainda. Nulo é pendência, nunca "não".';
comment on column public.processing_activities.transfer_mechanism is '105 (R18): hipótese do art. 33 da LGPD (Resolução CD/ANPD 19/2024). "nao_sei" é pendência.';
comment on column public.processing_activities.transfer_countries is 'Detalhe livre da transferência (quem recebe). Desde a 105 o país fica em transfer_country_codes.';
comment on column public.processing_activities.material_changed_at is '105: última mudança que pede nova triagem de RIPD. Triagem concluída antes disso não vale mais.';
comment on column public.processing_activities.closed_open_risks is '105 (R19): quantos riscos das triagens estavam abertos no encerramento.';

-- Transferência antiga, só com texto: o mecanismo nunca foi perguntado, então fica como pendência.
update public.processing_activities set transfer_mechanism = 'nao_sei' where international_transfer and transfer_mechanism is null;

-- 2. Riscos abertos pelas triagens da operação. Só para quem lê a operação.
create or replace function private.ropa_open_risks(p_activity uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(distinct r.id)::integer
    from public.ripd_screenings s join public.vendor_risks r on r.id = s.risk_id
   where s.activity_id = p_activity and r.status in ('aberto', 'em_tratamento');
$$;
revoke all on function private.ropa_open_risks(uuid) from public, anon, authenticated;

create or replace function public.ropa_open_risks(p_activity uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select private.ropa_open_risks(a.id)
    from public.processing_activities a
   where a.id = p_activity
     and (public.can_read_ropa_all()
          or (public.has_mfa() and public.app_role() = 'risk_owner' and public.in_my_areas(a.area_id)));
$$;
revoke all on function public.ropa_open_risks(uuid) from public, anon;
grant execute on function public.ropa_open_risks(uuid) to authenticated;

-- 3. Guarda da operação (versão anterior: 036).
create or replace function public.processing_activities_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_user boolean := auth.uid() is not null;
  v_insert boolean := tg_op = 'INSERT';
  v_review boolean := false;
  v_transfer boolean := true;  -- confere a transferência nesta gravação
  v_changes text[] := '{}';
  -- ISO 3166-1, sem o Brasil. A mesma lista está em lib/privacy/paises.ts (tests/ropa-transferencia.test.mjs confere).
  c_countries constant text[] := string_to_array('AD,AE,AF,AG,AI,AL,AM,AO,AQ,AR,AS,AT,AU,AW,AX,AZ,BA,BB,BD,BE,BF,BG,BH,BI,BJ,BL,BM,BN,BO,BQ,BS,BT,BV,BW,BY,BZ,CA,CC,CD,CF,CG,CH,CI,CK,CL,CM,CN,CO,CR,CU,CV,CW,CX,CY,CZ,DE,DJ,DK,DM,DO,DZ,EC,EE,EG,EH,ER,ES,ET,FI,FJ,FK,FM,FO,FR,GA,GB,GD,GE,GF,GG,GH,GI,GL,GM,GN,GP,GQ,GR,GS,GT,GU,GW,GY,HK,HM,HN,HR,HT,HU,ID,IE,IL,IM,IN,IO,IQ,IR,IS,IT,JE,JM,JO,JP,KE,KG,KH,KI,KM,KN,KP,KR,KW,KY,KZ,LA,LB,LC,LI,LK,LR,LS,LT,LU,LV,LY,MA,MC,MD,ME,MF,MG,MH,MK,ML,MM,MN,MO,MP,MQ,MR,MS,MT,MU,MV,MW,MX,MY,MZ,NA,NC,NE,NF,NG,NI,NL,NO,NP,NR,NU,NZ,OM,PA,PE,PF,PG,PH,PK,PL,PM,PN,PR,PS,PT,PW,PY,QA,RE,RO,RS,RU,RW,SA,SB,SC,SD,SE,SG,SH,SI,SJ,SK,SL,SM,SN,SO,SR,SS,ST,SV,SX,SY,SZ,TC,TD,TF,TG,TH,TJ,TK,TL,TM,TN,TO,TR,TT,TV,TW,TZ,UA,UG,UM,US,UY,UZ,VA,VC,VE,VG,VI,VN,VU,WF,WS,YE,YT,ZA,ZM,ZW', ',');
  -- Resolução CD/ANPD 32/2026: União Europeia. Islândia, Liechtenstein e Noruega seguem as mesmas regras e a tela pede para conferir.
  c_adequate constant text[] := string_to_array('AT,BE,BG,CY,CZ,DE,DK,EE,ES,FI,FR,GR,HR,HU,IE,IT,LT,LU,LV,MT,NL,PL,PT,RO,SE,SI,SK,IS,LI,NO', ',');
begin
  if v_insert then
    new.code := 'ROPA-' || lpad(nextval('public.processing_activities_code_seq')::text, 3, '0');
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.material_changed_at := null;
    new.material_change := null;
    v_review := new.reviewed_at is not null;
  else
    new.code := old.code;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- Fornecedor novo (gatilho do vínculo): só a marca muda, sem reabrir o resto da conferência.
    if coalesce(private.op_get('app.ropa_vendor'), 'off') = 'on' then
      return new;
    end if;
    new.material_changed_at := old.material_changed_at;
    new.material_change := old.material_change;
    if old.status = 'encerrada' and new.status = 'encerrada' and v_user then
      raise exception 'ROPA: operação encerrada não muda; reabra a operação antes';
    end if;
    if new.status = 'planejada' and old.status <> 'planejada' then
      raise exception 'ROPA: a operação já começou e não volta a planejada; encerre se ela parou';
    end if;
    -- Para quem usa o sistema, o que marca a revisão é o texto do que foi conferido; a data é sempre a de hoje.
    v_review := (new.reviewed_at is not null and new.reviewed_at is distinct from old.reviewed_at)
                or (v_user and nullif(btrim(new.review_note), '') is not null and btrim(new.review_note) is distinct from old.review_note);
  end if;
  new.updated_at := now();

  if coalesce(array_length(new.data_subjects, 1), 0) = 0 then
    raise exception 'ROPA: informe pelo menos um tipo de titular';
  end if;
  if coalesce(array_length(new.data_categories, 1), 0) = 0 then
    raise exception 'ROPA: informe pelo menos uma categoria de dado';
  end if;
  if not new.data_subjects <@ array['colaboradores', 'candidatos', 'clientes', 'prospects', 'fornecedores', 'visitantes', 'criancas'] then
    raise exception 'ROPA: tipo de titular fora da lista';
  end if;
  if not new.data_categories <@ array['identificacao', 'contato', 'financeiro', 'profissional', 'navegacao', 'localizacao', 'saude', 'biometria', 'outros_sensiveis'] then
    raise exception 'ROPA: categoria de dado fora da lista';
  end if;
  -- Derived, never typed: sensitive data (art. 5º II) and children (art. 14) come from the lists.
  new.has_sensitive := new.data_categories && array['saude', 'biometria', 'outros_sensiveis'];
  new.has_children := 'criancas' = any(new.data_subjects);
  -- LGPD art. 11: dado sensível não pode usar legítimo interesse nem proteção do crédito.
  -- Contract is covered for sensitive data by "exercício regular de direitos, inclusive em contrato" (art. 11, II, d).
  if new.has_sensitive and new.legal_basis in ('legitimo_interesse', 'protecao_credito', 'execucao_contrato') then
    raise exception 'ROPA: dado sensível não admite legítimo interesse, proteção do crédito nem execução de contrato como base legal (LGPD art. 11; para contrato, use exercício regular de direitos)';
  end if;
  -- Prevenção à fraude só existe no art. 11 (II, g), para dado sensível.
  if not new.has_sensitive and new.legal_basis = 'prevencao_fraude' then
    raise exception 'ROPA: prevenção à fraude como base legal só se aplica a dado sensível (LGPD art. 11, II, g)';
  end if;

  -- 105 (R18): transferência. Nulo é "não sei"; "sim" pede país da lista e mecanismo legal.
  if new.international_transfer is not true then
    new.transfer_countries := null;
    new.transfer_country_codes := null;
    new.transfer_mechanism := null;
  else
    new.transfer_country_codes := (select array_agg(distinct c order by c) from unnest(new.transfer_country_codes) c);
    -- Registro anterior à 105 pode ficar sem país até a próxima revisão; a tela mostra como pendência.
    v_transfer := v_insert or v_review
      or (old.international_transfer, old.transfer_country_codes, old.transfer_mechanism)
         is distinct from (new.international_transfer, new.transfer_country_codes, new.transfer_mechanism);
    if v_transfer then
      if coalesce(cardinality(new.transfer_country_codes), 0) = 0 then
        raise exception 'ROPA: escolha pelo menos um país para onde os dados vão (LGPD art. 33)';
      end if;
      if not new.transfer_country_codes <@ c_countries then
        raise exception 'ROPA: país fora da lista';
      end if;
      if new.transfer_mechanism is null then
        raise exception 'ROPA: informe o mecanismo legal da transferência, ou escolha "não sei ainda" (LGPD art. 33)';
      end if;
      if new.transfer_mechanism = 'adequacao' and not new.transfer_country_codes <@ c_adequate then
        raise exception 'ROPA: a decisão de adequação da ANPD só cobre a União Europeia; escolha outro mecanismo para os demais países';
      end if;
    end if;
  end if;

  -- 105: guarda com fim e medidas de segurança, em registro novo, campo mudado ou revisão.
  if v_insert or v_review or new.retention is distinct from old.retention then
    if new.retention ~* 'para sempre|eternamente|sem prazo (definido|de fim|para)'
       or btrim(new.retention, ' .') ~* '^(por |com )?((prazo|tempo|per[ií]odo) )?(indeterminad[oa]|indefinid[oa]|indefinidamente|permanente|permanentemente|sempre|eterno|vital[ií]ci[oa]|sem prazo|n[ãa]o sei|n[ãa]o se aplica|n/a)$' then
      raise exception 'ROPA: a guarda precisa de um fim (LGPD arts. 15 e 16); diga o prazo ou o fato que encerra, como "5 anos após o fim do contrato"';
    end if;
  end if;
  if (v_insert or v_review or new.security_measures is distinct from old.security_measures)
     and not public.reason_ok(new.security_measures, 10) then
    raise exception 'ROPA: descreva as medidas de segurança, com pelo menos 10 caracteres (LGPD arts. 37 e 46)';
  end if;

  -- 105: revisão tem conteúdo, autor e o dia de hoje em São Paulo.
  if v_review then
    if not public.reason_ok(new.review_note, 10) then
      raise exception 'ROPA: escreva o que foi conferido na revisão, com pelo menos 10 caracteres';
    end if;
    new.review_note := btrim(new.review_note);
    if v_user then
      new.reviewed_at := v_today;
      new.reviewed_by := auth.uid();
    elsif new.reviewed_at > v_today then
      raise exception 'ROPA: a data da revisão não pode ficar no futuro';
    end if;
  elsif v_insert then
    new.review_note := null;
    new.reviewed_by := null;
  else
    new.reviewed_at := old.reviewed_at;
    new.review_note := old.review_note;
    new.reviewed_by := old.reviewed_by;
  end if;

  if not v_insert then
    -- 105: o que muda o resultado da triagem (dados, titulares, base legal e transferência).
    if new.data_subjects is distinct from old.data_subjects then v_changes := v_changes || 'titulares'::text; end if;
    if new.data_categories is distinct from old.data_categories then v_changes := v_changes || 'dados usados'::text; end if;
    if new.legal_basis is distinct from old.legal_basis then v_changes := v_changes || 'base legal'::text; end if;
    if coalesce(new.international_transfer, false) <> coalesce(old.international_transfer, false)
       or (new.transfer_country_codes is distinct from old.transfer_country_codes and old.transfer_country_codes is not null) then
      v_changes := v_changes || 'transferência internacional'::text;
    end if;
    if cardinality(v_changes) > 0 then
      new.material_changed_at := now();
      new.material_change := array_to_string(v_changes, ', ');
    end if;
  end if;

  -- 105 (R19): encerrar com motivo e destino dos dados. Reabrir limpa; a trilha guarda o encerramento.
  if new.status <> 'encerrada' then
    new.close_reason := null;
    new.data_destination := null;
    new.destination_note := null;
    new.closed_at := null;
    new.closed_by := null;
    new.closed_open_risks := null;
  elsif v_insert or old.status <> 'encerrada' then
    if not public.reason_ok(new.close_reason, 10) then
      raise exception 'ROPA: escreva o motivo do encerramento, com pelo menos 10 caracteres';
    end if;
    if new.data_destination is null then
      raise exception 'ROPA: diga o destino dos dados ao encerrar a operação (LGPD arts. 15 e 16)';
    end if;
    if new.data_destination in ('guardados', 'transferidos') and not public.reason_ok(new.destination_note, 10) then
      raise exception 'ROPA: explique o destino: a norma e até quando, para dado guardado, ou quem recebe, para dado transferido';
    end if;
    new.close_reason := btrim(new.close_reason);
    new.destination_note := nullif(btrim(new.destination_note), '');
    new.closed_at := now();
    new.closed_by := auth.uid();
    new.closed_open_risks := case when v_insert then 0 else private.ropa_open_risks(old.id) end;
  end if;
  return new;
end;
$$;

-- 4. Fornecedor novo na operação também pede nova triagem.
create or replace function public.processing_activity_vendors_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Sem triagem concluída não há o que refazer.
  if exists (select 1 from public.ripd_screenings s where s.activity_id = new.activity_id and s.status = 'concluida') then
    perform private.op_set('app.ropa_vendor', 'on', true);
    update public.processing_activities set material_changed_at = now(), material_change = 'fornecedor novo' where id = new.activity_id;
    perform private.op_set('app.ropa_vendor', 'off', true);
  end if;
  return null;
end;
$$;
revoke all on function public.processing_activity_vendors_change() from public, anon, authenticated;
drop trigger if exists processing_activity_vendors_change on public.processing_activity_vendors;
create trigger processing_activity_vendors_change after insert on public.processing_activity_vendors
  for each row execute function public.processing_activity_vendors_change();

-- 5. Indicadores: PRIV-02 só conta triagem feita depois da última mudança; PRIV-04 aceita operação planejada.
CREATE OR REPLACE FUNCTION public._privacy_indicator_values(p_scoped boolean, p_area uuid DEFAULT NULL::uuid)
 RETURNS TABLE(code text, value numeric, denominator numeric, critical_value numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with
  today as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  ops_scope as (
    select pa.* from public.processing_activities pa
     where pa.status in ('ativa', 'em_revisao')
       and (not p_scoped or public.in_my_areas(pa.area_id))
  ),
  -- Com p_area (foto por área, 048), cada item conta na área dele: operação e triagem pela própria
  -- área, fornecedor pela área do cadastro, risco por public._risk_area_id().
  ops as (select o.* from ops_scope o where p_area is null or o.area_id = p_area),
  ven_scope as (
    select v.* from public.vendors v
     where v.status <> 'encerrado'
       and (not p_scoped or public.can_see_vendor(v.id))
  ),
  ven as (select v.* from ven_scope v where p_area is null or v.area_id = p_area),
  links_scope as (
    select l.activity_id, l.vendor_id, o.has_sensitive, o.area_id
      from public.processing_activity_vendors l
      join ops_scope o on o.id = l.activity_id
     where l.ended_at is null
  ),
  links as (select lk.* from links_scope lk where p_area is null or lk.area_id = p_area),
  appetite as (
    select a.max_residual from public.risk_appetite a
     where a.category = 'privacidade' and a.status = 'vigente'
     order by a.decided_at desc nulls last limit 1
  ),
  operators as (
    select v.id, bool_or(lk.has_sensitive) as sensitive,
           (not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
            or v.next_review_at < (select d from today)) as lacking
      from ven v join links_scope lk on lk.vendor_id = v.id
     where v.privacy_role in ('operador', 'suboperador')
     group by v.id, v.next_review_at
  ),
  triage as (
    select extract(epoch from (s.concluded_at - s.created_at)) / 86400.0 as days
      from public.ripd_screenings s
     where s.status = 'concluida'
       and s.concluded_at >= now() - interval '90 days'
       and (not p_scoped or public.in_my_areas(s.area_id))
       and (p_area is null or s.area_id = p_area)
  )
  -- PRIV-01 v2 (074): legítimo interesse sem referência ao teste de balanceamento ou consentimento sem
  -- registro de coleta e revogação, sobre as operações com essas bases; recorte crítico = sensível ou criança
  select 'PRIV-01', count(*) filter (where x.missing)::numeric, count(*)::numeric,
         count(*) filter (where x.missing and (x.has_sensitive or x.has_children))::numeric
    from (select o.has_sensitive, o.has_children,
                 case o.legal_basis when 'legitimo_interesse' then nullif(btrim(o.lia_ref), '') is null
                                    else nullif(btrim(o.consent_evidence), '') is null end as missing
            from ops o where o.legal_basis in ('legitimo_interesse', 'consentimento')) x
  union all
  -- PRIV-02: operação viva sem triagem concluída; recorte crítico = sensível ou criança
  select 'PRIV-02', count(*) filter (where not x.done)::numeric, count(*)::numeric,
         count(*) filter (where not x.done and (x.has_sensitive or x.has_children))::numeric
    from (select o.has_sensitive, o.has_children,
                 exists (select 1 from public.ripd_screenings s where s.activity_id = o.id and s.status = 'concluida'
                            and s.concluded_at >= coalesce(o.material_changed_at, '-infinity')) as done  -- 105
            from ops o) x
  union all
  -- PRIV-03: triagem de alto risco com o risco ainda aberto há mais de 90 dias
  select 'PRIV-03',
         count(*) filter (where s.concluded_at < now() - interval '90 days')::numeric,
         count(*)::numeric, null::numeric
    from public.ripd_screenings s
    join public.vendor_risks r on r.id = s.risk_id and r.source_ref = s.code  -- 104: cada risco conta uma vez
   where s.status = 'concluida' and s.result = 'alto_risco'
     and r.status in ('aberto', 'em_tratamento')
     and (not p_scoped or public.in_my_areas(s.area_id))
     and (p_area is null or s.area_id = p_area)
  union all
  -- PRIV-04: operador sem vínculo ativo em operação viva de qualquer área (092), igual ao detalhe
  select 'PRIV-04', count(*)::numeric, null::numeric, null::numeric
    from ven v
   where v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
     and not exists (select 1 from public.processing_activity_vendors l
                       join public.processing_activities pa on pa.id = l.activity_id
                      where l.vendor_id = v.id and l.ended_at is null and pa.status in ('planejada', 'ativa', 'em_revisao'))
  union all
  -- PRIV-05: dado pessoal sem papel; recorte crítico = Tier 1 ou crítico
  select 'PRIV-05', count(*)::numeric, null::numeric,
         count(*) filter (where v.tier = 1 or v.is_critical)::numeric
    from ven v
   where v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null
  union all
  -- PRIV-06: vínculo em operação sensível com fornecedor fora do tier de dado sensível
  select 'PRIV-06', count(*)::numeric, null::numeric, count(*)::numeric
    from links lk join ven_scope v on v.id = lk.vendor_id
   where lk.has_sensitive and v.t_data_type is distinct from 'sensivel'
  union all
  -- PRIV-07: operação viva sem revisão em 12 meses; recorte crítico = sensível ou criança
  select 'PRIV-07',
         count(*) filter (where o.reviewed_at is null or o.reviewed_at < (select d from today) - interval '12 months')::numeric,
         count(*)::numeric,
         count(*) filter (where (o.reviewed_at is null or o.reviewed_at < (select d from today) - interval '12 months')
                            and (o.has_sensitive or o.has_children))::numeric
    from ops o
  union all
  -- PRIV-08: risco de privacidade aberto acima do apetite vigente, sem aceite aprovado e válido
  select 'PRIV-08', n, null::numeric, n
    from (select case when not exists (select 1 from appetite) then null
                 else count(*) filter (where r.residual_score > (select max_residual from appetite)
                        and not exists (select 1 from public.risk_acceptances a
                                         where a.risk_id = r.id and a.status = 'aprovado'
                                           and a.valid_until >= (select d from today)))::numeric end as n
            from public.vendor_risks r
           where r.category = 'privacidade' and r.status in ('aberto', 'em_tratamento')
             and (not p_scoped or public.can_see_risk(r.id))
             and (p_area is null or public._risk_area_id(r.id) = p_area)) q
  union all
  -- PRIV-09: operador no ROPA sem decisão vigente ou com reavaliação vencida; crítico = sensível
  select 'PRIV-09', count(*) filter (where op.lacking)::numeric, count(*)::numeric,
         count(*) filter (where op.lacking and op.sensitive)::numeric
    from operators op
  union all
  -- PRIV-10: mediana, em dias, das triagens concluídas nos últimos 90 dias
  select 'PRIV-10', round((percentile_cont(0.5) within group (order by t.days))::numeric, 1),
         count(*)::numeric, null::numeric
    from triage t;
$function$;

CREATE OR REPLACE FUNCTION public.privacy_indicator_detail(p_code text)
 RETURNS TABLE(item_ref text, item_name text, area_name text, note text, critical boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role   text := public.app_role();
  v_scoped boolean;
  v_today  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not coalesce(public.is_member() and v_role in ('admin', 'analyst', 'dpo', 'risk_owner', 'visitante', 'auditor'), false) then
    raise exception 'Indicadores: o detalhe é só para Encarregado, analista, admin e dono de risco (CISO e comitê veem os números)';
  end if;
  v_scoped := v_role = 'risk_owner';

  if p_code = 'PRIV-01' then
    return query
    select pa.code, pa.name, a.name,
           case pa.legal_basis when 'legitimo_interesse' then 'Legítimo interesse: registrar o teste de balanceamento'
                               else 'Consentimento: registrar forma de coleta e de revogação' end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao') and pa.legal_basis in ('legitimo_interesse', 'consentimento')
       and case pa.legal_basis when 'legitimo_interesse' then nullif(btrim(pa.lia_ref), '') is null
                               else nullif(btrim(pa.consent_evidence), '') is null end  -- 074: só o que falta
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by pa.code;

  elsif p_code = 'PRIV-02' then
    return query
    select pa.code, pa.name, a.name,
           case when exists (select 1 from public.ripd_screenings s where s.activity_id = pa.id and s.status = 'rascunho')
                then 'Triagem em rascunho'
                when exists (select 1 from public.ripd_screenings s where s.activity_id = pa.id and s.status = 'concluida')
                then 'Mudou depois da triagem: ' || coalesce(pa.material_change, 'dados da operação')  -- 105
                else 'Sem triagem' end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao')
       and not exists (select 1 from public.ripd_screenings s where s.activity_id = pa.id and s.status = 'concluida'
                          and s.concluded_at >= coalesce(pa.material_changed_at, '-infinity'))
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by (pa.has_sensitive or pa.has_children) desc, pa.code;

  elsif p_code = 'PRIV-03' then
    return query
    select s.code, s.activity_code || ' ' || s.activity_name, a.name,
           'Alto risco há ' || (v_today - (s.concluded_at at time zone 'America/Sao_Paulo')::date) || ' dias; risco ' || r.status,
           s.concluded_at < now() - interval '90 days'
      from public.ripd_screenings s
      join public.vendor_risks r on r.id = s.risk_id and r.source_ref = s.code  -- 104: a triagem que abriu o risco
      join public.business_areas a on a.id = s.area_id
     where s.status = 'concluida' and s.result = 'alto_risco' and r.status in ('aberto', 'em_tratamento')
       and (not v_scoped or public.in_my_areas(s.area_id))
     order by s.concluded_at;

  elsif p_code = 'PRIV-04' then
    return query
    select null::text, v.name, a.name, 'Papel: ' || v.privacy_role || '; nenhuma operação viva no ROPA', false
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.privacy_role in ('operador', 'suboperador', 'controlador_conjunto')
       and not exists (select 1 from public.processing_activity_vendors l
                         join public.processing_activities pa on pa.id = l.activity_id
                        where l.vendor_id = v.id and l.ended_at is null and pa.status in ('planejada', 'ativa', 'em_revisao'))
       and (not v_scoped or public.can_see_vendor(v.id))
     order by v.name;

  elsif p_code = 'PRIV-05' then
    return query
    select null::text, v.name, a.name, 'Dado ' || v.t_data_type || '; papel no tratamento não classificado',
           v.tier = 1 or v.is_critical
      from public.vendors v left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.t_data_type in ('pessoal', 'sensivel') and v.privacy_role is null
       and (not v_scoped or public.can_see_vendor(v.id))
     order by (v.tier = 1 or v.is_critical) desc, v.name;

  elsif p_code = 'PRIV-06' then
    return query
    select pa.code, v.name, a.name,
           'Operação com dado sensível; tiering do fornecedor: ' || coalesce(v.t_data_type, 'não informado'), true
      from public.processing_activity_vendors l
      join public.processing_activities pa on pa.id = l.activity_id
      join public.vendors v on v.id = l.vendor_id
      join public.business_areas a on a.id = pa.area_id
     where l.ended_at is null and pa.status in ('ativa', 'em_revisao') and v.status <> 'encerrado'
       and pa.has_sensitive and v.t_data_type is distinct from 'sensivel'
       and (not v_scoped or (public.in_my_areas(pa.area_id) and public.can_see_vendor(v.id)))
     order by pa.code, v.name;

  elsif p_code = 'PRIV-07' then
    return query
    select pa.code, pa.name, a.name,
           case when pa.reviewed_at is null then 'Nunca revisada' else 'Última revisão em ' || to_char(pa.reviewed_at, 'DD/MM/YYYY') end,
           pa.has_sensitive or pa.has_children
      from public.processing_activities pa join public.business_areas a on a.id = pa.area_id
     where pa.status in ('ativa', 'em_revisao')
       and (pa.reviewed_at is null or pa.reviewed_at < v_today - interval '12 months')
       and (not v_scoped or public.in_my_areas(pa.area_id))
     order by (pa.has_sensitive or pa.has_children) desc, pa.code;

  elsif p_code = 'PRIV-08' then
    return query
    select left(r.id::text, 8), r.title, null::text,
           'Residual ' || r.residual_score || ' acima do apetite ' || ap.max_residual, true
      from public.vendor_risks r
      cross join (select x.max_residual from public.risk_appetite x
                   where x.category = 'privacidade' and x.status = 'vigente'
                   order by x.decided_at desc nulls last limit 1) ap
     where r.category = 'privacidade' and r.status in ('aberto', 'em_tratamento')
       and r.residual_score > ap.max_residual
       and not exists (select 1 from public.risk_acceptances ac
                        where ac.risk_id = r.id and ac.status = 'aprovado' and ac.valid_until >= v_today)
       and (not v_scoped or public.can_see_risk(r.id))
     order by r.residual_score desc;

  elsif p_code = 'PRIV-09' then
    return query
    select null::text, v.name, a.name,
           case when not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
                then 'Sem decisão vigente' else 'Reavaliação vencida em ' || to_char(v.next_review_at, 'DD/MM/YYYY') end,
           bool_or(pa.has_sensitive)
      from public.vendors v
      join public.processing_activity_vendors l on l.vendor_id = v.id and l.ended_at is null
      join public.processing_activities pa on pa.id = l.activity_id and pa.status in ('ativa', 'em_revisao')
      left join public.business_areas a on a.id = v.area_id
     where v.status <> 'encerrado' and v.privacy_role in ('operador', 'suboperador')
       and (not exists (select 1 from public.vendor_decisions d where d.vendor_id = v.id and d.status = 'vigente')
            or v.next_review_at < v_today)
       and (not v_scoped or (public.can_see_vendor(v.id) and public.in_my_areas(pa.area_id)))
     group by v.id, v.name, a.name, v.next_review_at
     order by bool_or(pa.has_sensitive) desc, v.name;

  elsif p_code = 'PRIV-10' then
    return query
    select s.code, s.activity_code || ' ' || s.activity_name, a.name,
           round((extract(epoch from (s.concluded_at - s.created_at)) / 86400.0)::numeric, 1) || ' dias',
           (s.concluded_at - s.created_at) > interval '15 days'
      from public.ripd_screenings s join public.business_areas a on a.id = s.area_id
     where s.status = 'concluida' and s.concluded_at >= now() - interval '90 days'
       and (not v_scoped or public.in_my_areas(s.area_id))
     order by s.concluded_at desc;

  else
    raise exception 'Indicadores: código % não existe no módulo de Privacidade', p_code;
  end if;
end;
$function$;
