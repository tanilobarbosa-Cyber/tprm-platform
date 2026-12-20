-- Corrigido na C0.2 (migração 050).
-- Teste de catálogo (auditoria 3.3): função security definer liberada a authenticated, que recebe id de
-- fornecedor, avaliação, questionário ou risco e só confere is_member(), precisa checar o escopo
-- (can_see_*, sees_all_vendors) ou exigir equipe/admin. Evita que uma função nova repita o achado A6.
\set ON_ERROR_STOP 1
select t_ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and p.proname not like 't\_%' and p.proname !~ '^(can_see_|sees_all_)'
     and has_function_privilege('authenticated', p.oid, 'execute')
     and coalesce(array_to_string(p.proargnames, ','), '') ~ '(p_vendor|p_assessment|p_risk|p_questionnaire)'
     and p.prosrc ~ 'is_member\(\)'
     and p.prosrc !~ '(can_see_|sees_all_vendors|is_staff\(\)|is_admin\(\)|can_read_)'
), 'funções que só conferem is_member(): ' || coalesce((
  select string_agg(p.proname, ', ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and p.proname not like 't\_%' and p.proname !~ '^(can_see_|sees_all_)'
     and has_function_privilege('authenticated', p.oid, 'execute')
     and coalesce(array_to_string(p.proargnames, ','), '') ~ '(p_vendor|p_assessment|p_risk|p_questionnaire)'
     and p.prosrc ~ 'is_member\(\)'
     and p.prosrc !~ '(can_see_|sees_all_vendors|is_staff\(\)|is_admin\(\)|can_read_)'), ''));
