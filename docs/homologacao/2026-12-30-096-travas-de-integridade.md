# Homologação da migração 096 (travas de integridade)

PR 212 (merge em 30/12/2026, 20h27). Feito por Tanilo na homologação, em 30/12/2026 (horário de Brasília).

| Passo | Resultado |
|---|---|
| Rodar a migração 096 no SQL Editor | Ok, "Success. No rows returned" (20h33) |
| Prova `supabase/tests/096_prova_staging.sql` | Ok, 6 linhas `true` (20h33); 1 risco de controle obrigatório conferido |

Não testado na homologação: "Limpar dados de demo". No banco local, com a carga completa, ela tirou os 25 fornecedores de demonstração, e a transação foi desfeita.
