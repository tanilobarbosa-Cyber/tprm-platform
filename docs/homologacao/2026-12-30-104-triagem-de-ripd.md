# Homologação da migração 104 (triagem de RIPD)

PR 220 (merge em 30/12/2026, 23h18). Feito por Tanilo na homologação, em 30/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 104 no SQL Editor | Ok, "Success. No rows returned" (23h19) |
| Prova `supabase/tests/104_prova_staging.sql` | Ok, 6 linhas `true` (23h19); 1 triagem antiga substituída por outra mais nova |
| Abrir **Triagens de RIPD** como Encarregado | Ok (23h23): "Para concluir (7)" com 2 rascunhos e 5 operações sem triagem, "Alto risco (5)" e "Todas (11)" |

Ainda não testado na homologação: devolver com perguntas e concluir. Passa no teste `r79` e no teste de tela local, e está no reteste por perfil.
