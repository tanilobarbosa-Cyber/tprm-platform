-- Migração 105: transferência com "não sei" e mecanismo (R18), revisão com conteúdo e no dia certo,
-- guarda com prazo, mudança que pede nova triagem, encerramento com motivo e destino (R19) e operação
-- planejada. Itens 19, 22, 26, 28, 30, 34, 43 e 117. Só dados sintéticos.
\set ON_ERROR_STOP 1
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000080','encarregado80@example.com');
insert into profiles(user_id, role, display_name) values ('00000000-0000-0000-0000-000000000080','dpo','Encarregado Sint');
insert into business_areas(name, manager_id) values ('Área r80','00000000-0000-0000-0000-00000000000f');
select id as ar from business_areas where name = 'Área r80' \gset
create function t_ropa(p_extra text default '', p_vals text default '', p_ret text default '5 anos após o contrato', p_seg text default 'Acesso por perfil com MFA') returns text language sql as $$
  select format('insert into processing_activities(code,name,purpose,legal_basis,area_id,data_subjects,data_categories,retention,security_measures%s)
    values (''novo'',''Operação r80'',''Finalidade sintética da operação'',''execucao_contrato'',(select id from business_areas where name=''Área r80''),''{clientes}'',''{contato}'',%L,%L%s)',
    p_extra, p_ret, p_seg, p_vals) $$;
set role authenticated; select t_as('0b');

-- 1. Guarda e segurança (34)
select t_ok(t_errmsg(t_ropa(p_ret => 'Para sempre')) like 'ROPA: a guarda precisa de um fim%', 'Guarda "para sempre" é recusada');
select t_ok(t_errmsg(t_ropa(p_ret => 'prazo indeterminado')) like 'ROPA: a guarda precisa de um fim%', 'Prazo indeterminado também');
select t_ok(t_errmsg(t_ropa(p_ret => 'Enquanto durar o contrato por prazo indeterminado e mais 5 anos')) is null, 'Guarda com fim passa, mesmo citando contrato por prazo indeterminado');
select t_ok(t_errmsg(t_ropa(p_seg => null)) like 'ROPA: descreva as medidas de segurança%', 'Sem medidas de segurança não registra');

-- 2. Transferência internacional (19, 30)
select t_ok(t_errmsg(t_ropa(',international_transfer', ',true')) like 'ROPA: escolha pelo menos um país%', 'Transferência pede o país');
select t_ok(t_errmsg(t_ropa(',international_transfer,transfer_country_codes', ',true,''{ZZ}''')) like 'ROPA: país fora da lista%', 'País inventado é recusado');
select t_ok(t_errmsg(t_ropa(',international_transfer,transfer_country_codes', ',true,''{US}''')) like 'ROPA: informe o mecanismo%', 'Transferência pede o mecanismo legal');
select t_ok(t_errmsg(t_ropa(',international_transfer,transfer_country_codes,transfer_mechanism', ',true,''{US,PT}'',''adequacao''')) like 'ROPA: a decisão de adequação%', 'Adequação não vale para os Estados Unidos');
select t_ok(t_errmsg(t_ropa(',international_transfer,transfer_country_codes,transfer_mechanism', ',true,''{PT,DE}'',''adequacao''')) is null, 'Adequação vale na União Europeia');
insert into processing_activities(code,name,purpose,legal_basis,area_id,data_subjects,data_categories,retention,security_measures,transfer_country_codes,transfer_mechanism)
  values ('novo','Operação principal r80','Finalidade sintética da operação','execucao_contrato',:'ar','{clientes}','{contato}','5 anos após o contrato','Acesso por perfil com MFA','{US}','clausulas_padrao') returning id as op \gset
select t_ok((select international_transfer is null and transfer_country_codes is null and transfer_mechanism is null from processing_activities where id = :'op'), 'Sem resposta fica "não sei", e não "não"');

-- 3. Revisão (28, 34, 117)
select t_ok(t_errmsg(format($$update processing_activities set reviewed_at = '2099-01-01' where id = %L$$, :'op')) like 'ROPA: escreva o que foi conferido%', 'Revisão sem conteúdo não conta');
update processing_activities set reviewed_at = '2099-01-01', review_note = 'Conferidos dados, base legal e guarda' where id = :'op';
select t_ok((select reviewed_at = :'hoje' and reviewed_by = auth.uid() from processing_activities where id = :'op'), 'A data da revisão é o dia de hoje em São Paulo, com autor');
update processing_activities set reviewed_by = null, review_note = null, reviewed_at = null where id = :'op';
select t_ok((select reviewed_by = auth.uid() and review_note like 'Conferidos%' and reviewed_at = :'hoje' from processing_activities where id = :'op'), 'A revisão feita não se apaga');
select t_as('80');
update processing_activities set review_note = 'Segunda revisão no mesmo dia, sem mudança' where id = :'op';
select t_ok((select reviewed_by = auth.uid() and review_note like 'Segunda%' and reviewed_at = :'hoje' from processing_activities where id = :'op'), 'Duas revisões no mesmo dia valem, cada uma com seu autor');
reset role; select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);
select t_ok(t_errmsg(format($$update processing_activities set reviewed_at = %L::date + 1, review_note = 'Conferidos dados e base legal' where id = %L$$, :'hoje', :'op')) like 'ROPA: a data da revisão não pode ficar no futuro%', 'Nem a carga grava revisão no futuro');

-- 4. Mudança importante pede nova triagem (22)
set role authenticated; select t_as('0b');
insert into ripd_screenings(code,activity_id,activity_code,activity_name,area_id,g_large_scale,justification)
  values ('novo',:'op','-','-',:'ar',true,'Atinge todos os clientes da base sintética') returning id as t1 \gset
select t_as('80');
select updated_at as visto from ripd_screenings where id = :'t1' \gset
select conclude_ripd_screening(:'t1','Parecer sintético do Encarregado',4,5,'{"g_large_scale":true,"g_significant_effect":false,"s_new_technology":true,"s_public_monitoring":false,"s_automated_decision":false,"s_sensitive_or_vulnerable":false,"justification":"Atinge toda a base sintética"}',:'visto');
select t_ok((select count(*) = 0 from privacy_indicator_detail('PRIV-02') where item_name = 'Operação principal r80'), 'Com triagem concluída, sai do PRIV-02');
select t_as('0b');
update processing_activities set security_measures = 'Acesso por perfil com MFA e trilha', international_transfer = false where id = :'op';
select t_ok((select material_changed_at is null from processing_activities where id = :'op'), 'Trocar "não sei" por "não" e mudar segurança não pede nova triagem');
update processing_activities set international_transfer = true, transfer_country_codes = '{US}', transfer_mechanism = 'nao_sei', material_changed_at = null where id = :'op';
select t_ok((select material_changed_at is not null and material_change = 'transferência internacional' from processing_activities where id = :'op'), 'Passar a enviar para fora pede nova triagem');
select t_ok((select count(*) = 1 from privacy_indicator_detail('PRIV-02') where item_name = 'Operação principal r80' and note like 'Mudou depois da triagem%'), 'A operação volta ao PRIV-02 com o motivo');
update processing_activities set material_changed_at = null, material_change = null where id = :'op';
select t_ok((select material_changed_at is not null from processing_activities where id = :'op'), 'A marca da mudança não se apaga por fora');
insert into ripd_screenings(code,activity_id,activity_code,activity_name,area_id,g_large_scale,s_new_technology,justification)
  values ('novo',:'op','-','-',:'ar',true,true,'Atinge a base e agora envia para fora') returning id as t2 \gset
select t_as('80');
select updated_at as visto2 from ripd_screenings where id = :'t2' \gset
select conclude_ripd_screening(:'t2','Parecer sintético da nova triagem',null,null,'{"g_large_scale":true,"g_significant_effect":false,"s_new_technology":true,"s_public_monitoring":false,"s_automated_decision":false,"s_sensitive_or_vulnerable":false,"justification":"Atinge toda a base sintética"}',:'visto2');
select t_ok((select count(*) = 0 from privacy_indicator_detail('PRIV-02') where item_name = 'Operação principal r80'), 'A nova triagem resolve');
reset role;
insert into vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, business_owner_id, area_id, privacy_role, created_by) values
 ('Operador r80 Ltda','SaaS','saas','pessoal','nenhum','baixa','baixo','nao','00000000-0000-0000-0000-00000000000f',:'ar','operador','00000000-0000-0000-0000-00000000000b') returning id as v \gset
set role authenticated; select t_as('0b');
insert into processing_activity_vendors(activity_id, vendor_id) values (:'op', :'v');
select t_ok((select material_change = 'fornecedor novo' and material_changed_at > (select concluded_at from ripd_screenings where id = :'t2') from processing_activities where id = :'op'), 'Fornecedor novo também pede nova triagem');
reset role;
select t_ok((select value from _privacy_indicator_values(false) where code = 'PRIV-02') = (select count(*) from processing_activities p where p.status in ('ativa','em_revisao') and not exists (select 1 from ripd_screenings s where s.activity_id = p.id and s.status = 'concluida' and s.concluded_at >= coalesce(p.material_changed_at, '-infinity'))), 'O valor do PRIV-02 acompanha a lista');

-- 5. Encerrar com motivo e destino (26)
set role authenticated; select t_as('0b');
select t_ok(t_errmsg(format($$update processing_activities set status = 'encerrada' where id = %L$$, :'op')) like 'ROPA: escreva o motivo do encerramento%', 'Encerrar pede o motivo');
select t_ok(t_errmsg(format($$update processing_activities set status = 'encerrada', close_reason = 'O serviço sintético acabou' where id = %L$$, :'op')) like 'ROPA: diga o destino dos dados%', 'Encerrar pede o destino dos dados');
select t_ok(t_errmsg(format($$update processing_activities set status = 'encerrada', close_reason = 'O serviço sintético acabou', data_destination = 'guardados' where id = %L$$, :'op')) like 'ROPA: explique%', 'Dado guardado pede a norma e até quando');
select t_ok((select ropa_open_risks(:'op') = 1), 'A tela sabe que há risco aberto');
update processing_activities set status = 'encerrada', close_reason = 'O serviço sintético acabou', data_destination = 'eliminados', closed_open_risks = 0 where id = :'op';
select t_ok((select closed_at is not null and closed_by = auth.uid() and closed_open_risks = 1 from processing_activities where id = :'op'), 'O encerramento guarda autor, data e riscos abertos');
select t_ok(t_errmsg(format($$update processing_activities set name = 'Nome trocado depois' where id = %L$$, :'op')) like 'ROPA: operação encerrada não muda%', 'Encerrada não se edita');
select t_ok(t_errmsg(format($$update processing_activities set status = 'planejada' where id = %L$$, :'op')) like 'ROPA: a operação já começou%', 'Encerrada não volta a planejada');
update processing_activities set status = 'ativa' where id = :'op';
select t_ok((select status = 'ativa' and close_reason is null and closed_at is null and data_destination is null from processing_activities where id = :'op'), 'Reabrir limpa o encerramento, que fica na trilha');
select t_as('0f');
select t_ok(ropa_open_risks(:'op') = 1, 'O gestor da área vê a contagem');
select t_as('10');
select t_ok(ropa_open_risks(:'op') is null, 'Quem não lê a operação não recebe a contagem');

-- 6. Planejada (43)
select t_as('0b');
insert into processing_activities(code,name,purpose,legal_basis,area_id,data_subjects,data_categories,retention,security_measures,status)
  values ('novo','Operação planejada r80','Finalidade sintética da operação','execucao_contrato',:'ar','{clientes}','{contato}','5 anos após o contrato','Acesso por perfil com MFA','planejada') returning id as pl \gset
select t_as('80');
select t_ok((select count(*) = 0 from privacy_indicator_detail('PRIV-07') where item_name = 'Operação planejada r80'), 'Planejada não entra na revisão anual');
select t_as('0b');
update processing_activities set status = 'ativa' where id = :'pl';
select t_ok(t_errmsg(format($$update processing_activities set status = 'planejada' where id = %L$$, :'pl')) like 'ROPA: a operação já começou%', 'Ativa não volta a planejada');
reset role;
select t_ok(not has_function_privilege('anon','public.ropa_open_risks(uuid)','execute'), 'Nada sem login');
