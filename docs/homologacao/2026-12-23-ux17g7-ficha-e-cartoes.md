# Teste de tela da UX-17g7: cartões do Registro de riscos e Ficha do risco (23/12/2026)

PR 198 (merge em 23/12/2026, sem migração). Feito por Tanilo na homologação, como Encarregado (DPO), a partir de 21h09 (horário de Brasília). Só dados sintéticos.

| Conferido | Resultado |
|---|---|
| 4 cartões no topo do Registro de riscos | Abertos 35, Acima do apetite 9 (em destaque, "Pedem tratamento ou aceite do comitê"), Aceitos com carta 3 ("0 aceitos 2 vezes ou mais": a homologação não tem aceite renovado), Pedem ação 4 |
| Abas com o número | Abertos (35), Acima do apetite (9), Aceitos (3), Pedem ação (4), Encerrados (13) |
| Clique no cartão "Acima do apetite" | Abriu `?aba=acima` com a aba marcada e 9 riscos acima do apetite |
| Risco de privacidade sem prazo | ROPA-002, RIPD-001: "Tratar, sem prazo" e o botão "Ver o que falta" |
| Ficha do risco de privacidade como Encarregado (21h12) | Leitura: "Ver a triagem RIPD-001", aviso "Sem prazo", histórico; sem Editar e Encerrar (o banco só deixa analista e admin revisar, 072) |
| Ficha como Analista, "Editar" (21h15) | `?revisar=1#revisar` abriu "Revisar o risco" com notas 3 × 4, categoria Privacidade, resposta Tratar, "O que mudou" e "Encerrar o risco" ao lado |

Achado: o Encarregado não revisa o risco de privacidade, só o analista e o admin. Tanilo decide se muda.

Decisão de Tanilo em 23/12/2026 às 21h15 (card): o Encarregado revisar e encerrar o risco de origem Privacidade fica para depois da demo (ROADMAP, item 14).
