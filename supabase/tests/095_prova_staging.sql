-- Prova da migração 095 (correção aberta no portal do fornecedor) no SQL Editor da homologação.
-- Esperado: 3 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Só entra com login; anônimo não chama' as item,
       has_function_privilege('authenticated', 'public.vendor_action_open(uuid)', 'execute')
       and not has_function_privilege('anon', 'public.vendor_action_open(uuid)', 'execute') as ok
union all
select 2, 'Sem contato de fornecedor não abre nenhuma correção (' || count(*) || ' conferidas)',
       coalesce(bool_and(public.vendor_action_open(r.id) is null), true)
  from public.remediation_actions r
union all
select 3, 'Severidade e parecer do analista não saem para o portal',
       pg_get_functiondef('public.vendor_action_open(uuid)'::regprocedure) !~ 'severity|\.review|closure_note|description'
order by 1;
