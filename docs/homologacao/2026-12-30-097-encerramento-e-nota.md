# Homologação da migração 097 (encerramento e nota do risco)

PR 213 (merge em 30/12/2026, 21h15). Feito por Tanilo na homologação, em 30/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 097 no SQL Editor | Ok, "Success. No rows returned" (21h17) |
| Prova `supabase/tests/097_prova_staging.sql` | Ok, 6 linhas `true` (21h17); 44 riscos abertos conferidos |
| Analista pede encerramento sem prova (risco "TESTE-AUD Parada do login único", nota 16, limite 12) | Recusado: "Anexe o arquivo ou escreva a referência da prova, com pelo menos 10 caracteres e duas palavras." (21h20) |
| O mesmo pedido com a referência "Certificado sintético nº 123" | Ok, espera o dono do risco (Gerente de TI) e o comitê; o risco segue aberto |
| Cancelar o pedido | Ok, "Pedido de encerramento cancelado. O risco segue aberto."; o histórico guarda o pedido e o cancelamento (21h21) |

Não testado na homologação: assinar o pedido até o fim e a queda de nota que espera o CISO. Os dois passam no teste `r72` e entram no reteste por perfil.
