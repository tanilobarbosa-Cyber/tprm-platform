-- Contato sintético do portal do fornecedor no Supabase LOCAL, com um questionário e uma correção abertos (UX-17i1).
-- Sem ele o axe e o teste de corte não alcançam as telas do portal. Só dados fictícios.
\set ON_ERROR_STOP 1
begin;
select id as v from public.vendors where name like 'Épsilon Analytics%' \gset
select id as u from auth.users where email = 'contato@example.com' \gset
select user_id as an from public.profiles where role = 'analyst' order by created_at limit 1 \gset
insert into public.vendor_contacts (vendor_id, name, email) values (:'v', 'Contato Épsilon', 'contato@example.com');
select private.op_set('app.vendor_link', 'on');
update public.vendor_contacts set user_id = :'u' where email = 'contato@example.com';
select private.op_set('app.vendor_link', 'off');
select set_config('request.jwt.claim.sub', :'an', true),
       set_config('request.jwt.claims', json_build_object('aal', 'aal2', 'role', 'authenticated', 'sub', :'an')::text, true);
select public.create_questionnaire('Due diligence de segurança', (select array_agg(id) from public.frameworks where code = 'ISO27001'), 2, null, :'v') as q \gset
insert into public.assessments (questionnaire_id, vendor_id, contact_name, contact_email, due_date)
values (:'q', :'v', 'Contato Épsilon', 'contato@example.com', current_date + 10) returning id as a \gset
-- O retorno é o link do convite: não vai para a saída.
select public.send_assessment(:'a') is not null as enviado;
-- Correção pedida ao fornecedor: as cargas deste ambiente não trazem plano de ação para a Épsilon.
insert into public.findings (vendor_id, assessment_id, item_position, answer, title, description, severity, origin)
values (:'v', :'a', 1, 'parcial', 'Achado sintético', 'Achado sintético para o teste do portal.', 'medio', 'manual') returning id as f \gset
insert into public.remediation_actions (finding_id, vendor_id, title, owner_party, due_date, status)
values (:'f', :'v', 'Corrigir: item sintético', 'fornecedor', current_date + 20, 'aberta');
commit;
