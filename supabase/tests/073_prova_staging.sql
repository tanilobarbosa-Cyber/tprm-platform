-- Prova da migração 073 (etapa 5.0a aplicação: recibo assinado da evidência) na homologação.
-- Rodar DEPOIS de gerar a chave (select public.rotate_evidence_receipt_key();). Só lê; um único SELECT.
-- Esperado: todas as linhas com ok = true.
select item, valor, ok from (
  select 1 as ord, 'chave do recibo cadastrada (o valor não aparece)' as item,
         (select to_char(rotated_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') from private.evidence_receipt_keys) as valor,
         exists (select 1 from private.evidence_receipt_keys) as ok
  union all
  select 2, 'HMAC do banco igual ao padrão (RFC 4231, vetor 2)',
         left(encode(private.hmac_sha256(convert_to('Jefe', 'UTF8'), convert_to('what do ya want for nothing?', 'UTF8')), 'hex'), 12),
         encode(private.hmac_sha256(convert_to('Jefe', 'UTF8'), convert_to('what do ya want for nothing?', 'UTF8')), 'hex')
           = '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'
  union all
  select 3, 'registro sem recibo fora da API',
         (to_regprocedure('public.register_evidence_file(text,text,text)') is null)::text,
         to_regprocedure('public.register_evidence_file(text,text,text)') is null
           and to_regprocedure('public.register_answer_evidence(text,text,text)') is null
           and to_regprocedure('public.close_vendor_risk(uuid,text,text,text,text,text)') is null
           and not has_function_privilege('authenticated', 'private.close_vendor_risk(uuid,text,text,text,text,text)', 'execute')
  union all
  select 4, 'registro com recibo só para usuário logado',
         has_function_privilege('authenticated', 'public.register_evidence_file(text,text,text,text)', 'execute')::text,
         has_function_privilege('authenticated', 'public.register_evidence_file(text,text,text,text)', 'execute')
           and not has_function_privilege('anon', 'public.register_evidence_file(text,text,text,text)', 'execute')
           and not has_function_privilege('anon', 'public.register_answer_evidence(text,text,text,text)', 'execute')
           and not has_function_privilege('anon', 'public.close_vendor_risk(uuid,text,text,text,text,text,text)', 'execute')
           and not has_function_privilege('authenticated', 'public.rotate_evidence_receipt_key()', 'execute')
  union all
  select 5, 'link de notificação não sai do site',
         (select count(*)::text from public.notifications where link ~ '^/[/\\]') || ' links para fora',
         (select pg_get_constraintdef(oid) like '%!~%' from pg_constraint where conname = 'notifications_link_check')
           and not exists (select 1 from public.notifications where link ~ '^/[/\\]')
) t order by ord;
