-- Etapa 5.0a (migração 072): correções da revisão externa do código (Gemini, 22/12/2026) e da retestagem.
-- Cada bloco falha sem a 072 e passa com ela. Só dados sintéticos.
\set ON_ERROR_STOP 1

-- ======================================================================================================
-- G-03: Tier 3 com N/A de pergunta de entrada não conclui sem o parecer do analista
-- ======================================================================================================
set role authenticated; select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type,t_access_level,t_business_crit,t_volume, integration_answer_analyst, business_owner_id, created_by)
values ('Vend Sens Pouco Ltda','SaaS','saas','sensivel','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
reset role;
select t_ok((select tier from vendors where name = 'Vend Sens Pouco Ltda') = 3, 'G-03: cenário é Tier 3');
select t_mk('Vend Sens Pouco Ltda', 3, array['ISO27001','LGPD']) as a \gset
reset role;
select t_ok(exists (select 1 from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id
                     where a.id = :'a' and i.code = 'TP-PRI-03' and i.gate_question is not null),
            'G-03: TP-PRI-03 com pergunta de entrada no questionário Tier 3');
select t_fill(:'a', 'sim');
update assessment_answers x set answer = 'na', gate_answer = 'nao', na_justification = 'Pergunta de entrada respondida "Não": sint', evidence_note = null
  from assessments a, questionnaire_items i
 where x.assessment_id = :'a' and a.id = x.assessment_id and i.questionnaire_id = a.questionnaire_id and i.position = x.position and i.code = 'TP-PRI-03';
select t_review(:'a', 'comprova');
select position as p from questionnaire_items i join assessments a on a.questionnaire_id = i.questionnaire_id where a.id = :'a' and i.code = 'TP-PRI-03' \gset
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format($q$select review_assessment(%L, 'concluir')$q$, :'a')) like 'Faltam 1 parecer%',
            'G-03: Tier 3 não conclui com o N/A da entrada sem parecer');
select review_answer(:'a', :p, 'na_aceito', null);
select review_assessment(:'a', 'concluir');
reset role;
select t_ok((select status from assessments where id = :'a') = 'concluido', 'G-03: com o parecer, conclui');
select t_ok(not exists (select 1 from findings where assessment_id = :'a' and title like '%recusada%'),
            'G-03: N/A aceito não abre achado de "N/A recusado"');

-- ======================================================================================================
-- G-04: queda do residual em degraus pede CISO ou comitê (linha de base)
-- ======================================================================================================
set role authenticated; select t_as('0b');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id,existing_controls,created_by)
select id,'Vazamento em degraus (sint)','privacidade',5,5,4,5,'00000000-0000-0000-0000-00000000000f','Controle sintético descrito','00000000-0000-0000-0000-00000000000b'
  from vendors where name='Vend Sens Pouco Ltda' returning id as r \gset
reset role;
select t_ok((select residual_baseline from vendor_risks where id = :'r') = 20, 'G-04: linha de base nasce com o residual');
set role authenticated; select t_as('0c');
select t_ok(review_risk(:'r',4,4,null,null,null,'primeiro degrau sintetico') is not null, 'G-04: 20 para 16 aplica direto');
select t_ok(review_risk(:'r',3,3,null,null,null,'segundo degrau sintetico') is null, 'G-04: 16 para 9 vira pedido (queda de 11 desde a base 20)');
reset role;
select t_ok((select residual_score from vendor_risks where id = :'r') = 16, 'G-04: residual não desce sem segunda pessoa');
select id as q from risk_review_requests where risk_id = :'r' and status = 'pendente' \gset
set role authenticated; select t_as('0d');
select approve_risk_review(:'q', true, 'queda conferida pelo CISO sintetico');
reset role;
select t_ok((select row(residual_score::int, residual_baseline::int) = row(9, 9) from vendor_risks where id = :'r'), 'G-04: aprovada, a queda vira a nova linha de base');
set role authenticated; select t_as('0c');
select t_ok(review_risk(:'r',4,2,null,null,null,'degrau pequeno depois da aprovacao') is not null, 'G-04: 9 para 8 depois da aprovação aplica direto (acima do apetite 6)');
-- sobe e desce: o pico vira a base
select t_ok(review_risk(:'r',4,4,null,null,null,'piorou no teste sintetico') is not null, 'G-04: subir aplica direto');
select t_ok(review_risk(:'r',3,3,null,null,null,'voltou ao que era antes') is not null, 'G-04: 16 para 9, um nível e 7 pontos desde o pico, aplica');
select t_ok(review_risk(:'r',2,2,null,null,null,'mais um degrau sintetico') is null, 'G-04: 16 para 4 desde o pico vira pedido');

-- G-04: troca de categoria com residual acima do apetite pede CISO ou comitê
set role authenticated; select t_as('0b');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id,existing_controls,created_by)
select id,'Categoria trocada (sint)','privacidade',5,4,4,4,'00000000-0000-0000-0000-00000000000f','Controle sintético descrito','00000000-0000-0000-0000-00000000000b'
  from vendors where name='Vend Sens Pouco Ltda' returning id as r2 \gset
select t_as('0c');
select t_ok(review_risk(:'r2',4,4,null,null,null,'troca de categoria sintetica',null,null,'continuidade') is null,
            'G-04: trocar a categoria de risco acima do apetite vira pedido');
reset role;
select t_ok((select category from vendor_risks where id = :'r2') = 'privacidade', 'G-04: categoria não muda sem segunda pessoa');

-- G-04: severidade de achado em degraus
reset role;
insert into findings(vendor_id, title, severity, origin) select id, 'Achado sintetico em degraus', 'critico', 'manual' from vendors where name = 'Vend Sens Pouco Ltda'
returning id as f \gset
set role authenticated; select t_as('0b');
update findings set severity = 'alto', severity_reason = 'primeiro degrau sintetico' where id = :'f';
select t_ok(t_err(format($q$update findings set severity = 'medio', severity_reason = 'segundo degrau sintetico' where id = %L$q$, :'f')),
            'G-04: crítico, alto, médio em degraus pede CISO ou comitê');
select t_as('0d');
select decide_finding_exception(:'f', 'medio', false, 'rebaixado pelo CISO sintetico');
select t_as('0b');
update findings set severity = 'baixo', severity_reason = 'um nivel depois da decisao' where id = :'f';
reset role;
select t_ok((select severity = 'baixo' and severity_baseline = 'medio' from findings where id = :'f'),
            'G-04: depois da decisão da alçada, um nível a menos aplica e a base fica na decisão');

-- ======================================================================================================
-- G-01: sem TRUNCATE para os papéis da API; RLS forçado nas tabelas de Privacidade
-- ======================================================================================================
reset role;
select t_ok(not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
                         and (has_table_privilege('authenticated', c.oid, 'TRUNCATE') or has_table_privilege('anon', c.oid, 'TRUNCATE'))),
            'G-01: nenhuma tabela com TRUNCATE para anon ou authenticated');
select t_ok((select bool_and(relforcerowsecurity) from pg_class where oid in ('public.processing_activities'::regclass,
              'public.processing_activity_vendors'::regclass, 'public.ripd_screenings'::regclass)), 'G-01: RLS forçado nas 3 tabelas de Privacidade');
select t_ok(t_err('truncate public.processing_activity_vendors'), 'G-01: TRUNCATE recusado até para o dono');

-- ======================================================================================================
-- G-07: funções internas fora da API; última revisão do modelo só para membro
-- ======================================================================================================
select t_ok(not has_function_privilege('authenticated', 'public.appetite_for(text)', 'execute')
            and not has_function_privilege('authenticated', 'public.is_eligible_owner(uuid)', 'execute'), 'G-07: funções internas fora da API');
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000ff', 'vazio@example.com') on conflict do nothing;
set role authenticated; select t_as('ff');
select t_ok(scorecard_model_last_review() is null, 'G-07: conta sem perfil não lê a data da última revisão');
select t_as('0b');
select t_ok(scorecard_model_last_review() is not null, 'G-07: membro lê a data');

-- ======================================================================================================
-- G-08: mudança de tier nunca adia a reavaliação
-- ======================================================================================================
reset role;
update vendors set next_review_at = current_date - 1 where name = 'Vend Sens Pouco Ltda';
update vendors set t_volume = 'alto', change_reason = 'Volume cresceu (teste G-08)' where name = 'Vend Sens Pouco Ltda';  -- Tier 3 vira Tier 1 (090: com motivo)
select t_ok((select tier from vendors where name = 'Vend Sens Pouco Ltda') = 1, 'G-08: cenário muda o tier');
select t_ok((select next_review_at from vendors where name = 'Vend Sens Pouco Ltda') = current_date - 1,
            'G-08: reavaliação vencida continua vencida depois da mudança de tier');

-- ======================================================================================================
-- G-10: decide_vendor recusa sem MFA logo na entrada
-- ======================================================================================================
set role authenticated; select t_as('0b', 'aal1');
select t_ok(t_errmsg(format($q$select decide_vendor(%L, 'aprovado', 'sem mfa teste sintetico')$q$, :'a')) like 'Somente o analista decide%',
            'G-10: sem MFA, decide_vendor recusa na entrada');

-- ======================================================================================================
-- G-12: trilha grava o id do modelo e da meta
-- ======================================================================================================
reset role;
select code as ic from indicator_targets order by code limit 1 \gset
set role authenticated; select t_as('0a');
select set_indicator_target(:'ic', (select target from indicator_targets where code = :'ic'), (select target_critical from indicator_targets where code = :'ic'), 'teste sintetico da trilha (G-12)');
reset role;
select t_ok((select entity_id from audit_log where entity = 'indicator_targets' order by id desc limit 1) = :'ic',
            'G-12: trilha da meta grava o código como entity_id');

-- ======================================================================================================
-- Retestagem: peso e ativo de controle da biblioteca travam também pelo SQL Editor
-- ======================================================================================================
reset role;
select t_ok(t_errmsg($q$update controls set weight = 1 where code = 'TP-CRI-02'$q$) like 'Modelo do scorecard: mudança direta bloqueada (controls%',
            'Retestagem: dono do banco não muda peso de controle da biblioteca');
select t_ok(t_err($q$update controls set active = false where code = 'TP-INC-02'$q$), 'Retestagem: dono do banco não desativa controle de bloqueio');
select t_model_raw($q$update public.controls set weight = weight where code = 'TP-CRI-02'$q$);
