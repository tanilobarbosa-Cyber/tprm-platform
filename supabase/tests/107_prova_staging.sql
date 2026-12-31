-- Prova da migração 107 (ação do dono) no SQL Editor da homologação.
-- Esperado: 6 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'Proposta do dono: ninguém grava direto, só pelas funções' as item,
       has_table_privilege('authenticated', 'public.action_proposals', 'select')
       and not has_table_privilege('authenticated', 'public.action_proposals', 'insert')
       and not has_table_privilege('authenticated', 'public.action_proposals', 'update')
       and not has_table_privilege('anon', 'public.action_proposals', 'select')
       and (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.action_proposals'::regclass) as ok
union all
select 2, 'Só o analista decide, e nunca a própria proposta',
       pg_get_functiondef('public.decide_action_proposal(uuid,boolean,text)'::regprocedure) like '%app_role() = ''analyst''%'
       and pg_get_functiondef('public.decide_action_proposal(uuid,boolean,text)'::regprocedure) like '%quem propôs não decide%'
       and not has_function_privilege('anon', 'public.decide_action_proposal(uuid,boolean,text)', 'execute')
union all
select 3, 'Toda proposta fica na trilha de auditoria',
       exists (select 1 from pg_trigger where tgrelid = 'public.action_proposals'::regclass and tgname = 'action_proposals_audit' and tgenabled <> 'D')
union all
select 4, 'Entrega parcial não fecha sem a ação do que falta',
       pg_get_functiondef('public.remediation_actions_guard()'::regprocedure) like '%Entrega parcial%'
       and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'remediation_actions' and column_name = 'parent_id')
       and has_function_privilege('authenticated', 'public.validate_action_partial(uuid,jsonb,text,text,date)', 'execute')
union all
select 5, 'Arquivo interno só em ação que o fornecedor não vê',
       pg_get_functiondef('private.can_attach_action_file(uuid)'::regprocedure) like '%not a.visible_to_vendor%'
       and pg_get_functiondef('public.can_upload_evidence(text)'::regprocedure) like '%can_attach_action_file%'
union all
select 6, 'O dono é avisado do risco novo, e os avisos podem sair do e-mail',
       exists (select 1 from pg_trigger where tgrelid = 'public.vendor_risks'::regclass and tgname = 'vendor_risks_owner_notify' and tgenabled <> 'D')
       and (select pg_get_constraintdef(oid) from pg_constraint where conname = 'email_preferences_kinds_check') like '%risco_novo%proposta_decidida%'
order by 1;
