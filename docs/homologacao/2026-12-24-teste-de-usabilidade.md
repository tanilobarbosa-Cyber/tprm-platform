# Teste de usabilidade com o Claude no navegador

Roteiro: [roteiro-teste-de-usabilidade.md](../roteiro-teste-de-usabilidade.md). Parte 1 (Visitante), na homologação, só com dados sintéticos, feita por Tanilo em 24/12/2026 (horário de Brasília). O teste mostra se nomes e caminhos levam ao lugar certo; não substitui teste com pessoas.

| Parte e tarefa | Resultado | Cliques | Facilidade (1 a 5) | O que confundiu | Destino |
|---|---|---|---|---|---|
| 1.1 O que a plataforma faz e para quem (10h17) | Concluiu com dificuldade: o "para quem" foi dedução | 0 | 4 | A frase principal tem pouco destaque e "a empresa" é vago; "Eu aprovaria" parece aprovação real; siglas sem explicação (TPRM, ROPA, RIPD, scorecard); "centerline" sem complemento que diga o que é | Frase e palpite: corrigidos. Siglas: ROADMAP 24 |
| 1.2 Tour: por que vetado e por que ativo (10h18) | Concluiu com dificuldade: resposta certa, textos que confundiram | 7 | 3 | Ver a lista abaixo | Erros de informação: antes da demo |
| 1.3 Quem hospeda a folha e quem responde (10h29) | Concluiu com dificuldade: resposta certa (Xi Data Center, Gerente de TI fictício), com caminho errado | 7, um erro | 2 | Ver a lista abaixo | Link quebrado: antes da demo |
| 1.4 Dentro do limite de risco? Um exemplo (10h34) | Concluiu com dificuldade: resposta certa (não; 8 acima; Ni Assinaturas, 15 para limite 9), número que muda de tela para tela | 3 | 4 | Ver a lista abaixo | Números 8 e 10: antes da demo |
| 1.5 Indicador crítico fora da meta, e por quanto (10h38) | Concluiu com dificuldade: resposta certa (Riscos acima do apetite, 8 para meta 0) | 2 | 4 | Ver a lista abaixo | "4 limite 6" e 11 x 8 críticos: antes da demo |
| 1.6 Consigo mudar algo? Como sei? (10h40) | Concluiu | 6 | 5 | Ver a lista abaixo | ROADMAP |

## Detalhe da tarefa 1.2

Conferido no código: 
- **Erro de informação:** parada 6 diz "Cada falha que você viu chega aqui", mas o risco da parada 5 tem aceite válido e não entra no número (lib/demo/tour.ts).
- **Erro de informação:** ficha do fornecedor "Próxima reavaliação em 24/12/2028" x ficha da decisão "Vale até 22/06/2027 (próxima reavaliação)", que é o fim da exceção.
- **Erro de informação:** cadastro da Épsilon "Troca de arquivos, área RH" x tour "analisa dados de clientes" (carga).
- **Erro de informação:** "Residual igual ao inerente" com 16 antes e 12 hoje (ROADMAP item 23).
- Fim do tour manda usar "Rever o tour", mas o texto do botão some em janela com menos de 1024 px (demo-tour.tsx:129).

Só relato, a conferir na tela:
- Barra do tour cobre a justificativa do comitê na parada 3, em janela estreita; o texto não diz o motivo da exceção.
- A ficha não diz qual regra gerou o veto; os três domínios dizem "no máximo condicional A".
- Três selos juntos parecem aprovado e vetado ao mesmo tempo.
- Privacidade: o histórico do risco mostra ao visitante o nome da conta de administrador, e não um nome fictício. Decisão de Tanilo antes da promoção (checklist).

## Detalhe da tarefa 1.3

- **Falha confirmada no código:** "Ver em Privacidade" e "Ver achados" do Resumo (e "novo risco" em Mais ações) usam Link para a mesma página, e o componente Abas não troca de aba. Usar <a>, padrão da UX-17g2 (fornecedores/[id]/page.tsx 393, 525, 550).
- Lista e resumo do fornecedor não dizem que serviço ele presta; a busca é só por nome.
- Carga: "Hospedagem do sistema de folha" está em "Dados compartilhados" (demo_ropa.sql:68), e a Xi está como "Software on-premise".
- "Dono de negócio" pode ser lido como dono do fornecedor.
- Criticidade: "Sem alternativa ou plano de saída: Não" e, abaixo, "Fornecedor crítico sem plano de saída" (page.tsx:620, labels.ts:79).
- Início diz 24 fornecedores e a lista diz 26, sem explicar a diferença.

## Detalhe da tarefa 1.4

- **Erro de informação:** Início diz "8 acima do limite, de 32 abertos", e o Registro de riscos, um clique depois, "Abertos 36" e "Acima do apetite 10". A diferença são riscos aceitos (4, sendo 2 acima do limite), e nenhuma das telas diz. O cartão da Início abre a lista sem filtro.
- "Limite" na Início e "apetite" no Registro para a mesma coisa.
- O limite muda por assunto, e a lista não mostra o assunto.
- "Residual" é a nota do risco, sem escala (15 de 25).
- Título do risco é técnico, sem a consequência para o negócio (carga).

## Detalhe da tarefa 1.5

- "Privacidade 4 limite 6" induz ao erro: são 4 riscos acima da nota 6, e parece que 4 está dentro do limite.
- "Fornecedores críticos com decisão vigente": 7 de 11, e a Início e a lista mostram 8 críticos (conferido: o TPRM-01 conta crítico ou Tier 1, e o título só diz "críticos"; migração 048).
- 10 dos 13 indicadores fora da meta são críticos; a tela não diz o que torna um deles crítico nem por onde começar.
- "Núcleo" e "papel no tratamento" sem explicação.
- A tela mostra valor e meta, mas não a diferença.

## Detalhe da tarefa 1.6

- "Eu aprovaria" parece registrar decisão, logo abaixo do aviso de leitura.
- "Mais ações" do visitante só tem consultas; caixas de seleção em Fornecedores sem ação à vista.
- Solicitações vazia fala "Quando você pedir", e o visitante não pede.
- Minha conta: "a senha é cuidada pelo administrador" e "Para trocar, pedimos a senha atual", juntos.
- O teste leu as telas; não provou o bloqueio de gravação (isso é coberto pelos testes de RLS).
- E-mail em Minha conta é o da própria pessoa: sem ação.

## Conclusão da Parte 1

As 6 tarefas foram concluídas, com facilidade média de 3,7 em 5: 1 sem dificuldade e 5 com texto que confundiu ou caminho errado.

**Corrigido antes da demo** (SPEC 2.49; falta conferir na homologação depois do merge):

| O que estava errado | Como ficou |
|---|---|
| "Ver achados", "Ver em Privacidade" e "Registrar risco" não trocavam de aba | Abrem a aba certa |
| "Acima do limite" valia 8 na Início e 10 no Registro | Uma conta só: risco aberto acima do limite e sem aceite válido. O cartão da Início abre essa lista |
| "4 limite 6" nos indicadores parecia dentro do limite | "4, acima da nota 6" |
| TPRM-01 dizia "críticos" e contava também Tier 1 | O título diz "críticos ou Tier 1" |
| Lista de fornecedores somava encerrado sem avisar | "25 fornecedores, 7 críticos, 1 encerrado" |
| "Vale até" chamava o fim da exceção de próxima reavaliação | "(fim da exceção)" |
| O veto não dizia o motivo | "Vetado: nota 36, abaixo de 51, o mínimo para aprovar com condições" |
| Parada 6 do tour dizia que toda falha entra no número | Diz que o risco aceito sai da conta enquanto o aceite vale |
| Parada 3 não dizia por que houve exceção | Trocar de fornecedor leva tempo, e há plano de correção |
| "Eu aprovaria" parecia aprovação real | "É só um palpite: não aprova nem grava nada." |
| O fim do tour citava um botão sem texto na tela | Cita a bússola, e o texto do botão aparece em mais larguras |
| "Residual igual ao inerente" com a nota já reduzida | A ficha esconde a frase quando ela não vale mais |
| Épsilon, Xi e Beta com serviço errado no cadastro | `demo_ropa.sql` corrigida |

**Fica para depois da demo:** ROADMAP, itens 24 a 30.

## Depois do merge das correções (PR 211, 30/12/2026)

| Passo | Resultado |
| --- | --- |
| Rodar `demo_ropa.sql` de novo no SQL Editor | Ok (19h13): 5 operações e 5 vínculos com fornecedor (ROPA-003 a ROPA-007; 0, 1, 2, 2 e 0) |
| Conferir como visitante a conta de "acima" | Ok (20h18): Início com 15 acima do limite, de 40 abertos sem aceite; Registro com 15 na aba "Acima do apetite", 44 abertos e 4 com aceite valendo |
| Textos novos na Início | Ok: "É só um palpite: não aprova nem grava nada." e Épsilon com "Análise de dados de clientes" |
| Links "Ver achados" e "Ver em Privacidade" | Conferidos no ambiente local; na homologação, junto do reteste por perfil |
