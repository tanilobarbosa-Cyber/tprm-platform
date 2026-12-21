# Homologação: risco só muda por revisão formal (migração 058, etapa 1b C2.1)

- **Data:** 20/12/2026 (20h37 a 20h38 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 123](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/123)
- **Resultado:** aprovada

## 1. Migração

`supabase/migrations/20261220000058_residual_revisao_formal.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/058_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| residual, inerente, categoria e resposta sem UPDATE direto | false | true |
| troca de dono continua por UPDATE (com motivo) | true | true |
| pedidos de queda grande sem INSERT ou UPDATE direto | false | true |
| revisão nova e aprovação liberadas só pelas funções | true | true |
| assinatura antiga de review_risk removida | 1 | true |
| queda grande: crítico 20 para médio 6 pede aprovação; 20 para 16 não | true / false | true |
| pedidos pendentes hoje | 0 | true |

## Achados

- Nenhum. O teste de tela (pedido de queda grande e aprovação pelo CISO) fica para quando houver um risco sintético em revisão na homologação; o fluxo está coberto pelo teste `r30`.
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
