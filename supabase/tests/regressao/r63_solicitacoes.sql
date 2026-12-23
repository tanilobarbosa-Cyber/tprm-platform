-- UX-17b (migração 088): "Não sei" em dados pessoais e aviso a quem pediu quando a solicitação
-- é recusada. Só dados sintéticos.
\set ON_ERROR_STOP 1
insert into business_areas (id, name) values ('63000000-0000-4000-8000-0000000000a1', 'Área r63 Sint');

set role authenticated;
select t_as('0f');
insert into vendor_requests (area_id, vendor_name, service_description, business_need, handles_personal_data)
values ('63000000-0000-4000-8000-0000000000a1', 'Psi Cotações r63', 'Recebe pedidos de cotação sintéticos', 'Menos digitação manual', null),
       ('63000000-0000-4000-8000-0000000000a1', 'Ômega r63', 'Plataforma de cursos sintética', 'Trocar planilhas de controle', false);
select t_ok((select handles_personal_data is null from vendor_requests where vendor_name = 'Psi Cotações r63'),
            'Quem pede pode responder "Não sei" (fica nulo)');

select t_as('0b');
select start_vendor_assessment((select id from vendor_requests where vendor_name = 'Psi Cotações r63')) as v \gset
select t_ok((select t_data_type = 'pessoal' from vendors where id = :'v'),
            'Aceitar uma solicitação com "Não sei" cria o fornecedor com dado pessoal (conservador)');
update vendor_requests set status = 'recusada', decision_note = 'Já temos contrato parecido em vigor'
 where vendor_name = 'Ômega r63';

reset role;
select t_ok((select count(*) = 1 from notifications
              where kind = 'solicitacao_recusada' and user_id = '00000000-0000-0000-0000-00000000000f'
                and body like 'Motivo: Já temos contrato%'
                and link like '/painel/solicitacoes?aba=recusadas&id=%'),
            'Quem pediu recebe o aviso da recusa, com o motivo e o link');
select t_ok((select count(*) = 0 from notifications where kind = 'solicitacao_recusada' and user_id = '00000000-0000-0000-0000-00000000000b'),
            'Quem recusou não recebe o aviso');
