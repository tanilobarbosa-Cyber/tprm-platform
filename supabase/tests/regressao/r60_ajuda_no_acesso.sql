-- UX-15c (migração 085): pedido de ajuda sem MFA e liberação de app novo pelo administrador.
-- Só dados sintéticos.
\set ON_ERROR_STOP 1
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000093','perdeu.app@centerline-teste.dev');
insert into profiles(user_id, role, display_name) values ('00000000-0000-0000-0000-000000000093','analyst','Perdeu App Sint');
insert into auth.mfa_factors(user_id, friendly_name) values
 ('00000000-0000-0000-0000-000000000093','tprm-1'), ('00000000-0000-0000-0000-000000000093','reserva-1');
insert into auth.sessions(user_id) values ('00000000-0000-0000-0000-000000000093');

set role authenticated;
-- Pede ajuda só com a senha (aal1): avisa os administradores, um pedido aberto por vez.
select t_as('93', 'aal1');
select request_access_help();
select request_access_help();
reset role;
select t_ok((select count(*) = (select count(*) from profiles where role = 'admin' and is_active)
             from notifications where kind = 'ajuda_acesso' and ref_id = '00000000-0000-0000-0000-000000000093'),
            'Pedido avisa cada administrador uma vez só, mesmo pedindo de novo');
select t_ok((select bool_and(link = '/painel/areas?pessoa=00000000-0000-0000-0000-000000000093') from notifications
             where kind = 'ajuda_acesso' and ref_id = '00000000-0000-0000-0000-000000000093'),
            'O aviso leva à pessoa em Áreas e pessoas');

set role authenticated;
-- Só administrador com MFA libera; nunca para si mesmo; com motivo.
select t_as('0b');
select t_ok(t_errmsg($q$select reset_member_mfa('00000000-0000-0000-0000-000000000093', 'Confirmei por chamada de vídeo')$q$) like 'Só administrador%',
            'Analista não libera app');
select t_as('0a', 'aal1');
select t_ok(t_errmsg($q$select reset_member_mfa('00000000-0000-0000-0000-000000000093', 'Confirmei por chamada de vídeo')$q$) like 'Só administrador%',
            'Administrador sem MFA não libera');
select t_as('0a');
select t_ok(t_errmsg($q$select reset_member_mfa('00000000-0000-0000-0000-00000000000a', 'Confirmei por chamada de vídeo')$q$) like 'Você não libera o seu próprio%',
            'Administrador não libera o próprio app');
select t_ok(t_errmsg($q$select reset_member_mfa('00000000-0000-0000-0000-000000000093', 'curto')$q$) like 'Motivo da liberação%',
            'Motivo curto é recusado');
select t_ok((select bool_and(has_app and asked_help) and count(*) > 0 from member_access_info() where user_id = '00000000-0000-0000-0000-000000000093'),
            'Administrador vê que a pessoa tem app e pediu ajuda');
select reset_member_mfa('00000000-0000-0000-0000-000000000093', 'Confirmei por chamada de vídeo com o gestor');
select t_ok((select count(*) = 1 from mfa_resets where user_id = '00000000-0000-0000-0000-000000000093' and factors = 2),
            'A liberação fica registrada com os 2 apps apagados');
select t_as('0b');
select t_ok((select count(*) = 0 from mfa_resets), 'Analista não lê as liberações');
select t_ok((select count(*) = 0 from member_access_info()), 'Analista não vê último acesso nem app');
reset role;
select t_ok((select count(*) = 0 from auth.mfa_factors where user_id = '00000000-0000-0000-0000-000000000093'), 'Os apps da pessoa foram apagados');
select t_ok((select count(*) = 0 from auth.sessions where user_id = '00000000-0000-0000-0000-000000000093'), 'As sessões da pessoa foram encerradas');
select t_ok((select count(*) = 0 from notifications where kind = 'ajuda_acesso' and ref_id = '00000000-0000-0000-0000-000000000093' and read_at is null),
            'O pedido de ajuda fica resolvido no sino');
select t_ok((select count(*) = 1 from notifications where kind = 'app_liberado' and user_id = '00000000-0000-0000-0000-000000000093'),
            'A pessoa recebe o aviso de segurança');
select t_ok((select count(*) = 1 from audit_log where entity = 'mfa_resets'), 'A liberação vai para a trilha');
select t_ok(t_errmsg($q$delete from mfa_resets$q$) like 'mfa_resets é só de inclusão%', 'Liberação não é apagada');
select t_ok(not has_function_privilege('anon', 'public.request_access_help()', 'execute')
        and not has_function_privilege('anon', 'public.reset_member_mfa(uuid,text)', 'execute'), 'Anônimo não chama');
