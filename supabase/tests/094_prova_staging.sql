-- Prova da migração 094 (convidar de novo o visitante com convite vencido) no SQL Editor da homologação.
-- Esperado: 3 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'O convite vencido sai antes do convite novo' as item,
       pg_get_functiondef('public.invite_visitor(text,text,integer)'::regprocedure) like '%delete from public.visitor_invites%interval ''7 days''%' as ok
union all
select 2, 'Só o admin convida, e anônimo não chama',
       pg_get_functiondef('public.invite_visitor(text,text,integer)'::regprocedure) like '%private.trusted_backend() and not public.is_admin()%'
       and not has_function_privilege('anon', 'public.invite_visitor(text,text,integer)', 'execute')
union all
select 3, 'Apagar convite e pré-autorização fica na trilha',
       (select count(*) from pg_trigger t
         where not t.tgisinternal and t.tgenabled <> 'D' and (t.tgtype & 8) = 8
           and t.tgname in ('visitor_invites_audit', 'signup_allowlist_audit')) = 2
order by 1;
