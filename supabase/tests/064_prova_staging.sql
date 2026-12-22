-- Prova da migração 064 (U19: papel de auditor, só leitura, com a trilha) na homologação. Só lê; um único SELECT.
-- Esperado: todas as linhas com ok = true.
select item, valor, ok from (
  select 1 as ord, 'papel auditor aceito no cadastro de pessoas' as item,
         (pg_get_constraintdef((select oid from pg_constraint where conname = 'profiles_role_check'
                                and conrelid = 'public.profiles'::regclass)) like '%auditor%')::text as valor,
         pg_get_constraintdef((select oid from pg_constraint where conname = 'profiles_role_check'
                               and conrelid = 'public.profiles'::regclass)) like '%auditor%' as ok
  union all
  select 2, 'trilha: leitura só de admin ou auditor (política nova, a antiga saiu)',
         (select string_agg(polname, ', ' order by polname) from pg_policy where polrelid = 'public.audit_log'::regclass and polcmd = 'r'),
         (select array_agg(polname::text order by polname) from pg_policy where polrelid = 'public.audit_log'::regclass and polcmd = 'r')
           = array['audit_log_select_admin_auditor']
  union all
  select 3, 'auditor é membro (leitura) e segue exigindo MFA',
         (pg_get_functiondef('public.is_member()'::regprocedure) like '%''auditor''%')::text,
         pg_get_functiondef('public.is_member()'::regprocedure) like '%''auditor''%'
           and pg_get_functiondef('public.is_member()'::regprocedure) like '%has_mfa()%'
  union all
  select 4, 'trava de escrita barra o auditor',
         (pg_get_functiondef('public.block_visitor_writes()'::regprocedure) like '%is_auditor()%')::text,
         pg_get_functiondef('public.block_visitor_writes()'::regprocedure) like '%is_auditor()%'
  union all
  select 5, 'tabelas sem a trava de escrita (só access_log pode ficar de fora)',
         coalesce((select string_agg(c.relname, ', ' order by c.relname) from pg_class c
                    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
                      and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid
                                       and t.tgfoid = 'public.block_visitor_writes'::regproc)), '(nenhuma)'),
         coalesce((select array_agg(c.relname::text order by c.relname) from pg_class c
                    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
                      and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid
                                       and t.tgfoid = 'public.block_visitor_writes'::regproc)), '{}') <@ array['access_log']
  union all
  select 6, 'pessoas com papel auditor hoje',
         (select count(*) from public.profiles where role = 'auditor')::text,
         true
) t order by ord;
