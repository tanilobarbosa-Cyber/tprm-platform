# Homologação: escopo por área nas funções de nota e obrigatórios (migração 050, etapa 1b C0.2)

- **Data:** 20/12/2026 (23h22 de 19/12 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 113](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/113), `vendor_scorecard`, `mandatory_status`, `mandatory_gaps`, `questionnaire_coverage` e políticas de questionário com `can_see_vendor()`
- **Resultado:** aprovado

## 1. Migração

`supabase/migrations/20261220000050_escopo_funcoes.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova no banco

Consulta: [`supabase/tests/050_prova_staging.sql`](../../supabase/tests/050_prova_staging.sql), simulando o login do `dono.rh` (dono de risco de RH e Marketing).

| Fornecedor | Área | Esperado (`can_see_vendor`) | Vê o scorecard | Obrigatórios visíveis | Cobertura visível | ok |
|---|---|---|---|---|---|---|
| Rô Marketing S.A. | RH | true | true | 2 | 1 | ok |
| Eta Telecom S.A. | Facilities | false | false | 0 | 0 | ok |
| Fornecedor Teste E2E LTDA | Compras | false | false | 0 | 0 | ok |

## Observações

- O CI (job `sql`) já prova o antes e o depois com o teste `r10_c02_escopo_funcoes.sql` (dono sem área, dono do negócio, analista e questionário genérico) e o teste de catálogo `r11`.
- O print da execução fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
