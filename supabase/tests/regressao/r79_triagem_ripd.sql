-- Migração 104: a triagem de RIPD grava o que está na tela, pode voltar com perguntas, marca a que foi
-- substituída, não abre o mesmo risco duas vezes e guarda quem preencheu (R12; itens 21, 25, 44, 47 e 65).
-- Só dados sintéticos.
\set ON_ERROR_STOP 1
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000079','encarregado@example.com');
insert into profiles(user_id, role, display_name) values ('00000000-0000-0000-0000-000000000079','dpo','Encarregado Sint');
insert into business_areas(name, manager_id) values ('Área r79','00000000-0000-0000-0000-00000000000f');
select id as ar from business_areas where name = 'Área r79' \gset
set role authenticated; select t_as('0b');
insert into processing_activities(code,name,purpose,legal_basis,area_id,data_subjects,data_categories,retention,security_measures)
  values ('novo','Operação r79','Finalidade sintética da operação','execucao_contrato',:'ar','{colaboradores}','{identificacao}','5 anos','Acesso por perfil com MFA') returning id as op \gset
insert into ripd_screenings(code,activity_id,activity_code,activity_name,area_id,g_large_scale,justification)
  values ('novo',:'op','-','-',:'ar',true,'Atinge todos os colaboradores da base sintética') returning id as t1 \gset
select t_ok((select filled_by = auth.uid() and created_by = auth.uid() from ripd_screenings where id = :'t1'), 'A triagem guarda quem preencheu');
\set alto '{"g_large_scale":true,"g_significant_effect":false,"s_new_technology":true,"s_public_monitoring":false,"s_automated_decision":false,"s_sensitive_or_vulnerable":false,"justification":"Atinge toda a base sintética e usa tecnologia nova"}'
\set baixo '{"g_large_scale":true,"g_significant_effect":false,"s_new_technology":false,"s_public_monitoring":false,"s_automated_decision":false,"s_sensitive_or_vulnerable":false,"justification":"Atinge toda a base sintética, sem tecnologia nova"}'

-- 1. Devolver com perguntas (44)
select t_ok(t_errmsg(format($$select return_ripd_screening(%L,'Quantas pessoas são atingidas por mês?')$$, :'t1')) like 'RIPD: só o Encarregado%', 'O analista não devolve');
select t_as('79','aal1');
select t_ok(t_errmsg(format($$select return_ripd_screening(%L,'Quantas pessoas são atingidas por mês?')$$, :'t1')) like 'RIPD: só o Encarregado%', 'Sem segundo fator não devolve');
select t_as('79');
select t_ok(t_errmsg(format($$select return_ripd_screening(%L,'aaaaaaaaaaaaa')$$, :'t1')) like 'RIPD: escreva o que falta%', 'A pergunta é escrita de verdade');
select return_ripd_screening(:'t1','Quantas pessoas são atingidas por mês?');
select t_ok((select status = 'rascunho' and returned_by = auth.uid() and answered_at is null from ripd_screenings where id = :'t1'), 'Devolvida continua rascunho');
select t_ok(t_errmsg(format($$select return_ripd_screening(%L,'Outra pergunta sintética aqui')$$, :'t1')) like 'RIPD: esta triagem já foi devolvida%', 'Não devolve duas vezes sem resposta');
reset role;
select t_ok((select count(*) = 1 from notifications where ref_id = :'t1' and kind = 'ripd_devolvida' and user_id = '00000000-0000-0000-0000-00000000000b'), 'Quem preencheu recebe a pergunta');
set role authenticated; select t_as('0b');
update ripd_screenings set return_questions = 'pergunta trocada por fora', returned_by = null, returned_at = null, filled_by = null, superseded_by = id, condition = 'Condição por fora da função', condition_due = :'hoje' where id = :'t1';
select t_ok((select return_questions = 'Quantas pessoas são atingidas por mês?' and returned_by is not null and filled_by = auth.uid() and superseded_by is null and condition is null from ripd_screenings where id = :'t1'), 'Campos do fluxo não mudam por UPDATE');
select t_ok(t_errmsg(format($$update ripd_screenings set return_answer = 'ok' where id = %L$$, :'t1')) like 'RIPD: escreva a resposta%', 'A resposta é escrita de verdade');
update ripd_screenings set return_answer = 'Cerca de duas mil pessoas por mês' where id = :'t1';
select t_ok((select answered_at is not null and answered_by = auth.uid() from ripd_screenings where id = :'t1'), 'A resposta fica com autor e data');
update ripd_screenings set return_answer = 'Resposta trocada depois do envio' where id = :'t1';
select t_ok((select return_answer like 'Cerca de%' from ripd_screenings where id = :'t1'), 'Resposta enviada não muda');
reset role;
select t_ok((select count(*) = 1 from notifications where ref_id = :'t1' and kind = 'ripd_respondida' and user_id = '00000000-0000-0000-0000-000000000079'), 'O Encarregado recebe a resposta');
select t_ok((select count(*) = 0 from notifications where ref_id = :'t1' and kind = 'ripd_devolvida' and read_at is null), 'O aviso da devolução fecha');

-- 2. Conclui com o que está na tela, e não com o rascunho antigo (21)
set role authenticated; select t_as('79');
select updated_at as visto from ripd_screenings where id = :'t1' \gset
select t_ok((select result = 'sem_alto_risco' from ripd_screenings where id = :'t1'), 'O rascunho salvo não é alto risco');
select t_ok(t_errmsg(format($$select conclude_ripd_screening(%L,'Parecer sintético do Encarregado',4,4,null,%L)$$, :'t1', :'visto')) like 'RIPD: faltam os critérios%', 'Sem os critérios da tela não conclui');
select t_ok(t_errmsg(format($$select conclude_ripd_screening(%L,'Parecer sintético do Encarregado',4,4,%L,%L)$$, :'t1', '{"g_large_scale":true}', :'visto')) like 'RIPD: faltam os critérios%', 'Nem com critérios pela metade');
select t_ok(t_errmsg(format($$select conclude_ripd_screening(%L,'Parecer sintético do Encarregado',4,4,%L,%L)$$, :'t1', :'alto', '2020-01-01')) like 'RIPD: a triagem mudou%', 'Triagem mudada por outra pessoa pede recarregar');
select t_ok(t_errmsg(format($$select conclude_ripd_screening(%L,'Parecer sintético do Encarregado',null,null,%L,%L)$$, :'t1', :'alto', :'visto')) like 'RIPD: informe probabilidade%', 'Alto risco na tela pede probabilidade e impacto');
select t_ok(t_errmsg(format($$select conclude_ripd_screening(%L,'Parecer sintético do Encarregado',4,4,%L,%L,'Fazer o RIPD antes de iniciar',%L::date - 1)$$, :'t1', :'alto', :'visto', :'hoje')) like 'RIPD: a condição%', 'Condição com prazo no passado é recusada');
select t_ok(t_errmsg(format($$select conclude_ripd_screening(%L,'Parecer sintético do Encarregado',4,4,%L,%L,'Fazer o RIPD antes de iniciar')$$, :'t1', :'alto', :'visto')) like 'RIPD: a condição%', 'Condição sem prazo é recusada');
select conclude_ripd_screening(:'t1','Parecer sintético do Encarregado',4,4,:'alto',:'visto','Fazer o RIPD antes de iniciar',:'hoje'::date + 30) as c1 \gset
select t_ok((select result = 'alto_risco' and status = 'concluida' and risk_id is not null and s_new_technology and condition_due = :'hoje'::date + 30 from ripd_screenings where id = :'t1'), 'Fica gravado o resultado da tela, com o risco e a condição');
select t_ok((:'c1'::jsonb->>'linked')::boolean = false, 'O primeiro alto risco abre um risco novo');
-- 25: o Encarregado mudou os critérios, então ele também preencheu
select t_ok((select filled_by = concluded_by and created_by <> concluded_by from ripd_screenings where id = :'t1'), 'Dá para ver que a mesma pessoa preencheu e concluiu');

-- 3. Segunda triagem: liga ao risco aberto e substitui a anterior (47, 65)
select t_as('0b');
insert into ripd_screenings(code,activity_id,activity_code,activity_name,area_id,g_large_scale,s_new_technology,justification)
  values ('novo',:'op','-','-',:'ar',true,true,'Atinge toda a base sintética e usa tecnologia nova') returning id as t2 \gset
select t_as('79');
select t_ok((select superseded_by is null from ripd_screenings where id = :'t1'), 'Rascunho novo ainda não substitui a concluída');
select updated_at as visto2 from ripd_screenings where id = :'t2' \gset
select conclude_ripd_screening(:'t2','Parecer sintético da segunda triagem',null,null,:'alto',:'visto2') as c2 \gset
select t_ok((:'c2'::jsonb->>'linked')::boolean and (select a.risk_id = b.risk_id from ripd_screenings a, ripd_screenings b where a.id = :'t1' and b.id = :'t2'), 'A segunda triagem usa o risco que já está aberto');
select t_ok((select superseded_by = :'t2' from ripd_screenings where id = :'t1') and (select superseded_by is null from ripd_screenings where id = :'t2'), 'A anterior diz qual triagem vale');
reset role;
select t_ok((select count(*) = 1 from vendor_risks where title like '%Operação r79%'), 'Só um risco para a operação');
set role authenticated; select t_as('79');
select t_ok((select count(*) = 1 from privacy_indicator_detail('PRIV-03') where item_name like '%Operação r79%'), 'O risco conta uma vez no PRIV-03');
reset role;
select t_ok((select denominator = 1 from _privacy_indicator_values(false) where code = 'PRIV-03'), 'O valor do PRIV-03 acompanha o detalhe');
select t_ok(t_errmsg(format($$update ripd_screenings set dpo_opinion = 'Parecer trocado depois de concluir' where id = %L$$, :'t1')) like 'RIPD: triagem concluída não muda%', 'Concluída segue sem mudar');

-- 4. Quem preencheu não devolve para si, e terceira triagem sem alto risco
set role authenticated; select t_as('79');
insert into ripd_screenings(code,activity_id,activity_code,activity_name,area_id,g_large_scale,justification)
  values ('novo',:'op','-','-',:'ar',true,'Triagem sintética feita pelo Encarregado') returning id as t3 \gset
select t_ok(t_errmsg(format($$select return_ripd_screening(%L,'Quantas pessoas são atingidas por mês?')$$, :'t3')) like 'RIPD: foi você que preencheu%', 'Não devolve para si');
select updated_at as visto3 from ripd_screenings where id = :'t3' \gset
select conclude_ripd_screening(:'t3','Parecer sintético: a tecnologia nova saiu',null,null,:'baixo',:'visto3');
select t_ok((select superseded_by = :'t3' from ripd_screenings where id = :'t2') and (select superseded_by = :'t2' from ripd_screenings where id = :'t1'), 'A cadeia de triagens fica em ordem');
reset role;
select t_ok((select status <> 'encerrado' from vendor_risks where id = (select risk_id from ripd_screenings where id = :'t1')), 'O risco aberto não some quando o resultado muda');
select t_ok(not has_function_privilege('anon','public.return_ripd_screening(uuid,text)','execute'), 'Nada sem login');
