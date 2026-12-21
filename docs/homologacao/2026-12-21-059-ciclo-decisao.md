# Homologação: ciclo de vida da decisão (migração 059, etapa 1b C2.2)

- **Data:** 21/12/2026 (18h13 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 125](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/125)
- **Resultado:** aprovada

## 1. Migração

`supabase/migrations/20261220000059_ciclo_decisao.sql` rodada no SQL Editor. O último resultado é o vencimento rodado na hora: `expire_vendor_decisions_due` = **0** (nenhuma decisão fora da validade).

## 2. Prova (`supabase/tests/059_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| decisão tem validade e papel de quem aprovou (colunas) | 2 | true |
| travas do ciclo de vida no fornecedor (gatilhos) | 2 | true |
| desmarcar crítico só pela função (liberada para quem entra) | true | true |
| decisões vigentes sem validade | 0 | true |
| decisões vigentes fora da validade (deve ser 0) | 0 | true |
| fornecedores ativos ou em contratação sem decisão válida | 14 | true (contagem) |
| vencimento diário agendado (pg_cron) | sim | true |

## Achados

- **14 fornecedores "Ativo" ou "Em contratação" sem decisão válida.** São da carga da demo, que nunca registrou decisão para eles. A trava vale para a próxima mudança de status; os 14 ficam com o aviso "Sem decisão vigente" na tela. Entra nos ajustes das cargas antes da etapa 5 (registrar decisão ou voltar o status para "Em due diligence").
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
