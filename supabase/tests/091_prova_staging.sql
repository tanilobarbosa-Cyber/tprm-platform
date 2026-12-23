-- Prova da migração 091 (UX-17f2, prévia das obrigatórias e bloqueios no Montar) no SQL Editor da homologação.
-- Esperado: 4 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'A função da prévia existe e roda com os direitos do dono' as item,
       exists (select 1 from pg_proc where oid = 'public.preview_questionnaire_extras(uuid[],integer,text,uuid)'::regprocedure and prosecdef) as ok
union all
select 2, 'A equipe logada pode chamar a prévia',
       has_function_privilege('authenticated', 'public.preview_questionnaire_extras(uuid[],integer,text,uuid)', 'execute')
union all
select 3, 'Quem não entrou não pode chamar a prévia',
       not has_function_privilege('anon', 'public.preview_questionnaire_extras(uuid[],integer,text,uuid)', 'execute')
union all
select 4, 'A prévia não grava nada (função estável)',
       (select provolatile = 's' from pg_proc where oid = 'public.preview_questionnaire_extras(uuid[],integer,text,uuid)'::regprocedure)
order by 1;
