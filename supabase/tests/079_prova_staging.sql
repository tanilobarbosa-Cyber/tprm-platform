-- Prova da migração 079 na homologação (só leitura, um SELECT). Esperado: ok = true nas 4 linhas.
select 1 as linha, 'Abrir um aviso marca só ele como lido' as item,
       to_regprocedure('public.mark_notification_read(uuid)') is not null
       and not has_function_privilege('anon', 'public.mark_notification_read(uuid)', 'execute') as ok
union all
select 2, 'Seis gatilhos tiram do sino o pedido já decidido',
       (select count(*) from pg_trigger where tgname like '%_close_approval_notices' and not tgisinternal) = 6
union all
select 3, 'Nenhum aviso de aprovação aberto para pedido já decidido',
       not exists (select 1 from public.notifications n
                   join public.scorecard_model_proposals p on p.id = n.ref_id
                   where n.kind = 'aprovacao_pendente' and n.read_at is null and p.status <> 'pendente')
union all
select 4, 'Título do apetite com o nome da categoria',
       not exists (select 1 from public.notifications
                   where kind = 'aprovacao_pendente' and title ~ ': (seguranca|privacidade|continuidade|concentracao|regulatorio)$')
order by 1;
