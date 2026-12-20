-- pendente: C0.2
-- U8 (revisão A6): funções security definer não podem passar por cima do escopo por área.
-- Casos P01, P02 e t09: o dono de risco sem área (dono2) não vê fornecedores nas tabelas, mas lia o scorecard.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim','{"TP-INC-02":"nao"}'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated;
select t_as('10');
select t_ok((select count(*) from vendors) = 0, 'P01: dono sem área não vê fornecedores na tabela (controle)');
select t_ok(t_err(format('select vendor_scorecard(%L)', :'a')) or (select vendor_scorecard(:'a')) is null,
            'P02: dono sem área não pode ler o scorecard de fornecedor fora do escopo');
select t_ok(t_err(format('select count(*) from mandatory_status(%L)', :'a')) or (select count(*) from mandatory_status(:'a')) = 0,
            'P03: mandatory_status respeita o escopo');
select t_ok(t_err('select count(*) from mandatory_gaps()') or (select count(*) from mandatory_gaps()) = 0,
            'P03: mandatory_gaps só lista fornecedores do escopo');
