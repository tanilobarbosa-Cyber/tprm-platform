-- Migração 094: convite de visitante vencido pode ser refeito; convite válido segue barrado.
-- Só dados sintéticos.
\set ON_ERROR_STOP 1
set role authenticated; select t_as('0a');
select invite_visitor('visita94@example.com', 'Visita', 14) as v1 \gset
select t_ok(t_err($$select invite_visitor('visita94@example.com', 'Visita', 14)$$), 'Convite válido não é refeito');
reset role;
-- Passa o tempo: 8 dias.
update visitor_invites set created_at = created_at - interval '8 days' where id = :'v1';
alter table signup_allowlist disable trigger signup_allowlist_guard;
update signup_allowlist set created_at = created_at - interval '8 days', expires_at = expires_at - interval '8 days' where email = 'visita94@example.com';
alter table signup_allowlist enable trigger signup_allowlist_guard;
set role authenticated; select t_as('0b');
select t_ok(t_err($$select invite_visitor('visita94@example.com', 'Visita', 7)$$), 'Analista não convida');
select t_as('0a');
select t_ok((select status from list_visitors() where email = 'visita94@example.com') = 'convite_vencido', 'A lista mostra vencido');
select invite_visitor('visita94@example.com', 'Visita', 7) as v2 \gset
reset role;
select t_ok(:'v1' <> :'v2' and (select count(*) from visitor_invites where email = 'visita94@example.com') = 1, 'Fica um convite só, o novo');
select t_ok((select expires_at > now() from signup_allowlist where email = 'visita94@example.com'), 'A pré-autorização volta a valer');
select t_ok((select count(*) from audit_log where action = 'DELETE' and entity in ('visitor_invites', 'signup_allowlist')) = 2, 'Os dois apagamentos ficam na trilha');
