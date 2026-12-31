# Homologação da migração 100 (tier e fornecedor crítico)

PR 216 (merge em 30/12/2026, 22h16). Feito por Tanilo na homologação, em 30/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 100 no SQL Editor | Ok, "Success. No rows returned" (22h24) |
| Prova `supabase/tests/100_prova_staging.sql` | Ok, 6 linhas `true` (22h25); 10 fornecedores críticos conferidos |
| Analista edita Qui Saúde Ocupacional: dependência de Médio para Pouco | Ok, "Tier 2 para Tier 3", "O tier cai, então o CISO decide" e botão "Salvar e pedir ao CISO" (22h54) |
| Pedido enviado | Ok, quadro "Queda de tier esperando o CISO", e o fornecedor continua Tier 2 (22h55) |
| CISO recusa com observação | Ok, "Queda de tier recusada. O tier continua o mesmo", com o motivo, o nome e a data na ficha (22h56) |

Homologação completa. O pedido recusado fica na ficha até a limpeza dos dados na promoção.
