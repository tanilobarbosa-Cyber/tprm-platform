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

commit;

-- Conferência: a história pronta para o tour (uma consulta só, como pede o SQL Editor).
select 'Xi: dono do negócio' as item,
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
