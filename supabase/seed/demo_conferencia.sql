-- =====================================================================
-- TPRM Platform - DEMO: conferência antes de publicar (passo 6 do I2b).
-- SÓ LEITURA: não grava nada. Rode no Supabase > SQL Editor do projeto da
-- DEMO depois das migrações e das cargas, e de novo antes do merge para a
-- `release`. Também serve na homologação, mas lá os itens de dado
-- (e-mail fora de @example.com, fornecedor fora da demo) acusam de propósito.
--
-- O SQL Editor mostra só o último resultado, por isso é uma consulta só.
-- Cada linha traz o esperado, o encontrado e "ok". Publique só com tudo "ok".
-- A saída mostra contagens, nunca e-mails: pode ir para o registro da mudança.
-- =====================================================================

with c(ordem, verificacao, esperado, encontrado) as (
  -- Migrações 034 a 048 (um marcador de cada)
  select 1, '034 ISO 27701 na edição 2025 (refs A.1/A.2)', '11',
         (select count(*) from public.framework_requirements r join public.frameworks f on f.id = r.framework_id
           where f.code = 'ISO27701' and (r.ref like 'A.1.%' or r.ref like 'A.2.%'))::text
  union all select 2, '034 ISO 27701 sem refs antigas A.7/B.8', '0',
         (select count(*) from public.framework_requirements r join public.frameworks f on f.id = r.framework_id
           where f.code = 'ISO27701' and (r.ref like 'A.7.%' or r.ref like 'B.8.%'))::text
  union all select 3, 'Biblioteca: NIST PF 1.1 carregado (requisitos)', '18',
         (select count(*) from public.framework_requirements r join public.frameworks f on f.id = r.framework_id
           where f.code = 'NISTPF')::text
  union all select 4, '035 papel do fornecedor no tratamento', 'sim',
         case when exists (select 1 from information_schema.columns where table_schema = 'public'
           and table_name = 'vendors' and column_name = 'privacy_role') then 'sim' else 'não' end
  union all select 5, '036 ROPA (processing_activities)', 'sim',
         case when to_regclass('public.processing_activities') is not null then 'sim' else 'não' end
  union all select 6, '037 triagem de RIPD (ripd_screenings)', 'sim',
         case when to_regclass('public.ripd_screenings') is not null then 'sim' else 'não' end
  union all select 7, '038 leitura de contatos do portal', 'sim',
         case when to_regprocedure('public.can_read_vendor_contacts()') is not null then 'sim' else 'não' end
  union all select 8, '039 contato da avaliação fora da leitura direta', 'sim',
         case when to_regprocedure('public.assessment_contacts(uuid[])') is not null then 'sim' else 'não' end
  union all select 9, '040 necessidade de conhecer do dono de risco', 'sim',
         case when to_regprocedure('public.can_see_vendor(uuid)') is not null then 'sim' else 'não' end
  union all select 10, '041 encerrar risco com justificativa', 'sim',
         case when exists (select 1 from pg_proc where proname = 'close_vendor_risk') then 'sim' else 'não' end
  union all select 11, '042 gestor com várias áreas', 'sim',
         case when to_regprocedure('public.set_area_manager(uuid, uuid, text)') is not null then 'sim' else 'não' end
  union all select 12, '043 e 045 fichas dos indicadores (Privacidade, TPRM e Riscos)', '30',
         (select count(*) from public.indicator_targets)::text
  union all select 13, '044 papel nulo não passa (is_admin com coalesce)', 'sim',
         case when pg_get_functiondef('public.is_admin()'::regprocedure) ilike '%coalesce%' then 'sim' else 'não' end
  union all select 14, '046 arquivo de evidência ao encerrar risco', 'sim',
         case when to_regclass('public.risk_closure_files') is not null then 'sim' else 'não' end
  union all select 15, '047 foto diária fechada ao dono de risco', 'sim',
         case when exists (select 1 from pg_policies where tablename = 'indicator_snapshots'
           and policyname = 'indicator_snapshots_select' and qual ilike '%risk_owner%') then 'sim' else 'não' end
  union all select 16, '048 foto diária por área', 'sim',
         case when to_regclass('public.indicator_area_snapshots') is not null then 'sim' else 'não' end

  -- Papéis e responsáveis
  union all select 20, 'Encarregado (dpo) ativo', '1',
         (select count(*) from public.profiles where role = 'dpo' and is_active)::text
  union all select 21, 'Área sem gestor', '0',
         (select count(*) from public.business_areas where manager_id is null)::text
  union all select 22, 'Gestor com mais de 2 áreas', '0',
         (select count(*) from (select manager_id from public.business_areas where manager_id is not null
           group by manager_id having count(*) > 2) g)::text
  union all select 23, 'Fornecedor Tier 1 ou crítico sem dono', '0',
         (select count(*) from public.vendors where status <> 'encerrado' and business_owner_id is null
           and (tier = 1 or is_critical))::text
  union all select 24, 'Fornecedor ativo na carteira sem dono', '0',
         (select count(*) from public.vendors where status <> 'encerrado' and business_owner_id is null)::text
  union all select 25, 'Risco aberto ou em tratamento sem dono', '0',
         (select count(*) from public.vendor_risks where status in ('aberto', 'em_tratamento') and risk_owner_id is null)::text
  union all select 26, 'Fornecedor encerrado com risco aberto (041)', '0',
         (select count(distinct v.id) from public.vendors v join public.vendor_risks r on r.vendor_id = v.id
           where v.status = 'encerrado' and r.status in ('aberto', 'em_tratamento'))::text
  -- A Sigma é o caso "em aberto" proposital do demo_integracao_obrigatorios.sql.
  union all select 27, 'Tier provisório fora do caso proposital (Sigma)', '0',
         (select count(*) from public.vendors where tier_provisional and name <> 'Sigma Call Center Ltda')::text

  -- Ciclo de vida (059) e versão da regra (057): cargas antigas punham "Ativo" sem decisão
  union all select 30, 'Ativo ou em contratação sem decisão válida (059)', '0',
         (select count(*) from public.vendors v where v.status in ('ativo', 'em_contratacao')
           and not public.vendor_has_valid_decision(v.id))::text
  union all select 31, 'Decisão vigente que mudaria pela regra de hoje, sem revisão (057)', '0',
         (select count(*) from public.vendor_decisions d
           where d.status = 'vigente'
             and (public.scorecard_compute(d.assessment_id) ->> 'computed_verdict') is distinct from d.computed_verdict
             and not exists (select 1 from public.decision_rule_reviews r
                              where r.decision_id = d.id and r.rule_version = public.scorecard_rule_version()))::text

  -- Só dado sintético
  union all select 40, 'Fornecedor fora da demo (is_demo = false)', '0',
         (select count(*) from public.vendors where not is_demo)::text
  union all select 41, 'Operação do ROPA fora da demo', '0',
         (select count(*) from public.processing_activities where not is_demo)::text
  union all select 42, 'Contato do portal fora de @example.com', '0',
         (select count(*) from public.vendor_contacts where email !~* '@example\.com$')::text
  union all select 43, 'E-mail do cadastro do fornecedor fora de @example.com', '0',
         (select count(*) from public.vendors where contact_email is not null and contact_email !~* '@example\.com$')::text
  union all select 44, 'Contato de avaliação fora de @example.com', '0',
         (select count(*) from public.assessments where contact_email is not null and contact_email !~* '@example\.com$')::text
  union all select 45, 'Liberação de cadastro em aberto fora de @example.com', '0',
         (select count(*) from public.signup_allowlist where used_at is null and expires_at > now()
           and email !~* '@example\.com$')::text
  union all select 46, 'Conta fora de @example.com que não é admin nem visitante', '0',
         (select count(*) from auth.users u left join public.profiles p on p.user_id = u.id
           where u.email !~* '@example\.com$' and coalesce(p.role, '') not in ('admin', 'visitante'))::text
  union all select 47, 'Nome de exibição com e-mail (aparece nas telas)', '0',
         (select count(*) from public.profiles where display_name like '%@%')::text
)
select ordem, verificacao, esperado, encontrado,
       case when encontrado = esperado then 'ok' else 'CONFERIR' end as resultado
  from c
 order by (encontrado = esperado), ordem;
