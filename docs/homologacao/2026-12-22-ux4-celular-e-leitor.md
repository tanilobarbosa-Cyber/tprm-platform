# Homologação da UX-4 (celular e leitor de tela)

**Data:** 22/12/2026, 15h53 a 16h05 (Brasília). **Quem conferiu:** Tanilo, no iPhone (Safari), como Analista de risco (fictício). **PR:** 158 (merge `ff06b2a`, sem migração).

| Passo | Resultado |
|---|---|
| Painel no celular | Topo só com Menu, sino e Sair; nada corta na lateral, 15h53 |
| Menu aberto | Lista inteira com os grupos Terceiros, Privacidade e Riscos, 15h53 |
| Indicadores | Sem corte, 15h54 |
| VoiceOver no topo | "Sair, botão" e "Menu, botão" certos; o sino era lido só como "9+", 16h05 |

**Achado (corrigido na UX-4b):** o VoiceOver do iPhone ignora o `aria-label` no `summary` do sino. O nome passou a ir em texto só para leitor de tela, e o número visível ficou escondido dele.

**Reconferido em 22/12/2026, 16h33**, depois do PR 159: o VoiceOver leu "Notificações. 15 não lidas. Botão. Contraído."

Os prints ficam com o Tanilo e não entram no repositório.
