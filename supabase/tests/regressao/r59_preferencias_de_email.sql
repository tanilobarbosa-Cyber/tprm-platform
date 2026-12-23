-- UX-15b (migração 084): cada pessoa escolhe quais avisos também chegam por e-mail. O sino continua com tudo.
-- Só dados sintéticos.
\set ON_ERROR_STOP 1
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000091','pessoa.sint@centerline-teste.dev'),
 ('00000000-0000-0000-0000-000000000092','visitante.sint@centerline-teste.dev');
insert into profiles(user_id, role, display_name, access_expires_at) values
 ('00000000-0000-0000-0000-000000000091','analyst','Pessoa Sint',null),
 ('00000000-0000-0000-0000-000000000092','visitante','Visitante Sint',now() + interval '7 days');

set role authenticated;
select t_as('91');
select set_email_preferences(array['aprovacao_pendente','aprovacao_pendente']);
select t_ok((select off_kinds = '{aprovacao_pendente}' from email_preferences), 'Pessoa lê a própria preferência, sem repetição');
select t_ok(t_errmsg($q$select set_email_preferences(array['questionario_enviado'])$q$) = 'Tipo de aviso desconhecido',
            'Tipo que não é aviso da equipe é recusado');
select t_ok(t_errmsg($q$insert into email_preferences(user_id) values (auth.uid())$q$) like 'permission denied%',
            'Gravar direto na tabela é recusado (só pela função)');
select t_as('91', 'aal1');
select t_ok(t_errmsg($q$select set_email_preferences('{}')$q$) like 'Entre com MFA%', 'Sem MFA não muda');
select t_as('0b');
select t_ok((select count(*) = 0 from email_preferences), 'Outra pessoa não lê a preferência de ninguém');
select t_as('92');
select t_ok(t_errmsg($q$select set_email_preferences('{}')$q$) like 'Conta só de leitura%', 'Visitante não muda');
reset role;
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);

select t_ok((select count(*) = 1 from audit_log where entity = 'email_preferences'), 'A mudança vai para a trilha');

-- Fila de e-mail: o tipo desligado não sai por e-mail, mas o aviso continua no sino.
insert into notifications(user_id, kind, title) values
 ('00000000-0000-0000-0000-000000000091','aprovacao_pendente','Aprovação sintética'),
 ('00000000-0000-0000-0000-000000000091','questionario_respondido','Resposta sintética');
select rotate_outbox_key() as k \gset
select t_ok((select array_agg(kind) = '{questionario_respondido}' from claim_email_outbox(:'k', 10)),
            'Só o tipo ligado é entregue para envio');
select t_ok((select email_status = 'ignorado' and read_at is null from notifications where kind = 'aprovacao_pendente'
               and user_id = '00000000-0000-0000-0000-000000000091'),
            'O desligado fica como ignorado no e-mail e continua no sino, sem lido');

set role authenticated;
select t_as('91');
select set_email_preferences('{}');
reset role;
select t_ok((select off_kinds = '{}' from email_preferences where user_id = '00000000-0000-0000-0000-000000000091'),
            'Religar todos volta a lista vazia');
select t_ok(not has_function_privilege('anon', 'public.set_email_preferences(text[])', 'execute'), 'Anônimo não chama');
