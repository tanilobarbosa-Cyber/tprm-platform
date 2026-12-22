# Homologação: revisão periódica do modelo e indicador TPRM-11 (migração 071, fatia D1 2.7)

- **Data:** 22/12/2026 (00h03 a 00h05 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 143](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/143)
- **Resultado:** aprovada. Com ela a D1 fecha: as sete fatias foram feitas e homologadas.

## 1. Migração

`supabase/migrations/20261223000071_revisao_modelo.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/071_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| registro de revisão append-only, com trilha e RLS forçado | `scorecard_model_reviews_audit`, `scorecard_model_reviews_guard`, … | true |
| só o comitê com MFA registra a revisão | true | true |
| TPRM-11 na ficha dos indicadores | Modelo do scorecard sem revisão há mais de 12 meses | true |
| cálculo dos indicadores mantém os 20 e soma o TPRM-11 | 21 | true |
| última revisão do modelo vigente (TPRM-11 = 0 enquanto em dia) | 21/12/2026 23:40 | true |
| funções base fora do alcance da API | false | true |

A última revisão antes do teste de tela era a aprovação da M-2026-03 pelo comitê (21/12, 23h40), como esperado: versão nova aprovada conta como revisão.

## 3. Teste de tela (Modelo do scorecard, como `comite@example.com`)

- Antes: "Última revisão do comitê" com a data da aprovação da M-2026-03 e o prazo da próxima.
- O comitê escreveu o parecer "Revisão anual de teste: modelo segue adequado" e clicou em **Registrar revisão sem mudança**.
- Depois: aviso "Revisão registrada. O prazo de 12 meses recomeça hoje." e a linha "Última revisão do comitê: 22/12/2026 (sem mudança, por Comitê de riscos (fictício): Revisão anual de teste: modelo segue adequado). Próxima revisão até 22/12/2027."
- A conferência do modelo seguiu toda verde (5 de 5) e a versão vigente seguiu M-2026-03, hash `743ab265f976`.

## Achados

- Nenhum.
- Observação para a revisão de UX: o nome "Comitê de riscos (fictício)" dentro de parênteses repete o caso dos parênteses duplos já anotado na homologação da 066.
- Os prints ficam fora do repositório porque mostram abas e favoritos do navegador pessoal; este registro transcreve o resultado.
