-- pendente: pós-D1 (U16)
-- U16 (revisão M7): travas não podem confiar em flag de sessão. Caso G02 (não explorável pela API hoje).
\set ON_ERROR_STOP 1
select t_vendor_t1();
set role authenticated; select t_as('0b');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id,created_by)
select id,'Risco sintetico G02','seguranca',3,3,3,3,'00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b' from vendors where name='Vend T1 Ltda'
returning id as r \gset
select set_config('app.acceptance_ok','on',false);
select t_ok(t_err(format($q$update vendor_risks set status='aceito' where id=%L$q$, :'r')), 'G02: flag de sessão não pode liberar aceite sem fluxo');
