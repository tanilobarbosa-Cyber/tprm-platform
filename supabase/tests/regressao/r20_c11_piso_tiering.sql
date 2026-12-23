-- U15 (revisão M5; auditoria 2.3), corrigido na C1.1 (migração 052): dado sensível em volume médio ou alto,
-- ou acesso lógico, é Tier 1. Avaliação feita com questionário de tier menos exigente fica desatualizada.
\set ON_ERROR_STOP 1
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type,t_access_level,t_business_crit,t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Sensivel Ltda','SaaS','saas','sensivel','nenhum','baixa','alto','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b'),
 ('Vend Priv Ltda','SaaS','saas','sensivel','logico','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b'),
 ('Vend Logico Ltda','SaaS','saas','nenhum','logico','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b'),
 ('Vend Sens Pouco Ltda','SaaS','saas','sensivel','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b'),
 ('Vend Comum Ltda','SaaS','saas','pessoal','dados','media','medio','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
select t_ok((select tier from vendors where name='Vend Sensivel Ltda') = 1, 'T01: dado sensível em volume alto deve ser Tier 1');
select t_ok((select tier from vendors where name='Vend Priv Ltda') = 1, 'T01b: dado sensível com acesso lógico deve ser Tier 1');
select t_ok((select tier from vendors where name='Vend Logico Ltda') = 1, 'T01c: acesso lógico a sistemas internos é Tier 1');
-- Positivos: o piso não mexe em quem não se encaixa nele.
select t_ok((select tier from vendors where name='Vend Sens Pouco Ltda') = 3, 'T01d: sensível em volume baixo e sem acesso segue pela soma (4 pontos, Tier 3)');
select t_ok((select tier from vendors where name='Vend Comum Ltda') = 2, 'T01e: dado comum com acesso a dados segue pela soma (7 pontos, Tier 2)');
select t_ok((select tier_score from vendors where name='Vend Sensivel Ltda') = 6, 'T01f: a soma de pontos continua gravada');

-- Avaliação desatualizada: questionário Tier 2, depois o fornecedor sobe para Tier 1.
select t_mk('Vend Comum Ltda',2,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated;
select t_as('0b');
select t_ok((select (vendor_scorecard(:'a')->'tiering'->>'outdated')::boolean) = false, 'T05: avaliação do tier certo não está desatualizada');
select t_ok((select vendor_scorecard(:'a')->'config'->>'rule_version') = scorecard_rule_version() and scorecard_rule_version() >= 'I3-v2.1', 'T05: scorecard mostra a versão da regra (I3-v2.1 ou posterior)');
update vendors set t_access_level = 'logico', change_reason = 'Passou a acessar nossos sistemas (teste)' where name = 'Vend Comum Ltda';  -- 090: mudança de tier pede motivo
select t_ok((select tier from vendors where name='Vend Comum Ltda') = 1, 'T05: acesso lógico sobe o fornecedor para Tier 1');
select t_ok((select (vendor_scorecard(:'a')->'tiering'->>'outdated')::boolean), 'T05: avaliação do Tier 2 fica desatualizada');
select t_ok(t_err(format('select decide_vendor(%L,%L,%L)', :'a', 'aprovado', 'aprovando avaliacao desatualizada no teste')), 'T05: não aprova com avaliação desatualizada');
select t_ok(not t_err(format('select decide_vendor(%L,%L,%L)', :'a', 'vetado', 'vetando avaliacao desatualizada no teste')), 'T05: vetado segue possível');
