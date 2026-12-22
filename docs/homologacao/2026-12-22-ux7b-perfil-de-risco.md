# Homologação da UX-7b (conclusão no topo do perfil de risco)

**Data:** 22/12/2026, 18h17 a 18h20 (Brasília). **Quem conferiu:** Tanilo, no computador (Edge, tema escuro), como Comitê de riscos (fictício). **PR:** 164 (merge `a2878cc`, sem migração).

| Passo | Resultado |
|---|---|
| Abrir a ficha da Delta Pagamentos S.A. | Abas sem a barra de rolagem vertical que aparecia na UX-7, 18h17 |
| Abrir o perfil de risco da Delta | Na primeira tentativa a aba tinha aberto antes do fim do deploy e mostrou a página antiga; com Ctrl+F5, o topo mostrou "Decisão vigente: Aprovado. Calculado pela regra: Aprovado. Nota 100 de 100, conceito A. Nenhum bloqueio. Nenhum achado aberto. Vale até 22/12/2027", com o botão "Ver a ficha da decisão", 18h20 |

A confirmação antes de decidir (página 9) não foi aberta na homologação, porque o comitê não decide e a Delta já tem decisão vigente. Ela foi testada no ambiente local (prints no PR 164).

Os prints ficam com o Tanilo e não entram no repositório.
