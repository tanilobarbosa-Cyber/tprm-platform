-- C1.4 (migração 056): fórmula da nota. Desconto para Sim sem evidência, piso por domínio crítico,
-- cobertura mínima, estado "inconclusivo" e comparação sem arredondar.
-- U4 (revisão A2; auditoria 3.6): piso por domínio crítico. Caso S17: Tier 1 sem nenhum controle de acesso.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b6 \gset
select t_fill(:'b6','sim','{"TP-IAM-01":"nao","TP-IAM-02":"nao","TP-IAM-03":"nao","TP-IAM-04":"nao","TP-IAM-05":"nao"}'); select t_review(:'b6','comprova');
select t_ok((select verdict from t_sc(:'b6')) = 'vetado', 'S17: Tier 1 com domínio Acesso zerado deve vetar (piso abaixo de 25)');
select t_ok((select s->'domain_floors'->0->>'effect' from (select scorecard_compute(:'b6') s) x) = 'veta', 'S17: o piso aparece na lista com efeito "veta"');

-- Piso entre 25 e 50: Acesso com 2 de 5 em Sim (nota ~38) limita a condicional A, mesmo com média alta.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b7 \gset
select t_fill(:'b7','sim','{"TP-IAM-02":"nao","TP-IAM-03":"nao","TP-IAM-04":"nao"}'); select t_review(:'b7','comprova');
select t_ok((select verdict from t_sc(:'b7')) = 'condicional_a', 'piso: domínio crítico entre 25 e 50 limita a condicional A');

-- S15 (veio da C1.2): quase tudo N/A, bloqueios respondidos Sim. Cobertura abaixo do mínimo = inconclusivo.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b5 \gset
select t_fill(:'b5','na','{"TP-GOV-01":"sim","TP-INC-02":"sim","TP-CRI-02":"sim","TP-PRI-03":"sim"}'); select t_review(:'b5','comprova');
select t_ok((select verdict from t_sc(:'b5')) <> 'aprovado', 'S15: quase tudo N/A não pode aprovar');
select t_ok((select verdict from t_sc(:'b5')) = 'inconclusivo', 'S15: cobertura abaixo do mínimo é inconclusivo');

-- Sem nenhuma resposta pontuável: inconclusivo (antes saía "vetado", conclusão que ninguém tirou).
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b8 \gset
select t_ok((select verdict from t_sc(:'b8')) = 'inconclusivo', 'inconclusivo: nenhuma resposta pontuável');

-- Desconto (antiga 2.6): Sim só declarado vale 50, não 100.
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as b9 \gset
select t_fill(:'b9','sim'); select t_review(:'b9','comprova','{"TP-IAM-01":"so_declara"}');
select t_ok((select (d->>'score')::int from (select jsonb_array_elements(scorecard_compute(:'b9')->'domains') d) x where d->>'domain'='acesso') = 88,
            'desconto: Acesso com TP-IAM-01 só declarado = (5x50 + 16x100)/21 = 88');

-- Sem arredondar: nota exata 98,57. Com a faixa "aprovado" em 99, round() daria 99 e aprovaria.
select t_model_raw($q$update score_verdicts set min_score = 99 where id = 'aprovado'$q$);
select t_ok((select s->>'final_score_exact' from (select scorecard_compute(:'b9') s) x)::numeric = 98.57, 'sem arredondar: nota exata 98,57');
select t_ok((select verdict from t_sc(:'b9')) = 'condicional_b', 'sem arredondar: 98,57 não atinge a faixa de 99');
select t_ok((select final from t_sc(:'b9')) = 98, 'sem arredondar: nota exibida é truncada (98), não 99');
select t_model_raw($q$update score_verdicts set min_score = 86 where id = 'aprovado'$q$);

-- Decisão: avaliação inconclusiva (S15, com os N/A aceitos pelo analista) só aceita vetado.
select t_as('0b');
select review_answer(:'b5', x.position, 'na_aceito', 'parecer sintetico do teste') from assessment_answers x where x.assessment_id = :'b5' and x.answer = 'na';
select review_assessment(:'b5','concluir');
select t_ok((select verdict from t_sc(:'b5')) = 'inconclusivo', 'S15: N/A aceito continua sem pontuar (segue inconclusivo)');
set role authenticated;
select t_as('0b');
select t_ok(t_err(format('select decide_vendor(%L,%L,%L)', :'b5', 'aprovado', 'tentativa de aprovar inconclusivo sintetico')), 'inconclusivo: aprovar é recusado');
select t_ok(t_err(format('select decide_vendor(%L,%L,%L)', :'b5', 'condicional_a', 'tentativa de condicional em inconclusivo')), 'inconclusivo: condicional é recusado');
select t_ok(not t_err(format('select decide_vendor(%L,%L,%L)', :'b5', 'vetado', 'vetado ate completar as respostas sintetico')), 'inconclusivo: vetado é aceito');
reset role;
