# Homologação da migração 105 (operações de tratamento, ROPA)

PR 221 (merge em 30/12/2026, 23h31). Feito por Tanilo na homologação, em 30/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 105 no SQL Editor | Ok, "Success. No rows returned" (23h33) |
| Prova `supabase/tests/105_prova_staging.sql` | Ok, 6 linhas `true` (23h34) |
| Rodar de novo `supabase/seed/demo_ropa.sql` | Ok (23h34): 5 operações, sem repetir; Campanhas e Folha com 2 fornecedores, Benefícios com 1 |

Ainda não testado na homologação: a tela de Operações (ROPA) como Encarregado, revisar, encerrar e reabrir. Passa no teste `r80` e no teste de tela local, e está no reteste por perfil.
