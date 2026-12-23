# Teste de tela da UX-17g6: Registro de riscos (23/12/2026)

PR 197 (merge em 23/12/2026, sem migração). Feito por Tanilo na homologação, como Encarregado (DPO), entre 20h29 e 20h31 (horário de Brasília). Só dados sintéticos.

| Conferido | Resultado |
|---|---|
| Primeira abertura (20h29) | Versão antiga em cache (sete números e Filtrar): a aba foi aberta antes do deploy; Ctrl+F5 resolveu |
| Exportar CSV | Baixou `registro-de-riscos-2026-12-23.csv` com 48 riscos (abertos e encerrados), resposta, dono e próxima revisão |
| Tela (20h31) | "35 riscos abertos, 9 acima do apetite. 3 com revisão vencida."; abas Abertos (35), Acima do apetite (9), Aceites que vencem (0), Encerrados (13) |
| Risco de privacidade | "Privacidade: tratamento de alto risco sem RIPD (ROPA-002...)", origem Privacidade com a cor do módulo, RIPD-001, "Tratar, sem prazo" e botão "Definir prazo" em destaque |

Achado (Tanilo, 20h32): o total em frase some na tela; ao abrir, ele quer ver os números grandes. Proposta: 4 cartões clicáveis (Abertos, Acima do apetite, Altos ou críticos, Pedem ação), decidida em card.

Resultado: aprovado, com o achado acima.
