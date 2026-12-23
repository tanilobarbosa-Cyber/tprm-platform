-- Prova da migração 089 (UX-17c, cobrar o fornecedor) no SQL Editor da homologação.
-- Esperado: 4 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'A avaliação guarda a última cobrança e quantas foram' as item,
       (select count(*) = 2 from information_schema.columns
         where table_schema = 'public' and table_name = 'assessments' and column_name in ('reminded_at', 'reminder_count')) as ok
union all
select 2, 'A equipe lê as colunas novas',
       has_column_privilege('authenticated', 'public.assessments', 'reminded_at', 'select')
       and has_column_privilege('authenticated', 'public.assessments', 'reminder_count', 'select')
union all
select 3, 'Cobrar existe e é fechada para anônimo',
       to_regprocedure('public.remind_assessment(uuid)') is not null
       and not has_function_privilege('anon', 'public.remind_assessment(uuid)', 'execute')
union all
select 4, 'A cobrança vai para a trilha (gatilho da avaliação ativo)',
       exists (select 1 from pg_trigger where tgrelid = 'public.assessments'::regclass and tgname = 'assessments_audit' and tgenabled <> 'D')
order by 1;
