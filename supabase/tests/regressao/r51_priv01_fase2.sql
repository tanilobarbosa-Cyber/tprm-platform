-- Etapa 3 (migração 074): PRIV-01 fase 2. Referência ao teste de balanceamento (legítimo interesse) e ao
-- registro de coleta e revogação (consentimento) no ROPA; PRIV-01 v2 com meta 0. Só dados sintéticos.
\set ON_ERROR_STOP 1
reset role;
insert into business_areas(id, name) values ('51000000-0000-4000-8000-0000000000a1', 'Marketing Sint') on conflict do nothing;

-- Três operações: legítimo interesse sem teste, consentimento de criança sem registro, obrigação legal
set role authenticated; select t_as('0b');
insert into processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, security_measures, retention, lia_ref)
values ('X', 'Newsletter sintetica', 'Enviar novidades a clientes que já compraram', 'legitimo_interesse',
        '51000000-0000-4000-8000-0000000000a1', '{clientes}', '{identificacao,contato}', 'Acesso por perfil com MFA', '2 anos', '   ')
returning id as li \gset
insert into processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, security_measures, has_children, retention)
values ('X', 'Clube infantil sintetico', 'Cadastro no clube de vantagens infantil', 'consentimento',
        '51000000-0000-4000-8000-0000000000a1', '{criancas}', '{identificacao}', 'Acesso por perfil com MFA', true, '1 ano')
returning id as ct \gset
insert into processing_activities (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, security_measures, retention, lia_ref, consent_evidence)
values ('X', 'Folha sintetica', 'Pagar salários e recolher encargos', 'obrigacao_legal',
        '51000000-0000-4000-8000-0000000000a1', '{colaboradores}', '{identificacao,financeiro}', 'Acesso por perfil com MFA', '5 anos', 'LIA-X', 'qualquer')
returning id as ob \gset
reset role;

select t_ok((select lia_ref is null from processing_activities where id = :'li'), 'Referência em branco vira vazio');
select t_ok((select lia_ref is null and consent_evidence is null from processing_activities where id = :'ob'),
            'Referência da base errada não fica gravada (obrigação legal não guarda LIA nem consentimento)');

-- v2: 2 de 2 sem prova (100%); recorte crítico = a de criança
select t_ok((select row(value, denominator, critical_value) = row(2::numeric, 2::numeric, 1::numeric)
               from _privacy_indicator_values(false) where code = 'PRIV-01'), 'PRIV-01 v2: 2 sem prova de 2, 1 no recorte crítico');
select t_ok((select unit = 'percentual' and direction = 'max' and target = 0 and formula_version = 2
               from indicator_targets where code = 'PRIV-01'), 'PRIV-01 v2: percentual, meta 0, fórmula 2');

-- Analista registra as referências pela API (RLS da 036)
set role authenticated; select t_as('0b');
update processing_activities set lia_ref = 'LIA-2026-007 v1, aprovado pelo Encarregado em 10/12/2026' where id = :'li';
select t_ok((select count(*) from privacy_indicator_detail('PRIV-01')) = 1, 'Detalhe lista só o que falta');
update processing_activities set consent_evidence = 'Formulário do clube com caixa de aceite do responsável; revogação no app em Conta > Privacidade' where id = :'ct';
select t_ok((select count(*) from privacy_indicator_detail('PRIV-01')) = 0, 'Com as duas referências, o detalhe fica vazio');
select t_ok(t_err(format($q$update processing_activities set lia_ref = repeat('x', 201) where id = %L$q$, :'li')), 'Referência longa demais recusada');
reset role;
select t_ok((select value = 0 and denominator = 2 from _privacy_indicator_values(false) where code = 'PRIV-01'), 'PRIV-01 v2: 0 sem prova');

-- Trocar a base apaga a referência da base antiga (não fica LIA numa operação de consentimento)
set role authenticated; select t_as('0b');
update processing_activities set legal_basis = 'consentimento' where id = :'li';
reset role;
select t_ok((select lia_ref is null from processing_activities where id = :'li'), 'Trocar a base limpa a referência antiga');
select t_ok((select value = 1 from _privacy_indicator_values(false) where code = 'PRIV-01'), 'E a operação volta a contar como sem prova');
select t_ok((select count(*) from audit_log where entity = 'processing_activities' and after ? 'lia_ref') >= 1, 'Referência fica na trilha');
