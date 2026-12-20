-- U8 (revisão A6), corrigido na C0.2 (migração 050): funções security definer respeitam o escopo por área.
-- Casos P01, P02 e P03: o dono de risco sem área (dono2) não vê fornecedores nas tabelas e também não lê
-- scorecard, controles obrigatórios, lacunas nem cobertura/itens do questionário desse fornecedor.
-- Positivos: o dono do negócio (dono) e o analista seguem vendo; questionário genérico segue para todos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select questionnaire_id as q from assessments where id = :'a' \gset
select t_fill(:'a','sim','{"TP-INC-02":"nao"}'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
-- Questionário genérico (sem fornecedor), para o caso positivo P05.
select t_as('0b');
select create_questionnaire('Q generico sint', (select array_agg(id) from frameworks where code = 'ISO27001'), 2, null, null) as qg \gset
set role authenticated;

-- Negativos: dono sem área.
select t_as('10');
select t_ok((select count(*) from vendors) = 0, 'P01: dono sem área não vê fornecedores na tabela (controle)');
select t_ok(t_err(format('select vendor_scorecard(%L)', :'a')) or (select vendor_scorecard(:'a')) is null,
            'P02: dono sem área não pode ler o scorecard de fornecedor fora do escopo');
select t_ok(t_err(format('select count(*) from mandatory_status(%L)', :'a')) or (select count(*) from mandatory_status(:'a')) = 0,
            'P03: mandatory_status respeita o escopo');
select t_ok(t_err('select count(*) from mandatory_gaps()') or (select count(*) from mandatory_gaps()) = 0,
            'P03: mandatory_gaps só lista fornecedores do escopo');
-- Obs.: sem decisão vigente aqui, mandatory_gaps vem vazio também para a equipe; o escopo dela é coberto
-- pelo teste de catálogo (r11) e pela leitura do código. Caso com lacuna real entra na C2.2.
select t_ok((select count(*) from questionnaire_coverage(:'q')) = 0, 'P04: cobertura do questionário do fornecedor fora do escopo');
select t_ok((select count(*) from questionnaires where id = :'q') = 0, 'P04: questionário do fornecedor fora do escopo na tabela');
select t_ok((select count(*) from questionnaire_items where questionnaire_id = :'q') = 0, 'P04: itens do questionário fora do escopo');
-- Positivo: questionário genérico (sem fornecedor) continua visível para qualquer membro.
select t_ok((select count(*) from questionnaires where id = :'qg') = 1, 'P05: questionário genérico segue visível ao dono sem área');
select t_ok((select count(*) from questionnaire_coverage(:'qg')) > 0, 'P05: cobertura do questionário genérico segue visível');

-- Positivos: dono do negócio do fornecedor e analista.
select t_as('0f');
select t_ok((select vendor_scorecard(:'a')) is not null, 'P06: dono do negócio lê o scorecard do próprio fornecedor');
select t_ok((select count(*) from questionnaire_coverage(:'q')) > 0, 'P06: dono do negócio vê a cobertura do questionário');
select t_ok((select count(*) from questionnaire_items where questionnaire_id = :'q') > 0, 'P06: dono do negócio vê os itens');
select t_as('0b');
select t_ok((select vendor_scorecard(:'a')) is not null, 'P07: analista lê o scorecard');
select t_ok((select count(*) from questionnaires where id = :'q') = 1, 'P07: analista vê o questionário do fornecedor');
