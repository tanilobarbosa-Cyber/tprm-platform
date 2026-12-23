-- UX-16b (migração 087): visões salvas da lista de fornecedores. Cada pessoa vê só as suas;
-- a visão guarda só filtros conhecidos. Só dados sintéticos.
\set ON_ERROR_STOP 1
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000093','visitante.visao@centerline-teste.dev');
insert into profiles(user_id, role, display_name, access_expires_at) values
 ('00000000-0000-0000-0000-000000000093','visitante','Visitante Visão Sint',now() + interval '7 days');

set role authenticated;
select t_as('0b');
select save_view('fornecedores', '  Tier 1 de TI ', 'tier=1&critico=1') as v \gset
select t_ok((select name = 'Tier 1 de TI' and query = 'tier=1&critico=1' from saved_views where id = :'v'),
            'Analista salva a visão; o nome perde os espaços das pontas');
select t_ok(t_errmsg($q$select save_view('fornecedores', 'tier 1 de ti', '')$q$) = 'Você já tem uma visão com esse nome',
            'Nome repetido (sem diferenciar maiúsculas) é recusado');
select t_ok(t_errmsg($q$select save_view('fornecedores', 'Sujeira', 'q=<script>')$q$) = 'Filtro inválido para salvar como visão',
            'Filtro com caractere de marcação é recusado');
select t_ok(t_errmsg($q$select save_view('fornecedores', 'Outra chave', 'ids=abc')$q$) = 'Filtro inválido para salvar como visão',
            'Chave que não é filtro da lista é recusada');
select t_ok(t_errmsg($q$select save_view('decisoes', 'Outra tela', '')$q$) = 'Tela sem visões salvas', 'Só a lista de fornecedores tem visões');
select t_ok(t_errmsg($q$select save_view('fornecedores', '', '')$q$) like 'Dê um nome%', 'Nome vazio é recusado');
select t_ok(t_errmsg($q$insert into saved_views(user_id, page, name) values (auth.uid(), 'fornecedores', 'Direto')$q$) like 'permission denied%',
            'Gravar direto na tabela é recusado (só pela função)');
select save_view('fornecedores', 'Visão ' || g, 'tier=' || (1 + g % 3)) from generate_series(1, 19) g;
select t_ok(t_errmsg($q$select save_view('fornecedores', 'A vigésima primeira', '')$q$) like 'Limite de 20 visões%',
            'No máximo 20 visões por pessoa nesta tela');

select t_as('0c');
select t_ok((select count(*) = 0 from saved_views), 'Outra pessoa não vê as visões de ninguém');
select t_ok(t_errmsg(format('select delete_view(%L)', :'v')) = 'Visão não encontrada', 'Outra pessoa não apaga a visão de ninguém');
select t_as('0b', 'aal1');
select t_ok((select count(*) = 0 from saved_views), 'Sem MFA não lê');
select t_ok(t_errmsg($q$select save_view('fornecedores', 'Sem MFA', '')$q$) like 'Entre com MFA%', 'Sem MFA não salva');
select t_as('93');
select t_ok(t_errmsg($q$select save_view('fornecedores', 'Visitante', '')$q$) like 'Conta só de leitura%', 'Visitante não salva');

select t_as('0b');
select delete_view(:'v');
select t_ok((select count(*) = 19 from saved_views), 'A dona apaga a própria visão');
reset role;
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);

select t_ok((select count(*) = 21 from audit_log where entity = 'saved_views'), 'Criar e apagar vão para a trilha');
select t_ok(not has_function_privilege('anon', 'public.save_view(text, text, text)', 'execute'), 'Anônimo não chama save_view');
select t_ok(not has_function_privilege('anon', 'public.delete_view(uuid)', 'execute'), 'Anônimo não chama delete_view');
