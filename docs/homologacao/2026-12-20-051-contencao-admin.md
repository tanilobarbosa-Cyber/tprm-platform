# Homologação: admin fora da régua da nota e da decisão (migração 051, etapa 1b C0.3)

- **Data:** 20/12/2026 (23h29 de 19/12 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 114](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/114)
- **Resultado:** aprovado

## 1. Migração

`supabase/migrations/20261220000051_contencao_admin.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova no banco

Consulta: [`supabase/tests/051_prova_staging.sql`](../../supabase/tests/051_prova_staging.sql), 10 linhas.

| Item | Valor | Esperado | ok |
|---|---|---|---|
| UPDATE em score_verdicts | false | false | ok |
| UPDATE em score_grades | false | false | ok |
| UPDATE em score_domains (peso) | false | false | ok |
| UPDATE em score_blockers (ativo) | false | false | ok |
| INSERT em score_blockers | false | false | ok |
| UPDATE do mínimo de evidência | false | false | ok |
| UPDATE do SLA crítico | false | false | ok |
| UPDATE do setor (segue com o admin) | true | true | ok |
| controls_guard trava peso da biblioteca | true | true | ok |
| decide_vendor só analista | (fora do print) | true | conferido pelo CI (`r12`, caso D03) |

## Observações

- O comportamento (admin recusado, analista decide, controle próprio editável) é provado no CI pelo teste `r12_c03_contencao_admin.sql`.
- O print da execução fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
