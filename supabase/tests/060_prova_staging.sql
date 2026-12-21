-- Prova da migração 060 (fatia C2.3) na homologação. Um único SELECT, só leitura.
-- Esperado: todas as linhas com ok = true. As linhas 5 e 6 são contagens para conferência.
select item, valor, ok from (
  select 1 as ord, 'achado guarda parecer de origem e marca de bloqueio (colunas)' as item,
         (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'findings'
            and column_name in ('review', 'is_blocker')) as valor,
         (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'findings'
            and column_name in ('review', 'is_blocker')) = 2 as ok
  union all
  select 2, 'marca e parecer de origem sem UPDATE pela API',
         (has_column_privilege('authenticated', 'public.findings', 'is_blocker', 'update')
          or has_column_privilege('authenticated', 'public.findings', 'review', 'update'))::text,
         not (has_column_privilege('authenticated', 'public.findings', 'is_blocker', 'update')
          or has_column_privilege('authenticated', 'public.findings', 'review', 'update'))
  union all
  select 3, 'limite de rebaixar e descartar (gatilho) e exceção pela função',
         (select count(*)::text from pg_trigger where tgrelid = 'public.findings'::regclass and tgname = 'findings_severity_guard'),
         exists (select 1 from pg_trigger where tgrelid = 'public.findings'::regclass and tgname = 'findings_severity_guard')
           and has_function_privilege('authenticated', 'public.decide_finding_exception(uuid,text,boolean,text)', 'execute')
           and not has_function_privilege('authenticated', 'public.generate_findings(uuid)', 'execute')
  union all
  select 4, 'regra de achado v2 (insuficiente, contradiz e N/A recusado)',
         public.control_fails('sim', 'insuficiente')::text || ' / ' || public.control_fails('na', 'na_recusado')::text,
         public.control_fails('sim', 'insuficiente') and public.control_fails('sim', 'contradiz') and public.control_fails('na', 'na_recusado')
  union all
  select 5, 'achados de regra marcados como bloqueio',
         (select count(*)::text from public.findings where is_blocker),
         true
  union all
  select 6, 'avaliações concluídas com falha de controle sem achado (anteriores à 060)',
         (select count(distinct a.id)::text from public.assessments a
            join public.assessment_answers ans on ans.assessment_id = a.id
            left join public.answer_reviews r on r.assessment_id = ans.assessment_id and r.position = ans.position
           where a.status = 'concluido' and public.control_fails(ans.answer, r.verdict)
             and not exists (select 1 from public.findings f where f.assessment_id = a.id and f.item_position = ans.position)),
         true
) t order by ord;
