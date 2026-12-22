-- Prova da migração 075 na homologação (só leitura, um SELECT). Esperado: ok = true nas 3 linhas.
select 1 as linha, 'Trilha ignora salvamento sem mudança' as item,
       pg_get_functiondef('public.audit_row_change()'::regprocedure) like '%(v_before - ''updated_at'') = (v_after - ''updated_at'')%' as ok
union all
select 2, 'Trilha mantém a chave certa de meta e modelo (072)',
       pg_get_functiondef('public.audit_row_change()'::regprocedure) like '%when ''indicator_targets'' then ''code''%'
union all
select 3, 'updated_at não muda quando nada mudou',
       pg_get_functiondef('public.set_updated_at()'::regprocedure) like '%new.updated_at := old.updated_at%'
order by 1;
