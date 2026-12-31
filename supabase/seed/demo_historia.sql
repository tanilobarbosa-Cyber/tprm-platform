-- =====================================================================
-- TPRM Platform - DEMO: a história do tour guiado (aprovado em 16/12/2026).
-- SÓ DADOS FICTÍCIOS. Rode no SQL Editor da DEMO depois de demo_seed.sql,
-- demo_roles.sql, demo_ajuste_gestores.sql (ou demo_areas.sql) e
-- demo_ropa.sql, com as migrações até a 048. Idempotente.
--
-- O tour (lib/demo/tour.ts) segue:
--   1. Xi Data Center S.A.: Tier 1, crítico, hospeda a folha (ROPA). O dono
--      do negócio (Gerente de TI) fica confirmado e o fornecedor ganha um
--      risco em tratamento, com plano, alvo e prazo.
--   2. Teta Segurança Ltda: em offboarding. O risco "Chave de API estática
--      sem rotação" fica ABERTO de propósito: o admin o encerra pela tela,
--      com motivo e o PDF fictício docs/demo/evidencias/
--      certificado-destruicao-teta.pdf (o Storage só recebe arquivo pela
--      tela, que confere tipo, tamanho e SHA-256). Assim a evidência e a
--      trilha são as do fluxo real, não um atalho de seed.
-- Ninguém além do SQL Editor grava aqui; o visitante só lê.
-- =====================================================================

begin;

-- 1. Xi Data Center: dono confirmado ---------------------------------------------------------
update public.vendors v
   set owner_transferred_at = null,
       owner_change_reason = 'Dono confirmado pelo Gerente de TI (fictício) na revisão da área'
 where v.is_demo and v.name = 'Xi Data Center S.A.'
   and v.business_owner_id is not null
   and v.owner_transferred_at is not null;

-- 2. Xi Data Center: risco em tratamento (o dono vem do fornecedor, regra da 004) ------------
insert into public.vendor_risks
  (id, vendor_id, title, category, likelihood, impact, existing_controls,
   residual_likelihood, residual_impact, response, due_date, status,
   target_likelihood, target_impact, target_date, next_review_at, source, created_at)
select 'de5a0000-0000-4000-8000-000000000001', v.id,
       'Restauração do backup da folha sem teste', 'continuidade', 4, 5,
       'Backup diário criptografado; cópia em outra região (fictício). Falta o teste de restauração.',
       3, 5, 'tratar', current_date + 45, 'em_tratamento',
       2, 4, current_date + 45, current_date + 30, 'tprm', now() - interval '20 days'
  from public.vendors v
 where v.is_demo and v.name = 'Xi Data Center S.A.'
on conflict (id) do nothing;


-- 3. Aceites de risco pela alçada (UX-1, item 14) -------------------------------------------------
-- Três pedidos de aceite em riscos residuais baixos, feitos pelo analista fictício pelo fluxo real
-- (o gatilho calcula a alçada e a validade máxima). Dois são assinados por quem a alçada exige
-- (dono do risco, CISO, comitê) em acceptance_approvals: o gatilho confere a segregação, aprova e
-- gera a carta com as assinaturas. O terceiro fica pendente para o tour. Antes a carga gravava
-- "aprovado" direto e a carta saía sem nenhuma assinatura. Idempotente: só cria se a demo não
-- tiver nenhum aceite.
do $sig$
declare
  r record;
  v_level text;
  v_signer uuid;
  v_analyst uuid := (select user_id from public.profiles where role = 'analyst' and is_active order by created_at limit 1);
  v_n int := 0;
  v_id uuid;
  v_levels text[];
begin
  if exists (select 1 from public.risk_acceptances ra join public.vendor_risks rk on rk.id = ra.risk_id
               join public.vendors vd on vd.id = rk.vendor_id where vd.is_demo) then
    return;
  end if;
  if v_analyst is null then
    raise exception 'Carga da demo: falta o analista fictício (rode demo_roles.sql antes)';
  end if;
  for r in
    select vr.id, vr.risk_owner_id
      from public.vendor_risks vr join public.vendors v on v.id = vr.vendor_id
     where v.is_demo and vr.residual_score between 3 and 9 and vr.status <> 'encerrado'
       and vr.risk_owner_id is not null and vr.risk_owner_id <> v_analyst
       and vr.created_by is distinct from vr.risk_owner_id
     order by vr.residual_score, vr.title
     limit 3
  loop
    v_n := v_n + 1;
    -- Pedido pelo analista fictício, com MFA, como na tela.
    perform set_config('request.jwt.claims', json_build_object('sub', v_analyst, 'role', 'authenticated', 'aal', 'aal2')::text, true);
    perform set_config('request.jwt.claim.sub', v_analyst::text, true);
    insert into public.risk_acceptances (risk_id, justification, compensating_controls, valid_until)
    values (r.id, 'Risco residual baixo e custo de tratamento desproporcional (justificativa fictícia).',
            'Revisão trimestral do acesso e alerta de uso fora do horário (controles fictícios).',
            current_date + 80)
    returning id, required_levels into v_id, v_levels;
    continue when v_n = 3;
    -- 103 (R10): segurança acima do limite pede o parecer do CISO antes do comitê.
    if (select needs_ciso_opinion from public.risk_acceptances where id = v_id) then
      v_signer := (select user_id from public.profiles where role = 'ciso' and is_active order by created_at limit 1);
      perform set_config('request.jwt.claims', json_build_object('sub', v_signer, 'role', 'authenticated', 'aal', 'aal2')::text, true);
      perform set_config('request.jwt.claim.sub', v_signer::text, true);
      perform public.give_acceptance_opinion(v_id, 'com_ressalvas', 'Aceito por prazo curto, com os controles descritos no pedido (parecer fictício).');
    end if;
    foreach v_level in array v_levels loop
      v_signer := case v_level
        when 'owner' then r.risk_owner_id
        when 'ciso' then (select user_id from public.profiles where role = 'ciso' and is_active order by created_at limit 1)
        when 'committee' then (select user_id from public.profiles where role = 'committee' and is_active order by created_at limit 1)
      end;
      if v_signer is null then
        raise exception 'Carga da demo: falta quem assine o nível % (rode demo_roles.sql e demo_areas.sql antes)', v_level;
      end if;
      perform set_config('request.jwt.claims', json_build_object('sub', v_signer, 'role', 'authenticated', 'aal', 'aal2')::text, true);
      perform set_config('request.jwt.claim.sub', v_signer::text, true);
      insert into public.acceptance_approvals (acceptance_id, level, decision, note, participants, minutes_ref)
      values (v_id, v_level, 'aprovado', 'Aprovado na carga da demo pela alçada (assinatura fictícia).',
              case when v_level = 'committee' then 'Diretoria de Riscos, Diretoria de TI e Jurídico (fictícios)' end,
              case when v_level = 'committee' then 'Ata CR-2026-11 (fictícia)' end);
    end loop;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end;
$sig$;

commit;

-- Conferência: a história pronta para o tour (uma consulta só, como pede o SQL Editor).
select 'Aceites aprovados com todas as assinaturas da alçada' as item,
       (select count(*) filter (where cardinality(a.required_levels) = (select count(*) from public.acceptance_approvals x
                                   where x.acceptance_id = a.id and x.decision = 'aprovado'))::text
               || ' de ' || count(*)::text
          from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id
          join public.vendors v on v.id = r.vendor_id
         where v.is_demo and a.status = 'aprovado') as situacao
union all
select 'Xi: dono do negócio',
       coalesce((select p.display_name from public.vendors v join public.profiles p on p.user_id = v.business_owner_id
                  where v.is_demo and v.name = 'Xi Data Center S.A.'), 'FALTA') as situacao
union all
select 'Xi: risco em tratamento',
       coalesce((select r.status || ', dono: ' || coalesce(p.display_name, 'SEM DONO')
                   from public.vendor_risks r left join public.profiles p on p.user_id = r.risk_owner_id
                  where r.id = 'de5a0000-0000-4000-8000-000000000001'), 'FALTA')
union all
select 'Xi: operação do ROPA',
       coalesce((select string_agg(a.code || ' ' || a.name, '; ')
                   from public.processing_activity_vendors pav
                   join public.processing_activities a on a.id = pav.activity_id
                   join public.vendors v on v.id = pav.vendor_id
                  where v.is_demo and v.name = 'Xi Data Center S.A.' and pav.ended_at is null), 'FALTA (rode demo_ropa.sql)')
union all
select 'Teta: status e risco a encerrar pela tela',
       coalesce((select v.status || ' / ' || r.status from public.vendors v
                   join public.vendor_risks r on r.vendor_id = v.id
                  where v.is_demo and v.name = 'Teta Segurança Ltda' and r.title = 'Chave de API estática sem rotação'), 'FALTA');
