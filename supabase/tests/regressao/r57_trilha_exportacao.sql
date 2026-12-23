-- UX-12 (migração 080): exportar a trilha fica registrado na própria trilha; só admin e auditor.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000011','auditor@example.com');
insert into public.profiles(user_id, role, display_name) values ('00000000-0000-0000-0000-000000000011','auditor','Auditor Sint');

set role authenticated;
select t_as('11');
select log_trail_export('{"assunto":"decisoes","periodo":"7"}'::jsonb, 12) as e1 \gset
select t_ok(exists (select 1 from trail_exports where id = :'e1' and role = 'auditor' and row_count = 12), 'Auditor com MFA exporta e a exportação fica gravada');
select t_ok(exists (select 1 from audit_log where entity = 'trail_exports' and entity_id = :'e1' and action = 'INSERT' and actor_role = 'auditor'), 'A exportação aparece na trilha com o papel de quem exportou');

select t_as('0a');
select t_ok(log_trail_export('{}'::jsonb, 0) is not null, 'Admin com MFA exporta');

-- Quem não lê a trilha não exporta.
do $$
declare u text;
begin
  foreach u in array array['0b', '0d', '0e', '0f'] loop
    perform public.t_as(u);
    begin
      perform public.log_trail_export('{}'::jsonb, 1);
      raise exception 'AFIRMACAO FALHOU: papel % exportou a trilha', u;
    exception when others then
      if sqlerrm like 'AFIRMACAO FALHOU%' then raise; end if;
    end;
  end loop;
  perform public.t_as('11', 'aal1');
  begin
    perform public.log_trail_export('{}'::jsonb, 1);
    raise exception 'AFIRMACAO FALHOU: auditor sem MFA exportou';
  exception when others then
    if sqlerrm like 'AFIRMACAO FALHOU%' then raise; end if;
  end;
end $$;
select t_as('0b');
select t_ok((select count(*) from trail_exports) = 0, 'Analista não lê as exportações');

-- Não se grava direto, não se altera, não se apaga.
select t_as('0a');
do $$
begin
  begin
    insert into public.trail_exports (user_id, role, row_count) values (auth.uid(), 'admin', 1);
    raise exception 'AFIRMACAO FALHOU: insert direto em trail_exports';
  exception when others then
    if sqlerrm like 'AFIRMACAO FALHOU%' then raise; end if;
  end;
end $$;
reset role;
do $$
begin
  begin
    update public.trail_exports set row_count = 0;
    raise exception 'AFIRMACAO FALHOU: update em trail_exports';
  exception when others then
    if sqlerrm like 'AFIRMACAO FALHOU%' then raise; end if;
  end;
  begin
    delete from public.trail_exports;
    raise exception 'AFIRMACAO FALHOU: delete em trail_exports';
  exception when others then
    if sqlerrm like 'AFIRMACAO FALHOU%' then raise; end if;
  end;
end $$;
select t_ok(not has_function_privilege('anon', 'public.log_trail_export(jsonb, integer)', 'execute'), 'Anônimo não chama log_trail_export');
select t_ok((select relforcerowsecurity from pg_class where oid = 'public.trail_exports'::regclass), 'trail_exports com FORCE RLS');

-- A exceção do audit_log vale só dentro da exportação: o auditor segue sem gravar em outra tabela.
set role authenticated;
select t_as('11');
do $$
begin
  begin
    update public.vendors set name = name;
    raise exception 'AFIRMACAO FALHOU: auditor alterou fornecedor';
  exception when others then
    if sqlerrm like 'AFIRMACAO FALHOU%' then raise; end if;
  end;
end $$;
select t_ok(private.op_get('app.trail_export') is null, 'A marca da exportação não fica ligada depois da função');
