-- UX-1 (migração 075): salvar sem mudar nada não grava linha na trilha nem mexe em updated_at;
-- mudança real continua gravada. Só dados sintéticos.
\set ON_ERROR_STOP 1
reset role;
set role authenticated; select t_as('0b');
insert into vendors(name, service_category, business_owner_id) values ('Forn Trilha Sint', 'Servico sintetico', '00000000-0000-0000-0000-00000000000f') returning id as v \gset
reset role;
select updated_at as u0, (select count(*) from audit_log where entity = 'vendors' and entity_id = :'v') as n0
from vendors where id = :'v' \gset

-- Mesmo valor: nada muda na trilha nem no updated_at
set role authenticated; select t_as('0b');
update vendors set name = 'Forn Trilha Sint', service_category = 'Servico sintetico' where id = :'v';
reset role;
select t_ok((select count(*) from audit_log where entity = 'vendors' and entity_id = :'v') = :n0,
            'Salvar sem mudança não grava linha na trilha');
select t_ok((select updated_at from vendors where id = :'v') = :'u0'::timestamptz,
            'Salvar sem mudança mantém o updated_at');

-- Mudança real: entra na trilha com o antes e o depois
set role authenticated; select t_as('0b');
update vendors set name = 'Forn Trilha Sint 2' where id = :'v';
reset role;
select t_ok((select count(*) from audit_log where entity = 'vendors' and entity_id = :'v'
               and action = 'UPDATE' and before->>'name' = 'Forn Trilha Sint' and after->>'name' = 'Forn Trilha Sint 2') = 1,
            'Mudança real continua na trilha com antes e depois');
