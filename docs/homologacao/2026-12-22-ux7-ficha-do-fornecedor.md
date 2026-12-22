# Homologação da UX-7 (ficha do fornecedor com etapas e abas)

**Data:** 22/12/2026, 17h55 (Brasília). **Quem conferiu:** Tanilo, no computador (Edge, tema escuro), como Comitê de riscos (fictício). **PR:** 163 (merge `4fda132`, sem migração).

| Passo | Resultado |
|---|---|
| Abrir a ficha da Delta Pagamentos S.A. | Cabeçalho com descrição e dono de negócio, "Mais ações"; as cinco etapas com Cadastro, Questionário, Revisão e Decisão concluídos e Acompanhamento "Agora" |
| Próximo passo | "Acompanhar o fornecedor: decisão Aprovado vale até 22/12/2027. Próxima reavaliação em 22/12/2027", com o botão "Ver perfil de risco" |
| Abas | Resumo, Avaliações (1), Achados (0), Riscos (1), Privacidade e Histórico; o Resumo mostra classificação, pontos abertos e dados pessoais |

Achado: no fim da linha das abas aparecia uma barrinha de rolagem vertical (a borda de 1 px da aba ativa passava da caixa). Corrigido na UX-7b (`overflow-y-hidden` na lista de abas).

Os prints ficam com o Tanilo e não entram no repositório.
