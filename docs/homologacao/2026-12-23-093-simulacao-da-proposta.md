# Homologação da migração 093 (simulação da proposta do modelo, UX-17h4)

PR 205 (merge em 23/12/2026). Feito por Tanilo na homologação, em 23/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 093 no SQL Editor | Ok, "Success. No rows returned" (23h06) |
| Prova `supabase/tests/093_prova_staging.sql` | Ok, 4 linhas `true` (23h06); 15 decisões vigentes conferidas |
| CISO propõe: Privacidade de 14 para 13, Governança de 5 para 6 | Ok (23h09): proposta enviada, código 85761a7bfe22 |
| Ver a simulação completa | Ok: 15 fornecedores; 5 notas caem entre 0,51 e 0,61 ponto; nenhum veredito muda |
| CISO cancela com motivo | Ok (23h11): "Proposta cancelada. O motivo ficou na trilha."; segue a M-2026-03 |

Achado, corrigido na UX-17i1: a Psi Impressão tem nota 88,03 e veredito condicional A, e a tela não dizia por quê. A regra está certa (falha em controle crítico limita o veredito a condicional A); a simulação passa a explicar isso.

Não testado: a visão do comitê com a proposta aberta.
