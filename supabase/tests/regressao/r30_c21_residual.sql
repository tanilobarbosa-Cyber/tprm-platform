-- U6 (revisão A4; auditoria 3.7): residual, inerente e categoria só mudam por revisão formal. Casos R02 e R03.
-- C2.1 (migração 058): UPDATE direto só nas colunas de dono; queda grande pede CISO ou comitê.
\set ON_ERROR_STOP 1
set role authenticated; select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type,t_access_level,t_business_crit,t_volume, integration_answer_analyst, business_owner_id, created_by)
values ('Vend Sensivel Ltda','SaaS','saas','sensivel','nenhum','baixa','alto','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id,existing_controls,created_by)
select id,'Vazamento de dado sensivel (sint)','privacidade',5,5,5,4,'00000000-0000-0000-0000-00000000000f','Controle sintético descrito','00000000-0000-0000-0000-00000000000b' from vendors where name='Vend Sensivel Ltda'
returning id as r \gset

-- R02: nada de UPDATE direto na avaliação do risco
select t_as('0c');
select t_ok(t_err(format($q$update vendor_risks set residual_likelihood=1, residual_impact=1, category='continuidade' where id=%L$q$, :'r')),
            'R02: analista não baixa residual nem troca categoria por UPDATE direto');
select t_ok(t_err(format($q$update vendor_risks set likelihood=1 where id=%L$q$, :'r')), 'R02: inerente não muda por UPDATE direto');
select t_ok(t_err(format($q$update vendor_risks set response='evitar' where id=%L$q$, :'r')), 'R02: resposta não muda por UPDATE direto');

-- Positivo: queda pequena (crítico 20 > alto 16, um nível, 4 pontos) vale direto
select t_ok(review_risk(:'r',4,4,null,null,null,'controle de DLP implantado e testado') is not null, 'C21: queda pequena aplica direto');
select t_ok((select residual_score from vendor_risks where id=:'r') = 16, 'C21: residual passa a 16');
select t_ok((select last_reviewed_by from vendor_risks where id=:'r') = '00000000-0000-0000-0000-00000000000c', 'C21: revisão registra quem revisou');

-- R03: queda grande (alto 16 > baixo 4) vira pedido pendente e nada muda
select t_ok(review_risk(:'r',2,2,null,null,null,'fornecedor diz que corrigiu tudo') is null, 'R03: queda grande devolve pendente');
select t_ok((select residual_score from vendor_risks where id=:'r') = 16, 'R03: residual não muda sem segunda pessoa');
select t_ok((select count(*) from risk_review_requests where risk_id=:'r' and status='pendente') = 1, 'R03: pedido pendente registrado');
select t_ok(t_err(format($q$select review_risk(%L,1,1,null,null,null,'segundo pedido enquanto pendente')$q$, :'r')), 'R03: um pedido pendente por risco');
select t_ok(t_err(format($q$select review_risk(%L,4,4,null,null,null,'quero aceitar o risco agora',null,null,null,'aceitar')$q$, :'r')), 'C21: revisão não troca a resposta para aceitar');
select t_ok(t_err(format($q$select review_risk(%L,5,5,null,null,null,'residual maior que inerente',4,4)$q$, :'r')), 'C21: residual não passa do inerente');
select id as q from risk_review_requests where risk_id=:'r' and status='pendente' \gset
select t_ok(t_err(format($q$update risk_review_requests set status='aprovada' where id=%L$q$, :'q')), 'R03: pedido não é aprovado por UPDATE direto');

-- Quem pode aprovar
select t_as('0b');
select t_ok(t_err(format($q$select approve_risk_review(%L,true,'analista tentando aprovar')$q$, :'q')), 'R03: analista não aprova queda grande');
select t_as('0d','aal1');
select t_ok(t_err(format($q$select approve_risk_review(%L,true,'ciso sem mfa aprovando')$q$, :'q')), 'R03: CISO sem MFA não aprova');
select t_as('0d');
select t_ok(t_err(format($q$select approve_risk_review(%L,true,'curta')$q$, :'q')), 'R03: aprovação exige justificativa');
select approve_risk_review(:'q', true, 'evidencia de DLP conferida pelo CISO');
select t_ok((select residual_score from vendor_risks where id=:'r') = 4, 'R03: aprovado pelo CISO, residual passa a 4');
select t_ok((select last_reviewed_by from vendor_risks where id=:'r') = '00000000-0000-0000-0000-00000000000c', 'R03: revisão fica no nome de quem pediu');
select t_ok((select decided_by from risk_review_requests where id=:'q') = '00000000-0000-0000-0000-00000000000d', 'R03: aprovação registra quem aprovou');
select t_ok(t_err(format($q$select approve_risk_review(%L,true,'aprovando de novo o mesmo')$q$, :'q')), 'R03: pedido decidido não é decidido de novo');

-- Queda grande do inerente (crítico 25 > médio 9), recusada pelo comitê: nada muda
select t_as('0c');
select t_ok(review_risk(:'r',2,2,null,null,null,'reclassificar impacto do vazamento',3,3) is null, 'R03: queda grande do inerente também vira pedido');
select id as q2 from risk_review_requests where risk_id=:'r' and status='pendente' \gset
select t_as('0e');
select approve_risk_review(:'q2', false, 'impacto segue alto: dado sensivel em volume');
select t_ok((select inherent_score from vendor_risks where id=:'r') = 25, 'R03: recusado pelo comitê, inerente não muda');
select t_ok((select status from risk_review_requests where id=:'q2') = 'recusada', 'R03: pedido fica recusado');

-- Escopo e trilha
select t_as('10');
select t_ok((select count(*) from risk_review_requests) = 0, 'C21: dono de outra área não vê pedidos fora do escopo');

-- Troca de dono segue por UPDATE direto (regra própria, com justificativa)
select t_as('0b');
update vendor_risks set risk_owner_id='00000000-0000-0000-0000-000000000010', owner_change_reason='dono passa para outra pessoa no teste sintetico' where id=:'r';
select t_ok((select risk_owner_id from vendor_risks where id=:'r') = '00000000-0000-0000-0000-000000000010', 'C21: troca de dono continua por UPDATE');
reset role;
select t_ok((select count(*) from audit_log where entity = 'risk_review_requests') >= 4, 'C21: pedidos e decisões ficam na trilha');
