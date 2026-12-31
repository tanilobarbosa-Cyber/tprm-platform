-- Prova da migração 102 (solicitação e cadastro) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'A solicitação pergunta acesso, dependência e risco, e guarda quem triou' as item,
       (select count(*) = 5 from information_schema.columns where table_schema = 'public' and table_name = 'vendor_requests'
         and column_name in ('access_need', 'business_crit', 'risk_help', 'decided_by', 'decided_at')) as ok
union all
select 2, 'O que foi declarado fica como foi enviado, e a data de início não fica no passado',
       pg_get_functiondef('public.vendor_requests_guard()'::regprocedure) like '%a data de início não pode ficar no passado%'
       and pg_get_functiondef('public.vendor_requests_guard()'::regprocedure) like '%to_jsonb(new) - array%'
       and exists (select 1 from pg_trigger where tgrelid = 'public.vendor_requests'::regclass and tgname = 'vendor_requests_guard' and tgenabled <> 'D')
union all
select 3, 'Só o analista faz a triagem, e nunca do próprio pedido',
       pg_get_functiondef('public.start_vendor_assessment(uuid)'::regprocedure) like '%Segregação de funções%'
       and pg_get_functiondef('public.vendor_requests_guard()'::regprocedure) like '%Segregação de funções%'
union all
select 4, 'Cadastro novo precisa de dono de negócio (' || (select count(*) from public.vendors where business_owner_id is null) || ' antigos sem dono)',
       pg_get_functiondef('public.vendors_business_owner()'::regprocedure) like '%Escolha o dono de negócio%'
union all
select 5, 'Aviso de nome repetido: só sim ou não, e nada sem login',
       has_function_privilege('authenticated', 'public.vendor_name_exists(text)', 'execute')
       and not has_function_privilege('anon', 'public.vendor_name_exists(text)', 'execute')
       and not has_function_privilege('authenticated', 'private.normalize_vendor_name(text)', 'execute')
union all
select 6, 'A comparação de nomes ignora acento, caixa e sufixo',
       private.normalize_vendor_name('  Ômega  Treinamentos LTDA. ') = 'omega treinamentos'
order by 1;
