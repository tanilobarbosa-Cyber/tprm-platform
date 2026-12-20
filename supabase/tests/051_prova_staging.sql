-- Prova de homologação da migração 051 (etapa 1b, fatia C0.3), para colar no SQL Editor do Supabase.
-- Só leitura: um único SELECT; nada é gravado. Confere os privilégios que a 051 tira do papel authenticated
-- (o admin entra pelo app com esse papel) e quem decide o fornecedor. Esperado: coluna "ok" sempre 'ok'.
select item, valor, esperado, case when valor = esperado then 'ok' else 'FALHA' end as ok
from (values
  ('UPDATE em score_verdicts', has_table_privilege('authenticated', 'public.score_verdicts', 'UPDATE')
     or has_column_privilege('authenticated', 'public.score_verdicts', 'min_score', 'UPDATE'), false),
  ('UPDATE em score_grades', has_column_privilege('authenticated', 'public.score_grades', 'min_score', 'UPDATE'), false),
  ('UPDATE em score_domains (peso)', has_column_privilege('authenticated', 'public.score_domains', 'weight', 'UPDATE'), false),
  ('UPDATE em score_blockers (ativo)', has_column_privilege('authenticated', 'public.score_blockers', 'active', 'UPDATE'), false),
  ('INSERT em score_blockers', has_column_privilege('authenticated', 'public.score_blockers', 'id', 'INSERT'), false),
  ('UPDATE do mínimo de evidência', has_column_privilege('authenticated', 'public.org_settings', 'evidence_min_pct', 'UPDATE'), false),
  ('UPDATE do SLA crítico', has_column_privilege('authenticated', 'public.org_settings', 'sla_critico', 'UPDATE'), false),
  ('UPDATE do setor (segue com o admin)', has_column_privilege('authenticated', 'public.org_settings', 'sector', 'UPDATE'), true),
  ('controls_guard trava peso da biblioteca', (select prosrc like '%051%' from pg_proc where proname = 'controls_guard'), true),
  ('decide_vendor só analista', (select prosrc like '%app_role() = ''analyst''%' from pg_proc where proname = 'decide_vendor'), true)
) t(item, valor, esperado);
