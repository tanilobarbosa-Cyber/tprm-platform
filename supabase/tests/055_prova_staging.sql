-- Prova da migração 055 (fatia S1) na homologação. Um único SELECT (o SQL Editor mostra
-- só o resultado do último comando). Esperado: todas as linhas com ok = true.
select item, valor, ok from (
  select 1 as ord, 'anon abre questionário pelo link (portal_open)' as item,
         has_function_privilege('anon', 'public.portal_open(text)', 'execute')::text as valor,
         not has_function_privilege('anon', 'public.portal_open(text)', 'execute') as ok
  union all
  select 2, 'anon responde pelo link (portal_save)',
         has_function_privilege('anon', 'public.portal_save(text,integer,text,text,text,text)', 'execute')::text,
         not has_function_privilege('anon', 'public.portal_save(text,integer,text,text,text,text)', 'execute')
  union all
  select 3, 'anon envia pelo link (portal_submit)',
         has_function_privilege('anon', 'public.portal_submit(text)', 'execute')::text,
         not has_function_privilege('anon', 'public.portal_submit(text)', 'execute')
  union all
  select 4, 'anon abre plano de ação (portal_actions_open)',
         has_function_privilege('anon', 'public.portal_actions_open(text)', 'execute')::text,
         not has_function_privilege('anon', 'public.portal_actions_open(text)', 'execute')
  union all
  select 5, 'anon envia ação (portal_action_submit)',
         has_function_privilege('anon', 'public.portal_action_submit(text,uuid,text)', 'execute')::text,
         not has_function_privilege('anon', 'public.portal_action_submit(text,uuid,text)', 'execute')
  union all
  select 6, 'logado sem passar pelo portal usa portal_save',
         has_function_privilege('authenticated', 'public.portal_save(text,integer,text,text,text,text)', 'execute')::text,
         not has_function_privilege('authenticated', 'public.portal_save(text,integer,text,text,text,text)', 'execute')
  union all
  select 7, 'convite disponível para a tela de login (portal_invite)',
         has_function_privilege('anon', 'public.portal_invite(text)', 'execute')::text,
         has_function_privilege('anon', 'public.portal_invite(text)', 'execute')
  union all
  select 8, 'avaliações abertas com contato sem acesso ao portal (cadastrar antes de reenviar)',
         (select count(*) from public.assessments a
           where a.status in ('enviado', 'em_andamento')
             and not exists (select 1 from public.vendor_contacts c
                              where c.vendor_id = a.vendor_id and c.active
                                and lower(c.email) = lower(a.contact_email)))::text,
         true
) t order by ord;
