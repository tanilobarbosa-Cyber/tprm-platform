-- Prova da migração 061 (fatia U2) na homologação. Um único SELECT, só leitura.
-- Esperado: todas as linhas com ok = true. A linha 6 é contagem para conferência.
select item, valor, ok from (
  select 1 as ord, 'colunas de pergunta de entrada e detalhe (controle, item e resposta)' as item,
         (select count(*)::text from information_schema.columns where table_schema = 'public'
            and (table_name, column_name) in (('controls','gate_question'),('controls','detail_label'),
                 ('questionnaire_items','gate_question'),('questionnaire_items','detail_label'),
                 ('assessment_answers','gate_answer'),('assessment_answers','detail'))) as valor,
         (select count(*) from information_schema.columns where table_schema = 'public'
            and (table_name, column_name) in (('controls','gate_question'),('controls','detail_label'),
                 ('questionnaire_items','gate_question'),('questionnaire_items','detail_label'),
                 ('assessment_answers','gate_answer'),('assessment_answers','detail'))) = 6 as ok
  union all
  select 2, 'TP-PRI-03 com pergunta de entrada; TP-DAD-02 pede países',
         (select count(*)::text from public.controls where (code = 'TP-PRI-03' and gate_question is not null)
            or (code = 'TP-DAD-02' and detail_label is not null)),
         (select count(*) from public.controls where (code = 'TP-PRI-03' and gate_question is not null)
            or (code = 'TP-DAD-02' and detail_label is not null)) = 2
  union all
  select 3, 'salvar do fornecedor com 8 parâmetros (a versão antiga saiu)',
         has_function_privilege('authenticated', 'public.vendor_assessment_save(uuid,int,text,text,text,text,text,text)', 'execute')::text,
         has_function_privilege('authenticated', 'public.vendor_assessment_save(uuid,int,text,text,text,text,text,text)', 'execute')
           and not exists (select 1 from pg_proc where proname = 'vendor_assessment_save' and pronargs = 6)
  union all
  select 4, 'N/A só vale em bloqueio com entrada "Não" (gatilho na resposta e na entrada)',
         (select pg_get_triggerdef(oid) like '%UPDATE OF answer, gate_answer%' from pg_trigger
            where tgrelid = 'public.assessment_answers'::regclass and tgname = 'assessment_answers_na_guard')::text,
         coalesce((select pg_get_triggerdef(oid) like '%UPDATE OF answer, gate_answer%' from pg_trigger
            where tgrelid = 'public.assessment_answers'::regclass and tgname = 'assessment_answers_na_guard'), false)
  union all
  select 5, 'N/A da entrada só sai do bloqueio com parecer aceito (função fechada à API)',
         has_function_privilege('authenticated', 'public.gate_na_accepted(uuid,int,text)', 'execute')::text,
         not has_function_privilege('authenticated', 'public.gate_na_accepted(uuid,int,text)', 'execute')
           and pg_get_functiondef('public.scorecard_compute(uuid)'::regprocedure) like '%gate_na_accepted%'
  union all
  select 6, 'questionários já criados seguem com a versão antiga da 11 e da 32 (só novos ganham a entrada)',
         (select count(*)::text from public.questionnaire_items where code = 'TP-PRI-03' and gate_question is null),
         true
) t order by ord;
