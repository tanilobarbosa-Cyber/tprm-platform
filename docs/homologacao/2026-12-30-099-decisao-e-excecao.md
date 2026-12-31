# Homologação da migração 099 (decisão e exceção)

PR 215 (merge em 30/12/2026, 21h54). Feito por Tanilo na homologação, em 30/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 099 no SQL Editor | Ok, "Success. No rows returned" (21h55) |
| Prova `supabase/tests/099_prova_staging.sql` | Ok, 6 linhas `true` (21h55); 1 exceção em vigor conferida |
| Ficha do Fornecedor Teste E2E, como CISO | Ok: "Fornecedor vetado. O veto vale até 30/12/2028. Só uma avaliação nova pode mudar a decisão." (21h56) |

Ainda não testado na homologação: assinar a decisão de um fornecedor Tier 1 e recusar com motivo. Os dois passam no teste `r74` e no teste de tela local.
