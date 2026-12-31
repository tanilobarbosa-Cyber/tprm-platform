-- Prova da migração 105 (operações de tratamento, ROPA) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Transferência: "não sei" fica gravado, e toda transferência tem mecanismo (' || (select count(*) from public.processing_activities where status <> 'encerrada' and (international_transfer is null or (international_transfer and (transfer_mechanism = 'nao_sei' or transfer_country_codes is null)))) || ' por definir)' as item,
       (select is_nullable = 'YES' and column_default is null from information_schema.columns
         where table_schema = 'public' and table_name = 'processing_activities' and column_name = 'international_transfer')
       and not exists (select 1 from public.processing_activities where international_transfer and transfer_mechanism is null) as ok
union all
select 2, 'Revisão: nenhuma no futuro, e o banco pede o que foi conferido',
       not exists (select 1 from public.processing_activities where reviewed_at > (now() at time zone 'America/Sao_Paulo')::date)
       and pg_get_functiondef('public.processing_activities_guard()'::regprocedure) like '%escreva o que foi conferido%'
union all
select 3, 'Encerrar pede motivo e destino, e a operação pode ser planejada',
       pg_get_functiondef('public.processing_activities_guard()'::regprocedure) like '%diga o destino dos dados%'
       and (select pg_get_constraintdef(oid) like '%planejada%' from pg_constraint where conname = 'processing_activities_status_check')
union all
select 4, 'Mudança importante e fornecedor novo pedem nova triagem',
       exists (select 1 from pg_trigger where tgrelid = 'public.processing_activity_vendors'::regclass and tgname = 'processing_activity_vendors_change' and tgenabled <> 'D')
       and pg_get_functiondef('public.privacy_indicator_detail(text)'::regprocedure) like '%Mudou depois da triagem%'
union all
select 5, 'O PRIV-02 conta igual à lista de operações',
       (select value from public._privacy_indicator_values(false) where code = 'PRIV-02')
       = (select count(*) from public.processing_activities p where p.status in ('ativa', 'em_revisao')
            and not exists (select 1 from public.ripd_screenings s where s.activity_id = p.id and s.status = 'concluida'
                              and s.concluded_at >= coalesce(p.material_changed_at, '-infinity')))
union all
select 6, 'Contagem de riscos da operação: nada sem login',
       has_function_privilege('authenticated', 'public.ropa_open_risks(uuid)', 'execute')
       and not has_function_privilege('anon', 'public.ropa_open_risks(uuid)', 'execute')
       and not has_function_privilege('authenticated', 'private.ropa_open_risks(uuid)', 'execute')
order by 1;
