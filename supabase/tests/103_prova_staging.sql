-- Prova da migração 103 (aceite de risco) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Parecer do CISO: só função grava, nada sem login' as item,
       not has_table_privilege('authenticated', 'public.acceptance_opinions', 'insert')
       and not has_function_privilege('anon', 'public.give_acceptance_opinion(uuid,text,text,text,date)', 'execute')
       and has_function_privilege('authenticated', 'public.give_acceptance_opinion(uuid,text,text,text,date)', 'execute') as ok
union all
select 2, 'O comitê só aprova depois do parecer, com participantes e ata',
       pg_get_functiondef('public.acceptance_approvals_guard()'::regprocedure) like '%Falta o parecer do CISO%'
       and pg_get_functiondef('public.acceptance_approvals_guard()'::regprocedure) like '%referência da ata%'
union all
select 3, 'Todo pedido de segurança acima do limite está marcado (' || (select count(*) from public.risk_acceptances where status = 'pendente' and needs_ciso_opinion) || ' esperando ou com parecer)',
       not exists (select 1 from public.risk_acceptances a join public.vendor_risks r on r.id = a.risk_id
                    where a.status = 'pendente' and r.category = 'seguranca' and a.above_appetite
                      and 'committee' = any (a.required_levels) and not a.needs_ciso_opinion)
union all
select 4, 'Condição vira ação e a recusa avisa quem pediu',
       (select count(*) = 2 from pg_trigger where tgrelid = 'public.risk_acceptances'::regclass and tgenabled <> 'D'
          and tgname in ('risk_acceptances_conditions_to_actions', 'risk_acceptances_refused_notice'))
union all
select 5, 'O parecer entra na trilha, não muda e respeita o escopo de quem lê',
       (select count(*) = 2 from pg_trigger where tgrelid = 'public.acceptance_opinions'::regclass and tgenabled <> 'D'
          and tgname in ('acceptance_opinions_audit', 'acceptance_opinions_immutable'))
       and (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.acceptance_opinions'::regclass)
union all
select 6, 'Quadro de quem assina e aviso de prova repetida: nada sem login',
       not has_function_privilege('anon', 'public.acceptance_context(uuid)', 'execute')
       and not has_function_privilege('anon', 'public.shared_proofs(uuid[])', 'execute')
order by 1;
