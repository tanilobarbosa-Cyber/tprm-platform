-- Prova da migração 100 (tier e fornecedor crítico) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Queda de tier: pedido só por função, anônimo sem acesso' as item,
       (select relrowsecurity from pg_class where oid = 'public.vendor_tier_requests'::regclass)
       and not has_table_privilege('authenticated', 'public.vendor_tier_requests', 'insert, update, delete')
       and not has_table_privilege('anon', 'public.vendor_tier_requests', 'select')
       and not has_function_privilege('anon', 'public.request_tier_drop(uuid,jsonb,text)', 'execute')
       and has_function_privilege('authenticated', 'public.request_tier_drop(uuid,jsonb,text)', 'execute') as ok
union all
select 2, 'Só o CISO decide a queda, nunca quem pediu, e a gravação do tier fica fora da API',
       pg_get_functiondef('public.decide_tier_drop(uuid,boolean,text)'::regprocedure) like '%só o CISO decide%'
       and pg_get_functiondef('public.decide_tier_drop(uuid,boolean,text)'::regprocedure) like '%quem pediu a queda de tier não a aprova%'
       and not has_function_privilege('authenticated', 'private.apply_vendor_tier_fields(uuid,jsonb,text)', 'execute')
union all
select 3, 'Só o comitê tira a marca de crítico, e o pedido aberto continua com ele',
       pg_get_functiondef('public.uncheck_vendor_critical(uuid,text)'::regprocedure) like '%só o comitê desmarca%'
       and pg_get_functiondef('public.approve_vendor_decision(uuid,boolean,text,date)'::regprocedure) like '%mesmo que a marca tenha saído%'
union all
select 4, 'Fornecedor crítico reavaliado em até 12 meses (' || (select count(*) from public.vendors where is_critical) || ' críticos)',
       private.vendor_review_months(3::smallint, true) = 12
       and not exists (select 1 from public.vendor_decisions d join public.vendors v on v.id = d.vendor_id
                        where v.is_critical and d.status = 'vigente'
                          and d.valid_until > (now() at time zone 'America/Sao_Paulo')::date + interval '12 months')
union all
select 5, 'Obrigatório aprovado depois do questionário aparece como "não perguntado"',
       pg_get_functiondef('public.mandatory_status(uuid)'::regprocedure) like '%nao_perguntado%'
union all
select 6, 'Bloqueio de Tier 1 vale também para fornecedor crítico',
       pg_get_functiondef('public.item_accepts_na(uuid,integer)'::regprocedure) like '%is_critical%'
order by 1;
