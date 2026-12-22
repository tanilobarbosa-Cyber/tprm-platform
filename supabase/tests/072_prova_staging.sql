-- Prova da migração 072 (etapa 5.0a: correções da revisão externa e da retestagem) na homologação.
-- Só lê; um único SELECT. Esperado: todas as linhas com ok = true.
-- (No banco local de testes a linha 6 dá false de propósito: lá existem as funções t_* da fixture.)
select item, valor, ok from (
  select 1 as ord, 'nenhuma tabela com TRUNCATE para os papéis da API' as item,
         (select count(*)::text from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
           and (has_table_privilege('authenticated', c.oid, 'TRUNCATE') or has_table_privilege('anon', c.oid, 'TRUNCATE'))) as valor,
         not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
           and (has_table_privilege('authenticated', c.oid, 'TRUNCATE') or has_table_privilege('anon', c.oid, 'TRUNCATE'))) as ok
  union all
  select 2, 'RLS forçado nas 3 tabelas de Privacidade e TRUNCATE travado nas 7 sensíveis',
         (select count(*)::text || ' de 7' from pg_trigger where not tgisinternal and tgname = tgrelid::regclass::text || '_no_truncate'
           and tgrelid::regclass::text in ('processing_activities','processing_activity_vendors','ripd_screenings','scorecard_models',
                                           'scorecard_model_proposals','org_settings','access_log')),
         (select bool_and(relforcerowsecurity) from pg_class where oid in ('public.processing_activities'::regclass,
            'public.processing_activity_vendors'::regclass, 'public.ripd_screenings'::regclass))
           and (select count(*) = 7 from pg_trigger where not tgisinternal and tgname = tgrelid::regclass::text || '_no_truncate'
                  and tgrelid::regclass::text in ('processing_activities','processing_activity_vendors','ripd_screenings','scorecard_models',
                                                  'scorecard_model_proposals','org_settings','access_log'))
  union all
  select 3, 'linha de base do residual e da severidade preenchida',
         (select count(*) filter (where residual_baseline is null)::text || ' riscos, '
              || (select count(*) filter (where severity_baseline is null) from public.findings)::text || ' achados sem base'
            from public.vendor_risks),
         not exists (select 1 from public.vendor_risks where residual_baseline is null or inherent_baseline is null)
           and not exists (select 1 from public.findings where severity_baseline is null)
  union all
  select 4, 'parecer obrigatório no N/A de pergunta de entrada, também no Tier 3',
         (pg_get_functiondef('public.assessment_pending_reviews(uuid)'::regprocedure) like '%gate_question is not null%')::text,
         pg_get_functiondef('public.assessment_pending_reviews(uuid)'::regprocedure) like '%gate_question is not null%'
  union all
  select 5, 'peso e ativo dos controles travados fora da aprovação do comitê',
         (pg_get_functiondef('public.controls_guard()'::regprocedure) like '%controls: peso e ativo%')::text,
         pg_get_functiondef('public.controls_guard()'::regprocedure) like '%controls: peso e ativo%'
  union all
  select 6, 'funções internas fora da API e nenhuma função de teste no banco',
         (select count(*)::text from pg_proc where pronamespace = 'public'::regnamespace and proname like 't\_%') || ' funções t_*',
         not has_function_privilege('authenticated', 'public.appetite_for(text)', 'execute')
           and not has_function_privilege('authenticated', 'public.is_eligible_owner(uuid)', 'execute')
           and not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname like 't\_%')
  union all
  select 7, 'datas de prazo no fuso de Brasília',
         (select count(*)::text from pg_proc where pronamespace = 'public'::regnamespace
           and prosrc ~ 'current_date' and proname in ('approve_vendor_decision','assessments_guard','contact_open_assessment',
             'decision_activate','expire_vendor_decisions','expire_vendor_decisions_due','extend_assessment','risk_acceptances_guard',
             'send_assessment','vendor_assessment_open','vendor_has_valid_decision','vendor_open_assessment','vendors_compute')) || ' ainda em UTC',
         not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
           and prosrc ~ 'current_date' and proname in ('approve_vendor_decision','assessments_guard','contact_open_assessment',
             'decision_activate','expire_vendor_decisions','expire_vendor_decisions_due','extend_assessment','risk_acceptances_guard',
             'send_assessment','vendor_assessment_open','vendor_has_valid_decision','vendor_open_assessment','vendors_compute'))
  union all
  select 8, 'modelo vigente segue conferindo (a 072 não muda o hash)',
         (select version || ' ' || left(config_sha256, 12) from public.scorecard_models where status = 'vigente'),
         (select config_sha256 = public.scorecard_model_sha256(private.scorecard_model_config()) from public.scorecard_models where status = 'vigente')
) t order by ord;
