-- Prova da migração 111 na homologação (SQL Editor). Só leitura; esperado: 6 linhas com ok = true.
select 'todo risco tem um número só dele' as prova,
       count(*) = count(distinct code) and coalesce(bool_and(code ~ '^RISCO-[0-9]{3,}$'), true) as ok
  from public.vendor_risks
union all
select 'o próximo número vem depois do maior já dado',
       (select last_value from public.vendor_risks_code_seq) >= coalesce((select max(substr(code, 7)::bigint) from public.vendor_risks), 0)
union all
select 'o banco dá o número e não deixa trocar',
       exists (select 1 from pg_trigger where tgrelid = 'public.vendor_risks'::regclass and tgname = 'vendor_risks_code' and tgenabled = 'O')
union all
select 'nenhum gatilho dos riscos ficou desligado',
       not exists (select 1 from pg_trigger where tgrelid = 'public.vendor_risks'::regclass and tgenabled = 'D')
union all
select 'o registro traz número, área e plano, com a RLS de quem lê',
       (select count(*) = 3 from information_schema.columns
         where table_schema = 'public' and table_name = 'risk_register' and column_name in ('code', 'vendor_area_id', 'has_plan'))
       and (select 'security_invoker=true' = any (reloptions) from pg_class where oid = 'public.risk_register'::regclass)
union all
select 'quem não entrou não consulta plano nem gasta número',
       not has_function_privilege('anon', 'public.risk_has_plan(uuid)', 'execute')
       and not has_sequence_privilege('anon', 'public.vendor_risks_code_seq', 'usage')
       and not has_sequence_privilege('authenticated', 'public.vendor_risks_code_seq', 'usage');
