-- Prova da migração 104 (triagem de RIPD) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Concluir usa os critérios da tela, e a versão antiga saiu' as item,
       to_regprocedure('public.conclude_ripd_screening(uuid,text,integer,integer)') is null
       and pg_get_functiondef('public.conclude_ripd_screening(uuid,text,integer,integer,jsonb,timestamptz,text,date)'::regprocedure) like '%faltam os critérios da tela%' as ok
union all
select 2, 'Devolver com perguntas: só com login, e o Encarregado',
       has_function_privilege('authenticated', 'public.return_ripd_screening(uuid,text)', 'execute')
       and not has_function_privilege('anon', 'public.return_ripd_screening(uuid,text)', 'execute')
       and not has_function_privilege('anon', 'public.conclude_ripd_screening(uuid,text,integer,integer,jsonb,timestamptz,text,date)', 'execute')
       and pg_get_functiondef('public.return_ripd_screening(uuid,text)'::regprocedure) like '%só o Encarregado%'
union all
select 3, 'Cada operação tem no máximo uma triagem concluída que vale (' || (select count(*) from public.ripd_screenings where superseded_by is not null) || ' substituídas)',
       not exists (select 1 from public.ripd_screenings where status = 'concluida' and superseded_by is null group by activity_id having count(*) > 1)
union all
select 4, 'A substituída aponta para outra triagem concluída da mesma operação',
       not exists (select 1 from public.ripd_screenings o join public.ripd_screenings n on n.id = o.superseded_by
                    where n.activity_id <> o.activity_id or n.status <> 'concluida' or n.id = o.id)
union all
select 5, 'Quem preencheu e a condição só mudam pelo fluxo',
       pg_get_functiondef('public.ripd_screenings_guard()'::regprocedure) like '%new.condition := old.condition%'
       and exists (select 1 from pg_trigger where tgrelid = 'public.ripd_screenings'::regclass and tgname = 'ripd_screenings_guard' and tgenabled <> 'D')
union all
select 6, 'O PRIV-03 conta cada risco uma vez',
       (select denominator from public._privacy_indicator_values(false) where code = 'PRIV-03')
       = (select count(distinct r.id) from public.vendor_risks r join public.ripd_screenings s on s.risk_id = r.id and s.code = r.source_ref
           where s.status = 'concluida' and s.result = 'alto_risco' and r.status in ('aberto', 'em_tratamento'))
order by 1;
