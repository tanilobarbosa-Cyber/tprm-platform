-- Prova da migração 099 (decisão e exceção) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'A decisão guarda por que pede assinatura' as item,
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'vendor_decisions' and column_name = 'approval_reasons')
       and pg_get_functiondef('public.decide_vendor(uuid,text,text)'::regprocedure) like '%risco_acima%' as ok
union all
select 2, 'Fornecedor crítico: só o comitê assina, e quem decidiu não assina',
       pg_get_functiondef('public.approve_vendor_decision(uuid,boolean,text,date)'::regprocedure) like '%Só o comitê assina a decisão de fornecedor crítico%'
       and pg_get_functiondef('public.approve_vendor_decision(uuid,boolean,text,date)'::regprocedure) like '%quem decidiu não assina%'
union all
select 3, 'Quadro da decisão só para quem entrou, e as contas internas fora da API',
       not has_function_privilege('anon', 'public.decision_context(uuid)', 'execute')
       and has_function_privilege('authenticated', 'public.decision_context(uuid)', 'execute')
       and not has_function_privilege('authenticated', 'private.vendor_risks_above(uuid)', 'execute')
       and not has_function_privilege('authenticated', 'private.decision_refusals(uuid)', 'execute')
union all
select 4, 'Reavaliação de exceção em vigor não passa do fim da exceção (' || (select count(*) from public.vendor_decisions where status = 'vigente' and is_exception) || ' em vigor)',
       not exists (select 1 from public.vendor_decisions d join public.vendors v on v.id = d.vendor_id
                    where d.status = 'vigente' and d.is_exception and d.valid_until is not null and v.next_review_at > d.valid_until)
union all
select 5, 'Decisão gravada não muda, nem o motivo da assinatura',
       pg_get_functiondef('public.vendor_decisions_immutable()'::regprocedure) like '%approval_reasons%'
union all
select 6, 'Nenhuma exceção em vigor sem quem aprovou',
       not exists (select 1 from public.vendor_decisions where status = 'vigente' and is_exception and approved_by is null)
order by 1;
