-- Prova da migração 087 (UX-16b, visões salvas) no SQL Editor da homologação.
-- Esperado: 5 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Tabela de visões com RLS forçada' as item,
       (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.saved_views'::regclass) as ok
union all
select 2, 'A equipe só lê (grava só pelas funções)',
       has_table_privilege('authenticated', 'public.saved_views', 'select')
       and not has_table_privilege('authenticated', 'public.saved_views', 'insert')
       and not has_table_privilege('authenticated', 'public.saved_views', 'delete')
union all
select 3, 'Salvar e apagar existem e são fechadas para anônimo',
       to_regprocedure('public.save_view(text, text, text)') is not null
       and to_regprocedure('public.delete_view(uuid)') is not null
       and not has_function_privilege('anon', 'public.save_view(text, text, text)', 'execute')
       and not has_function_privilege('anon', 'public.delete_view(uuid)', 'execute')
union all
select 4, 'Criar e apagar vão para a trilha; visitante e auditor não gravam',
       exists (select 1 from pg_trigger where tgrelid = 'public.saved_views'::regclass and tgname = 'saved_views_audit')
       and exists (select 1 from pg_trigger where tgrelid = 'public.saved_views'::regclass and tgname = 'zz_block_visitor_writes')
union all
select 5, 'Nenhuma visão salva com filtro fora da lista conhecida',
       not exists (select 1 from public.saved_views
                    where query !~ '^((q|tier|area|status|critico|dono|reavaliar)=[A-Za-z0-9%._~+-]{0,120}(&|$))*$')
order by 1;
