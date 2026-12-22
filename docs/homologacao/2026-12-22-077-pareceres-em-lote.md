# Homologação da UX-2 (migração 077, pareceres em lote)

**Data:** 22/12/2026, 13h32 a 13h47 (Brasília). **Quem conferiu:** Tanilo, no SQL Editor da homologação e na tela como fornecedor e como analista de TPRM (fictícios). **PR:** 154 (merge `f90bf01`).

| Passo | Resultado |
|---|---|
| Rodar `supabase/migrations/20261223000077_pareceres_em_lote.sql` | Success, 13h32 |
| Prova `supabase/tests/077_prova_staging.sql` (um SELECT) | 4 linhas, todas `true`, 13h33 |
| Fornecedor Teste E2E (sintético): reenviar o questionário devolvido na UX-1b | "Questionário enviado. Obrigado!", 13h40 |
| Analista: Iniciar revisão, com confirmação | "Revisão iniciada"; aviso "Faltam 2 pareceres para concluir: pergunta 29, pergunta 33", com links |
| Pergunta 29 "N/A recusado" sem justificativa e pergunta 33 "N/A aceito" com texto; Salvar pareceres | Recusado: "Pergunta 29: Justificativa obrigatória…"; nada gravado; as duas escolhas e o texto continuaram nos campos |
| Justificativa na 29; Salvar pareceres | "Pareceres salvos e registrados na trilha de auditoria", 13h47; "2 de 2 feitos"; o botão Concluir ficou liberado |

**Achado:** depois de salvar, a tela continuava no fim da página e a mensagem aparecia no topo, fora da vista ("não sei se deu certo"). A correção (UX-2b) traz a mensagem para a vista e transforma "Pergunta N" em link.

A avaliação ficou "Em revisão", sem concluir. Os prints ficam com o Tanilo e não entram no repositório.
