-- Prova da migração 086 (UX-16, aviso antes de vencer) no SQL Editor da homologação.
-- Esperado: 5 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Aviso de validade aceito no sino' as item,
       pg_get_constraintdef((select oid from pg_constraint where conname = 'notifications_kind_check')) like '%validade_proxima%' as ok
union all
select 2, 'Aviso de validade pode sair do e-mail',
       pg_get_constraintdef((select oid from pg_constraint where conname = 'email_preferences_kinds_check')) like '%validade_proxima%'
union all
select 3, 'Função dos avisos existe e é fechada para a equipe',
       to_regprocedure('private.notify_upcoming_expirations()') is not null
       and not has_function_privilege('authenticated', 'private.notify_upcoming_expirations()', 'execute')
union all
select 4, 'Agendamento diário ativo (pg_cron)',
       exists (select 1 from cron.job where jobname = 'notify-upcoming-expirations')
union all
select 5, 'Nenhum aviso de validade para visitante ou auditor',
       not exists (select 1 from public.notifications n join public.profiles p on p.user_id = n.user_id
                    where n.kind = 'validade_proxima' and p.role in ('visitante', 'auditor'))
order by 1;
