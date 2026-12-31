# Homologação da migração 106 (risco de privacidade)

PR 222 (merge em 30/12/2026, 23h44). Feito por Tanilo na homologação, em 30/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 106 no SQL Editor | Ok, "Success. No rows returned" (23h47) |
| Prova `supabase/tests/106_prova_staging.sql` | Ok, 6 linhas `true` (23h47) |

Ainda não testado na homologação: criar ação no risco de privacidade e ver os riscos das operações na ficha do fornecedor. Passa no teste `r81` e no teste de tela local, e está no reteste por perfil.

Conhecido: desligar o e-mail do grupo "Seus riscos" em Minha conta dá erro ao salvar até a migração 107 rodar.
