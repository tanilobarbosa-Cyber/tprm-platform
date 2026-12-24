# Proposta: redesenho da tela de Indicadores

Status: **aprovada por Tanilo em 16/12/2026 e implementada no mesmo dia.** A migração 047 fecha a leitura direta da foto da empresa pelo dono de risco, e a 048 cria a foto por área, que devolve a ele a tendência do próprio escopo.
**Substituída na tela pela UX-17h1 em 23/12/2026** (Riscos como núcleo, página 30; ver [conferência](ux-telas-centerline.md)). Continuam valendo a ordem por gravidade, a tendência pela foto diária e as migrações 047 e 048.
Mockup (dados sintéticos da homologação): [Redesenho da tela de Indicadores](https://claude.ai/artifact/QQCc3v3iQFkvoBDWdJ7QjF).

## 1. Por que mexer

No teste de 16/12/2026, Tanilo achou a tela pouco clara. Os problemas que a tela de hoje tem:

| Problema | Onde aparece | Princípio (só pelo número) |
|---|---|---|
| Não há resposta rápida a "como estamos?": é preciso ler 30 cards | Topo da página | ISO 9241-11 (eficiência), 9241-110 (adequação à tarefa) |
| Todos os vermelhos parecem iguais; o mais grave não se destaca | Selo "Crítico fora da meta" em 13 cards | 9241-110 (autodescrição), 9241-112 (prioridade da informação) |
| Card denso: código, nome, valor, objetivo, meta e recorte com fonte pequena | Todos os cards | 9241-112 (legibilidade), 9241-171 (tamanho do texto) |
| Só a foto do dia; não dá para saber se está melhorando | Todos os cards | 9241-110 (conformidade com a expectativa de quem reporta) |
| Grade com buracos: blocos de 1, 4 ou 5 cards em 3 colunas | Fim de cada bloco | 9241-161 (consistência do layout) |
| CISO e comitê viam os cards de Privacidade sem "Ver itens" e acharam que o dado estava zerado | Grupo Privacidade | 9241-110 (autodescrição). **Já corrigido no PR 103** com uma faixa explicativa |

## 2. O que muda (proposta)

1. **Resumo no topo.**
   - Um cartão "15 de 28 medidos fora da meta". Os 2 indicadores sem meta ou sem fonte (PRIV-01 e RISK-07) aparecem à parte, para não inflar a conta.
   - Um cartão por grupo, com críticos, fora da meta e na meta, em números e numa barra de três cores.
   - O cartão do grupo leva à seção dele.
   - Cor nunca sozinha: cada cor vem com ícone e texto (9241-171).
2. **"Atenção primeiro".**
   - Uma lista só com os vermelhos, do mais grave ao menos grave.
   - A ordem é por **itens críticos fora da meta** e, no empate, pela **distância da meta**.
   - Cada linha mostra código, nome, valor, críticos fora e a tendência.
3. **Tendência pela foto diária.**
   - Uma linha pequena com os últimos 30 dias, lida de `indicator_snapshots`, que é append-only e já existe desde a 043.
   - Leitor de tela ouve "Melhorando", "Piorando" ou "Estável".
   - Antes de 30 fotos, a linha mostra só os dias que já existem e avisa isso.
4. **Card mais leve.**
   - Ficam código, selo, nome, valor grande e uma linha de meta, com fonte de 14 a 16 px.
   - O objetivo da ficha sai do card e vai para o detalhe e para um texto de ajuda.
5. **Grade sem buracos.**
   - Em cada grupo entram só os cards fora da meta.
   - Os verdes e os informativos ficam recolhidos num cartão no fim da grade, que fecha a última linha.
   - Os blocos (Inventário, Exposição etc.) viram filtro, e não seção.
6. **Faixa do CISO e do comitê em Privacidade.** Já está no PR 103 e é mantida.

## 3. O que não muda

- Cálculo, faixas, metas, escopo por papel e permissões: a tela continua só lendo `privacy_indicators()` e `tprm_risk_indicators()`.
- CSV, detalhe por indicador e regra do CISO e do comitê (totais de Privacidade, sem lista).
- Nenhum componente de base novo. A revisão ampla de UX e o design system continuam no item "Revisão de UX com base na série ISO 9241" do ROADMAP.

## 4. Riscos e cuidados

| Risco | Cuidado |
|---|---|
| A tendência induz leitura errada quando a fórmula muda | Quebrar a linha quando `formula_version` muda e avisar no detalhe |
| A ordem "mais grave" esconde um indicador importante com poucos itens | A ordem é só da lista do topo. A grade de cada grupo continua completa, e o critério fica escrito na tela |
| O visitante (demo) não grava foto | A demo mostra a tendência só a partir das fotos que a equipe gravou; a carga sintética do passo 4 pode semear a série (com `is_demo`) |
| A tela mostra a tendência a quem não pode ver a lista | A série é de totais da empresa inteira, a mesma que todo membro já lê. O dono de risco vê a série da empresa só se a regra permitir; **proposta: o dono de risco não vê a tendência na v1**, porque a foto não é recortada por área |

## 5. Como aceitar

- Com os dados da homologação, o resumo responde "como estamos?" sem rolar a tela.
- Nenhum buraco na grade de 360 px a 1440 px.
- Checagem automática de acessibilidade sem erro grave; foco visível; cor sempre com ícone e texto.
- Testes de RBAC continuam passando; nenhuma consulta nova sem `security definer` e `search_path` vazio.

## 6. Decisões

1. Itens 1 a 5 da seção 2: aprovados por Tanilo em 16/12/2026.
2. Dono de risco sem tendência na v1. Tanilo pediu a foto por área já nesta rodada, e ela entrou no PR seguinte ao do redesenho (**migração 048**): foto imutável por indicador, área e dia, leitura restrita às áreas do dono de risco, e a tela soma as áreas dele. Indicadores em dias e informativos ficam sem tendência para ele, porque não somam entre áreas.
3. Achado ao implementar: a RLS da 043 deixava o dono de risco ler pela API a foto da empresa inteira (só totais). A **migração 047** fecha essa leitura.
4. Os blocos (Inventário, Exposição etc.) saíram da página: os cards de cada grupo aparecem do mais grave ao menos grave. O filtro por bloco fica para depois, se fizer falta.
