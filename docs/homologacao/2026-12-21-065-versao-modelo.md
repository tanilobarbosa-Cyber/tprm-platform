# Homologação: versão e hash do modelo em cada decisão (migração 065, fatia D1 2.2)

- **Data:** 21/12/2026 (22h30 a 22h31 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 135](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/135)
- **Resultado:** aprovada.

## 1. Migração

`supabase/migrations/20261222000065_versao_modelo_decisao.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/065_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| uma versão vigente do modelo, a M-2026-01 | M-2026-01 vigente | true |
| hash registrado bate com o modelo em uso hoje | ebf45c312398 | true |
| decisão nova grava versão e hash pelo banco (gatilho antes de gravar) | vendor_decisions_immutable, vendor_decisions_stamp_model | true |
| API só lê as versões do modelo (sem inserir, alterar ou apagar) | true | true |
| versão gravada protegida contra mudança e exclusão | 1 | true |
| decisões anteriores ao versionamento (ficam sem versão) | 16 | true |
| decisões com versão do modelo | 0 | true |

## Achados

- Nenhum. O hash da M-2026-01 na homologação (`ebf45c312398…`) é igual ao do banco local montado com as mesmas migrações e cargas: o modelo da homologação é o de fábrica, sem mudança manual.
- As 16 decisões que já existiam ficam "anteriores ao versionamento". A primeira decisão nova já sai com M-2026-01.
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
