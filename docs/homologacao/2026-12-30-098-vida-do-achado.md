# Homologação da migração 098 (vida do achado)

PR 214. Feito por Tanilo na homologação, em 30/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 098 no SQL Editor | Ok, "Success. No rows returned" (21h44) |
| Prova `supabase/tests/098_prova_staging.sql` | Ok, 6 linhas `true` (21h45) |
| Achados e planos, como Analista | Ok: 86 abertos, 35 graves sem risco ligado, com a marca em cada linha (21h47) |
| Primeira prorrogação do achado TP-PRI-03 (Fornecedor Teste E2E), para 18/01/2027 | Ok, vale na hora (21h50) |
| Segunda prorrogação do mesmo achado, para 23/01/2027 | Ok, vira pedido ao CISO; o prazo continua 18/01/2027 até a decisão (21h51) |
| O CISO abre o pedido pela ficha | Ok: antes, depois, quem pediu, motivo e os botões "Aprovar prorrogação" e "Recusar" (21h54) |
| O CISO aprova com comentário | Ok, "Prorrogação aprovada. O novo prazo já vale."; prazo em 23/01/2027 (21h56) |

Achado no teste: "Criar plano" levava ao fim da página, longe do achado (item 129). Corrigido junto com a migração 100.

Ainda não testado na homologação: a reabertura de um achado encerrado. Passa no teste `r73`.
