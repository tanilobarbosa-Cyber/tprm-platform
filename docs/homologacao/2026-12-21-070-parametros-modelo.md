# Homologação: parâmetros do modelo no fluxo de proposta (migração 070, fatia D1 2.6)

- **Data:** 21/12/2026 (23h51 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 141](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/141)
- **Resultado:** aprovada.

## 1. Migração

`supabase/migrations/20261223000070_parametros_modelo.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/070_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| proposta aceita os parâmetros, com limites | true | true |
| aprovação do comitê aplica os parâmetros, dentro da trava | true | true |
| parâmetros de hoje dentro dos limites ("Sim" sem evidência, mínimo de evidência, cobertura) | 50, 60, 70 | true |
| o modelo em uso confere com a versão vigente | M-2026-03 | true |

## Achados

- Nenhum. Os parâmetros não mudaram na homologação: a M-2026-03 segue vigente com 50, 60 e 70.
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
