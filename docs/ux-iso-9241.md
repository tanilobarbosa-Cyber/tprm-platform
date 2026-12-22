# Princípios de UX da série ISO 9241 aplicados nas telas

Este documento registra quais princípios de usabilidade cada tela segue. As normas são citadas só pelo número da parte; o texto delas não é reproduzido aqui. Não há design system novo: as telas reutilizam os componentes que já existem em `components/ui/` (Card, Badge, Button). A revisão de UX da plataforma inteira está no [ROADMAP](../ROADMAP.md), em "Revisão de UX com base na série ISO 9241".

Para tela nova, o guia prático é [`padrao-de-telas.md`](padrao-de-telas.md).

## Tela de indicadores (`/painel/indicadores`, 09/12/2026)

| Parte | Princípio | Como a tela aplica |
|---|---|---|
| ISO 9241-11 | Usabilidade como eficácia, eficiência e satisfação num contexto de uso | O contexto é a revisão mensal do Encarregado e do comitê: cada card responde "estamos dentro da meta?" sem abrir outra tela; o detalhe fica a um clique, só para quem precisa da lista. |
| ISO 9241-110 | Autodescrição | Cada card mostra código, nome, objetivo, meta, quantos itens críticos estão fora da meta e data de referência; a faixa tem nome por extenso ("Dentro da meta", "Crítico fora da meta"). |
| ISO 9241-110 | Tolerância a erro | Erro ao carregar mostra uma caixa com `role="alert"`, o que aconteceu e o que fazer (recarregar; se continuar, conferir o acesso em Áreas e pessoas ou falar com o admin), sem detalhe técnico do banco. Código de indicador inválido na URL leva à página 404, não a um erro do servidor. |
| ISO 9241-110 | Conformidade com expectativas | Mesmo layout, cabeçalho e menu das outras telas do painel; o item "Indicadores" fica no mesmo grupo do menu. |
| ISO 9241-161 | Elementos de interface consistentes | Faixa usa o Badge existente (variantes success, warning, outline); exportar usa o estilo de botão existente (`buttonVariants`); cards usam o Card existente. Nenhum componente de base novo. |
| ISO 9241-171 | Acessibilidade | Faixa nunca só por cor: ícone e texto em todos os estados. Links com foco visível (`focus-visible`) e texto para leitor de tela ("Ver itens de PRIV-02, nome do indicador"). Ícones decorativos com `aria-hidden`. Tabela do detalhe com `caption` e `th scope`. Meta e recorte em lista de definição (`dl`). |
| ISO 9241-110 | Adequação à tarefa (página longa) | Com 30 indicadores, a página abre com atalhos para os grupos (Privacidade, TPRM, Riscos) e usa títulos em níveis (grupo h2, bloco h3, indicador h4), para navegar por teclado e por leitor de tela. Um grupo que falha mostra o aviso só nele; os outros continuam visíveis. RISK-07, sem fonte, mostra "Sem dados" e explica o porquê em vez de um zero enganoso. |
| ISO 9241-210 | Projeto centrado no usuário | Os papéis e o que cada um vê vieram da decisão de Tanilo (CISO e comitê só números); a tela será revisada com o uso na homologação antes da demo. |

**Ajuste de 16/12/2026 (teste de Tanilo na homologação):** em indicador de mínimo (ex.: TPRM-01, meta ≥ 100%), a meta do recorte crítico aparecia como "crítico ≥ 0", o que contradiz o vermelho. Agora o recorte é rotulado "Críticos fora da meta" e a meta dele aparece sempre como teto ("crítico fora ≤ 0"). Singular e plural da amostra também corrigidos ("1 decisão"). Para CISO e comitê, o grupo Privacidade ganhou uma faixa explicando que os números são reais e que a lista fica com quem precisa agir; antes, a ausência de "Ver itens" parecia erro ou dado zerado.

**Redesenho de 16/12/2026** ([proposta](propostas/indicadores-redesenho.md)):

| Parte | Como a tela aplica |
|---|---|
| ISO 9241-11 | O resumo no topo ("N de M medidos fora da meta" e um cartão por grupo) responde "como estamos?" sem rolar |
| ISO 9241-112 | "Atenção primeiro" ordena os vermelhos por itens críticos fora e por distância da meta; os verdes ficam recolhidos |
| ISO 9241-110 | Tendência com texto ("Melhorando", "Piorando", "Estável", "Poucos dias") e janela declarada (30 dias) |
| ISO 9241-110 | Para o dono de risco, a nota da tendência diz que ela soma as áreas dele e que indicadores em dias ficam sem tendência (autodescrição) |
| ISO 9241-161 | Os cards usam Card e Badge; a grade é flex com base de 300 px, então a última linha estica e não sobra buraco |
| ISO 9241-171 | O nome do indicador é link com foco visível; a linha da tendência é decorativa (`aria-hidden`) e o rótulo é texto; a barra do grupo vem junto com os números escritos |

Critério verificável usado junto: WCAG 2.2 nível AA (1.4.1 uso de cor, 2.4.7 foco visível, 1.3.1 informação e relações).
