-- U16 (revisão M7): travas não podem confiar em flag de sessão nem em "sem usuário = confiável".
-- Casos: G02 (aceite sem fluxo pela flag), as 12 flags antigas, quem grava a marca nova (063) e o papel
-- anônimo, que não tem usuário mas não é caminho confiável. Só dados sintéticos.
\set ON_ERROR_STOP 1
select t_vendor_t1();
set role authenticated; select t_as('0b');
insert into vendor_risks(vendor_id,title,category,likelihood,impact,residual_likelihood,residual_impact,risk_owner_id,created_by)
select id,'Risco sintetico G02','seguranca',3,3,3,3,'00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b' from vendors where name='Vend T1 Ltda'
returning id as r \gset

-- G02: flag de sessão (para a sessão inteira ou só na transação) não libera o aceite sem fluxo.
select set_config('app.acceptance_ok','on',false);
select t_ok(t_err(format($q$update vendor_risks set status='aceito' where id=%L$q$, :'r')), 'G02: flag de sessão não pode liberar aceite sem fluxo');
select t_ok(t_err(format($q$select set_config('app.acceptance_ok','on',true); update vendor_risks set status='aceito' where id=%L$q$, :'r')),
  'G02: flag local da transação também não libera');

-- Encerrar risco sem "Encerrar risco" (app.risk_close) continua barrado com a flag ligada à mão.
select set_config('app.risk_close','on',false);
select t_ok(t_err(format($q$update vendor_risks set status='encerrado' where id=%L$q$, :'r')), 'risk_close: flag forjada não encerra risco');

-- Nenhuma das 12 flags antigas vale mais: ligadas por set_config, a marca nova segue desligada.
do $$
declare f text;
begin
  foreach f in array array['app.acceptance_ok','app.approval_flow','app.area_manager','app.demo_purge',
    'app.finding_extend','app.indicator_target','app.owner_transfer','app.portal','app.ripd_conclude',
    'app.risk_close','app.risk_review','app.vendor_link','tprm.vendor_integration'] loop
    perform set_config(f, 'on', true);
    if private.op_get(f) is not null then
      raise exception 'AFIRMACAO FALHOU: % ligada por set_config ainda vale', f;
    end if;
  end loop;
end $$;
select t_ok(true, 'as flags antigas por set_config não ligam a marca de operação');

-- Quem chama pela API não grava a marca (só o dono do banco, dentro das funções).
select t_ok(t_errmsg($q$select private.op_set('app.acceptance_ok','on')$q$) ~ 'permission denied',
  'authenticated não executa private.op_set');
select t_ok(t_errmsg($q$insert into private.op_flags values (pg_current_xact_id(), 'app.acceptance_ok', 'on')$q$) ~ 'permission denied',
  'authenticated não grava em private.op_flags');
select t_ok(not private.trusted_backend(), 'usuário autenticado não é caminho confiável');

-- Papel anônimo: sem usuário, mas também não é caminho confiável.
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{"role":"anon"}',false);
set role anon;
select private.trusted_backend() as anon_trusted \gset
reset role;
select t_ok(not :'anon_trusted'::boolean, 'anônimo (sem usuário) não é caminho confiável');
select set_config('request.jwt.claims','',false);
select t_ok(private.trusted_backend(), 'SQL Editor/cron (sem usuário, fora dos papéis da API) segue confiável');
