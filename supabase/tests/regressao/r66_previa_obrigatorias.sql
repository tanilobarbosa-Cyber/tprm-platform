-- UX-17f2 (migração 091): a prévia do Montar mostra as obrigatórias da empresa e os bloqueios do tier,
-- e o total da tela é igual ao que create_questionnaire grava. Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_as('0b');  -- preview_questionnaire só responde a membro
-- Uma obrigatória aprovada fora das normas escolhidas (CIS), para qualquer tier e tipo.
insert into mandatory_controls (control_id, effect, rationale, status, proposed_by, decided_by, decided_at)
select c.id, 'eliminatorio', 'Obrigatória sintética do teste r66', 'aprovado',
       '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', now()
  from controls c
 where c.active and not exists (select 1 from preview_questionnaire(array(select id from frameworks where code = 'CIS'), null, null) q where q.control_id = c.id)
 order by c.code limit 1;
select t_as('0b');
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, created_by) values
 ('Vend Previa Ltda','SaaS','saas','sensivel','logico','alta','alto','sim','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b');
set role authenticated;
select t_as('0b');
create temp table x as
  select (select id from vendors where name = 'Vend Previa Ltda') as v, array(select id from frameworks where code = 'CIS') as fw;
select t_ok((select count(*) >= 1 from x, preview_questionnaire_extras(x.fw, 1, 'saas', x.v) e where e.kind = 'obrigatoria' and not e.in_frameworks),
            'A obrigatória fora das normas aparece na prévia');
select t_ok((select count(*) >= 1 from x, preview_questionnaire_extras(x.fw, 1, 'saas', x.v) e where e.kind = 'bloqueio'),
            'Bloqueio do Tier 1 fora das normas aparece na prévia');
create temp table tot as
  select (select count(*) from x, preview_questionnaire(x.fw, 1, 'saas'))
       + (select count(*) from x, preview_questionnaire_extras(x.fw, 1, 'saas', x.v) e where not e.in_frameworks) as previa,
         create_questionnaire('Teste r66', (select fw from x), 1, 'saas', (select v from x), null) as q;
select t_ok((select previa = (select count(*) from questionnaire_items i where i.questionnaire_id = tot.q) from tot),
            'O total da prévia é igual ao que o banco gravou');
select t_as('0e');
select t_ok((select count(*) from preview_questionnaire_extras(array(select id from frameworks where code = 'CIS'), 1, 'saas', null)) >= 0,
            'Qualquer membro pode ver a prévia sem fornecedor');
reset role;
select t_ok(not has_function_privilege('anon', 'public.preview_questionnaire_extras(uuid[],integer,text,uuid)', 'execute'), 'Visitante anônimo não chama a prévia');
