# Telas, menu e avisos da Centerline

Status: **aprovada por Tanilo em 21/12/2026.** UX-0a aplicada em 22/12/2026 (marca, cores, selos e menu) e UX-0b em 22/12/2026 (componentes de aviso, confirmação, erro de campo e tela vazia; axe automático em todo PR); o restante segue as fatias abaixo. Complementa a [identidade Centerline](identidade-centerline.md).

- **Desenho:** [`centerline/telas-centerline.pdf`](centerline/telas-centerline.pdf), 70 páginas com dados sintéticos. A última é o mapa.
- **Regra para telas novas:** [`../padrao-de-telas.md`](../padrao-de-telas.md).
- **Como foi medido:** app rodando localmente com 66 migrações e a carga da demo, 43 capturas, verificador axe e os papéis todos. Não houve teste com usuários reais nem com leitor de tela.

## Menu aprovado

| Grupo | Itens |
|---|---|
| (topo) | Início, Indicadores |
| Terceiros (TPRM) | Solicitações, Fornecedores, Avaliações, Questionários, Achados e planos, Decisões |
| Privacidade (LGPD) | Operações (ROPA), Triagens de RIPD |
| Riscos | Registro de riscos, Aceites de risco, Apetite de risco |
| Governança | Biblioteca de controles, Modelo do scorecard, Trilha de auditoria |
| Administração | Áreas e pessoas, Visitantes da demo |

Terceiros é o módulo, fornecedor é o cadastro. Os endereços das páginas não mudam. "Em breve" sai do menu. Item de tela que ainda não existe só entra no menu quando a tela existir.

## Itens aprovados

Esforço estimado: P até meio dia, M um a dois dias, G mais que isso.

### Prioridade 1, antes da demo

| Nº | Item | Esforço | Fatia |
|---|---|---|---|
| 1 | Erro no envio não apaga o que foi digitado | M | UX-2 |
| 2 | Revisão com um botão que salva todos os pareceres | M | UX-2 |
| 3 | Confirmação no que não tem volta (decidir, concluir, iniciar revisão) | P | UX-2 |
| 4 | Motivo obrigatório ao devolver o questionário | M | UX-1 |
| 5 | Datas no horário de Brasília | P | UX-1 |
| 6 | Mensagens de retorno só por código de uma lista fixa | M | UX-1 |
| 7 | Nomes e grupos do menu | P | UX-0 (feito na UX-0a; "Achados e planos" e "Decisões" entram no menu quando as telas existirem) |
| 8 | Esconder de cada papel o que ele não pode fazer | M | UX-1 |
| 9 | Contraste dos selos | P | UX-0 (feito na UX-0a) |
| 10 | Corte em tela pequena e no zoom de 400% | P | UX-4 |
| 11 | Tirar linguagem de desenvolvimento das telas | P | UX-4 |
| 12 | Avisar quando o tier muda | P | UX-2 |
| 13 | Dizer quais pareceres faltam, com link | P | UX-2 |
| 14 | Carga da demo sem carta aprovada sem assinatura | P | UX-1 |
| 33 | Avisar o fornecedor quando o questionário volta | P | UX-3 |
| 34 | Avisar CISO e comitê sobre o que espera por eles | M | UX-3 |
| 35 | E-mails com a marca, assunto com prazo e um botão só | M | UX-3 |

### Prioridade 2, antes da demo (mudou em 22/12/2026)

15 enviar questionário a partir da ficha (M); 16 ficha com próximo passo e abas (G); 17 Início com as tarefas de cada papel (G); 18 tela de Achados e planos (M); 19 tela de Decisões (M); 20 cadastro em etapas (M); 21 aviso de fornecedor repetido (P); 22 decisão no topo do perfil (M); 23 trilha legível e com exportação (M); 24 menu e cabeçalho fixos (P); 25 Biblioteca por assunto (M); 26 um só vocabulário (P); 36 Minha conta (M); 37 questionário com uma seção por vez (M); 38 complemento por pergunta (G); 39 ficha própria do risco (M); 40 visões salvas e ações em lote (M); 41 aviso antes de vencer decisão, aceite ou exceção (M).

### Prioridade 3, antes da demo (mudou em 22/12/2026)

27 área de clique de 24 px (P); 28 página 404 em português (P); 29 ajuda no acesso (M); 30 tabela que rola pelo teclado (P); 31 "Pular para o conteúdo" (P); 32 Áreas e pessoas só em leitura (M).

## Riscos e como tratar

| Risco | Tratamento | Onde |
|---|---|---|
| Devolução sem motivo deixa a trilha sem o porquê | Motivo obrigatório, gravado na trilha | Item 4 |
| A mesma ação aparece em dias diferentes conforme a tela | Horário de Brasília em todas; prazo sem hora não é convertido | Item 5 |
| Aprovador não sabe que há exceção esperando | Aviso na plataforma e por e-mail, sem aprovar por link | Item 34 |
| E-mail vira canal de golpe | Código fora do assunto; aprovação só dentro da plataforma; nunca pedir código por telefone | Item 35 |
| Modelo do e-mail de código fica no painel do Supabase, fora do Git | Guardar cópia no repositório e conferir na promoção | UX-3 |
| Quem perde o celular fica sem acesso | Segundo app autenticador cadastrado antes. Códigos de reserva só depois de confirmar o suporte do Supabase | Itens 29 e 36 |
| Troca de MFA ou de senha por outra pessoa | Pedir o fator atual e avisar por e-mail | Item 36 |
| Exportar a trilha leva dado pessoal para fora | Só admin e auditor; a exportação também vai para a trilha | Item 23 |
| Ação em lote aprova o que ninguém leu | Lote nunca decide, aceita risco nem aprova exceção | Item 40 |
| Rascunho salvo no navegador expõe dados | Rascunho no servidor, ou só em memória da página | Item 1 |
| Arquivo do fornecedor com instrução escondida para a IA | IA só sugere, cita o trecho e nunca muda a nota; dado real não vai para o plano gratuito | I5 |
| App com dois visuais ao mesmo tempo | Marca, cores e menu entram juntos na UX-0 | UX-0 |
| Dizer que cumpre WCAG sem ter provado | Só afirmar depois do axe sem falha e da passada com leitor de tela | UX-4 |

## Fatias de aplicação

Uma fatia por PR, na homologação primeiro. Tudo dentro da etapa 5.3, depois da D1.

| Fatia | O que entra | Aceite |
|---|---|---|
| UX-0 Base | Tokens, marca, fontes, nomes do menu em um arquivo só, componentes de aviso, confirmação, erro de campo e tela vazia; axe automático | Título de cada tela igual ao menu, por teste; axe sem falha grave nas telas principais |
| UX-1 Segurança e trilha | 4, 5, 6, 8, 14 | Teste de recusa por papel; motivo na trilha; base `data-sem-fuso` zerada |
| UX-2 Não perder trabalho | 1, 2, 3, 12, 13 | Erro de servidor mantém os campos; confirmação no que não tem volta |
| UX-3 E-mails e avisos | 33, 34, 35 | 12 e-mails iguais ao desenho; cada aviso chega só a quem deve |
| UX-4 Leitura e celular | 10, 11 | Sem corte a 320 px; base `termo-tecnico` zerada; passada com leitor de tela |
| UX-5 a UX-17, antes da demo (decisão de Tanilo em 22/12/2026) | Prioridades 2 e 3 (ordem no ROADMAP 5.3) | Uma tela por PR; print ao lado da página do desenho (claro e escuro); diferença só com motivo escrito |

## Tour do visitante, 2ª versão (24/12/2026)

Motivo: Tanilo fez o tour da UX-17i2 na homologação e não gostou. A tela do passo 3 parava longe do risco citado, o passo 4 mostrava um risco sem motivo registrado, a história usava dois fornecedores e o cartão cobria a tabela. Desenho novo aprovado por ele em 24/12/2026; substitui as páginas 50 e 51.

| Item | Referência | O que fizemos |
|---|---|---|
| Quem escolhe começar termina mais | [Chameleon](https://www.chameleon.io/blog/mastering-product-tours) (dado de quem vende a ferramenta): 67% de conclusão contra 31% nos que abrem sozinhos após um tempo | O tour não abre sozinho: começa pelo palpite na Início |
| Poucos passos | Mesma página: 74% com 4 passos e 16% com 7 ou mais | Seis paradas, para passar pelos três módulos e pelos indicadores (pedido de Tanilo). Fica acima do ideal, com motivo |
| Texto curto | [Navattic](https://www.navattic.com/blog/best-practices-building-interactive-demos): 25 a 30 palavras por passo | No máximo 30 palavras por parada, conferido em teste |

Decisões:
- **Um caso só, a Épsilon:** ela respondeu "Sim", a própria prova mostrou o contrário, o cálculo vetou e o comitê abriu exceção.
- **Palpite antes da resposta:** ideia nossa, sem referência de mercado. Fica no navegador, nada vai para o banco.
- **Barra no rodapé** em vez de cartão: a página ganha o mesmo espaço embaixo, e o destaque fica na área livre (WCAG 2.4.11).
- **Tema claro para quem nunca escolheu**, com sol e lua no topo. "Igual ao sistema" continua em Minha conta.
- "O que aconteceu por último" saiu da Início do visitante: dado de teste aparecia em destaque e não ajudava a decidir.

## Conferência com o mercado da UX-17i2 (23/12/2026)

Motivo: visita guiada e fim da visita, páginas 50 e 51 do desenho.

| Item | Referência | O que fizemos |
|---|---|---|
| Tour curto, com texto curto em cada passo | [Elastic UI, guia de tour](https://eui.elastic.co/pr_8515/new-docs/docs/display/tour/guidelines): quanto mais passos, menos gente termina | Cinco passos, e o primeiro texto ficou menor |
| Sair e recomeçar quando quiser | Mesma página: botão de pular no rodapé do passo e tour que pode ser reiniciado | "Pular", Esc, "Continuar" ao sair da tela e "Rever o tour" no topo |

Diferenças do desenho, com motivo:
- O cartão do tour fica no canto da tela, e não ao lado da lista, porque acompanha a pessoa pelas cinco telas.
- "O que aconteceu por último" não usa a trilha de auditoria, que o visitante não pode ler. São datas que ele já vê nas fichas.
- O texto do fim fala do fornecedor crítico ao risco encerrado, que é o que o tour mostra; ele não passa pelo pedido de contratação.
- Os nomes dos três pontos são links, para levar à tela.

## Conferência com o mercado da UX-17i1 (23/12/2026)

Motivo: portal do fornecedor, páginas 40 e 45 do desenho.

| Item | Referência | O que fizemos |
|---|---|---|
| Avaliações e pendências do fornecedor no mesmo portal, com documento anexado à resposta | [ServiceNow, Third-party portal](https://www.servicenow.com/docs/r/governance-risk-compliance/third-party-risk-management/vendor-portal.html): o contato responde às avaliações atribuídas e envia documentos de apoio | Questionário e correção na mesma lista, por prazo, com o próximo passo no topo |
| A equipe escolhe o que o fornecedor vê | Mesma página: a pendência só aparece com "Visible in third-party portal" marcado | A 095 respeita `visible_to_vendor`, e o que é interno não sai do banco |

Diferenças do desenho, com motivo:
- A etapa 1 é "Correção pedida", não "Plano combinado": o app não tem a troca de plano com o fornecedor (ROADMAP, item 19).
- Sem "Pedir mais prazo": é regra nova (ROADMAP, item 18). A tela diz para falar com o analista.
- O bloco "O que foi combinado" não aparece: não há esse texto no banco. No lugar, a tela mostra a pergunta que originou o pedido e o que costuma comprovar.
- São até 5 arquivos por correção, e não 3: é o limite que o banco já usa.
- "Já enviado" no lugar de "Já concluído", porque inclui o que ainda está em análise.

## Conferência com o mercado da UX-17h5 (23/12/2026)

Motivo: Visitantes da demo, página 38 do desenho. Acesso de gente de fora com prazo, como convidado (guest) em diretório corporativo.

| Item | Referência | O que fizemos |
|---|---|---|
| Convite que ninguém usou pode ser refeito | [Microsoft Entra, convidar usuário externo](https://learn.microsoft.com/en-us/entra/external-id/add-users-administrator): convite pendente tem "Resend invitation" | Aba Convites abertos, com a mensagem pronta; convite vencido ganha "Convidar de novo" (a 094 corrige o banco, que recusava) |
| Acesso com prazo, que acaba sozinho se ninguém estender | [Microsoft Entra, acesso de usuários externos](https://learn.microsoft.com/en-us/entra/id-governance/entitlement-management-external-users): o acesso expira pela política e a pessoa é bloqueada | De 1 a 30 dias, "Faltam N dias" na lista, Renovar e Encerrar na linha, aba Encerrados |

Diferenças do desenho, com motivo:
- A mensagem diz até quando o convite vale e quantos dias de acesso a pessoa terá, e não a data final do acesso: o prazo só começa a contar no primeiro acesso.
- O painel do convite abre na aba Convites abertos, ao lado do convite a que pertence.
- Renovar pede os dias numa janela, para o administrador não estender sem escolher o prazo.

Página 37 (Áreas e pessoas): já estava alinhada desde a UX-15c. As duas partes que faltam (aba "Revisão de acessos" e escolher quem recebe com motivo ao desativar) são função nova e estão no item 9 da lista "Depois da demo".

## Conferência com o mercado da UX-17h4 (23/12/2026)

Motivo: proposta de mudança do modelo com o efeito antes da decisão, página 35 do desenho.

| Item | Referência | O que fizemos |
|---|---|---|
| Simular a mudança de regra com dados que já existem | [IBM ODM, teste e simulação](https://www.ibm.com/docs/SSQP76_8.5.1/com.ibm.odm.dserver.rules.designer.test/topics/tpc_testsimulation.html): análise "e se" para avaliar o impacto de mudar regras, em geral com histórico | "Se fosse aplicada hoje", com as respostas e os pareceres reais de cada fornecedor com decisão vigente |
| Quem propõe não aprova; versão e motivo guardados | Já conferido na D1 ([decisão explicável](decisao-explicavel-fornecedor.md)) | Regras do banco mantidas (067): CISO propõe, comitê decide |

Diferenças do desenho, com motivo:
- A proposta fica na aba Propostas, e não em uma página à parte. O aviso do sino e os e-mails já enviados levam para lá, e só existe uma proposta por vez.
- "Ver a simulação completa" abre na própria tela, com nota e veredito de hoje e da proposta por fornecedor.
- A simulação compara a nota exata. Uma subida de 85,9 para 86,0 conta, porque pode mudar o veredito.
- Para o CISO que propôs, no lugar da decisão aparece "Cancelar a proposta".

## Conferência da UX-17h3 (23/12/2026)

Motivo: Modelo do scorecard, página 34 do desenho. A tela mostra as mesmas regras de antes, já comparadas com o mercado na D1 ([decisão explicável](decisao-explicavel-fornecedor.md)): versão com aprovação separada, histórico que não se apaga e versão gravada em cada decisão. Esta fatia só muda a ordem e a leitura. A comparação sobre simular o efeito antes de aprovar fica na fatia da página 35.

Diferenças do desenho, com motivo:
- "Como a nota é calculada" fica embaixo, em blocos fechados: conferência, controles, conceitos, limites e bloqueios. O desenho não os mostra, e o auditor precisa deles. O bloco da conferência abre sozinho quando algo não confere.
- A revisão anual do comitê (TPRM-11) fica no cartão da versão, porque é lá que se vê se ela está em dia.
- "Propor mudança" só aparece para o CISO, sem proposta pendente e com o modelo conferido. É a regra do banco. No desenho, o botão aparece para o analista.
- "Decisões que a regra atual mudaria" só aparece quando existe alguma.

## Conferência com o mercado da UX-17h2 (23/12/2026)

Motivo: detalhe do indicador, página 31 do desenho, aprovado por Tanilo em 23/12/2026 junto com a página 30. Fontes: as páginas lidas para a UX-17h1 e a ficha dos indicadores do projeto. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Limite, histórico e clique até o dado | [Onspring, KRI para a diretoria](https://onspring.com/how-to-present-kris-effectively-to-your-board-a-coaching-guide/feed/) | Número de hoje, barras contra a meta e a lista que explica o número |
| Métrica com dono | [ServiceNow, métricas no IRM](https://www.servicenow.com/docs/r/zurich/governance-risk-compliance/grc-risk-management-workspace/using-metrics-in-irm.html) | "Quem responde" e "Quem acompanha", com a frequência, em todos os 31 |
| Fórmula, responsáveis e frequência | ISO/IEC 27004 e NIST SP 800-55, já usadas na ficha do projeto (`indicadores-privacidade.md`) | "Como é calculado" em uma frase, conferida com o que o banco conta |

Diferenças do desenho, com motivo:
- Uma barra por dia até haver 2 meses de história; depois, uma por mês (6 meses). A plataforma só guarda medidas desde dezembro de 2026, e mês vazio seria dado inventado.
- A última barra usa o número de hoje, igual ao número grande. O dono de risco vê a soma das áreas dele, e a tela avisa que ela pode diferir do número dele.
- Colunas Item e Situação para todos, em vez de colunas por indicador (Severidade, Venceu, Com quem): são 31 listas diferentes, e a situação já diz isso em palavras.
- O botão leva à ficha onde se resolve ("Abrir o risco", "Abrir a operação"). "Cobrar" e "Validar" ficam na ficha, com as confirmações de lá.
- Linha sem destino certo (nome repetido ou fora do que a pessoa lê) fica sem botão.
- CISO e comitê seguem sem a lista de Privacidade, na tela e no CSV (o banco recusa).

## Conferência com o mercado da UX-17h1 (23/12/2026)

Motivo: Indicadores, página 30 do desenho. Tanilo pediu em 23/12/2026 números certos, boas práticas de mercado e a tela pensada no risco como núcleo, com os dois módulos (Privacidade e Terceiros). O desenho novo foi aprovado por ele em card no mesmo dia, antes do código. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Risco contra o apetite em primeiro lugar | [SmartSuite, painel de apetite para executivos](https://www.smartsuite.com/grc-foundation/executive-board-reporting/how-to-build-a-risk-appetite-dashboard-for-executives) (faixa por assunto, tendência e detalhe por clique; lida em parte); [Milliman, desenho e relato de KRI](https://in.milliman.com/-/media/milliman/pdfs/2020-articles/articles/11-17-20-kri-design-considerations-reporting.ashx) (faixas ligadas ao apetite) | Bloco Riscos no topo: riscos acima do apetite, abertos por assunto com o limite de cada um, e o risco mais alto pelo nome |
| Poucos números primeiro, o resto embaixo | Milliman (excesso de KRI pesa no relato); [Onspring, KRI para a diretoria](https://onspring.com/how-to-present-kris-effectively-to-your-board-a-coaching-guide/feed/) (destacar de três a cinco) | Cada módulo mostra só os 3 mais graves; os 31 ficam nas abas |
| Limite ao lado do valor, tendência e clique até o dado | Onspring (limite claro, histórico, clique que abre o dado); [ServiceNow, métricas no IRM](https://www.servicenow.com/docs/r/zurich/governance-risk-compliance/grc-risk-management-workspace/using-metrics-in-irm.html) (tendências, exceções e limites estourados) | Meta em palavras embaixo do valor; tendência a partir de 3 medidas; o link diz quantos itens abre ("Ver os 8 riscos") |

Diferenças do desenho, com motivo:
- Bloco Riscos e os dois módulos acima das abas: pedido de Tanilo (risco como núcleo).
- Selo "Crítico fora da meta" ou "Fora da meta" no cartão: a cor sozinha não diz a gravidade.
- Tabela "Ainda sem número", com o motivo: indicador sem dado não pode parecer "na meta".
- A abertura por assunto só aparece quando soma igual ao número oficial do banco (RISK-03). Se não bater, a tela mostra só o número oficial, nunca dois números diferentes.
- "O mesmo risco pode ser de Privacidade e de um fornecedor": os dois módulos não somam o total, e a tela diz isso.
- CISO e comitê seguem vendo só os totais de Privacidade; o cartão mostra o que o indicador mede, sem nomes.
- "Quem responde" e "quem acompanha" (ServiceNow, dono da métrica) ficam no detalhe, página 31 (UX-17h2).

## Conferência com o mercado da UX-17g9 (23/12/2026)

Motivo: Apetite de risco, página 29 do desenho. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Limite por assunto em palavras e quantos riscos passam dele | [ISO 31000](https://www.iso.org/standard/65694.html) (critérios de risco definidos pela direção); [NIST IR 8286](https://csrc.nist.gov/pubs/ir/8286/final) (apetite e tolerância ligados ao registro de riscos) | Tabela Assunto, Limite, Acima dele (mesma conta da visão `risk_register`, 025, com link para o Registro), O que isso quer dizer e Revisão |
| Mudança proposta com o efeito à vista | Fluxo da 025 (o CISO propõe, o comitê aprova, quem propôs não aprova) | Aviso no topo "O CISO propôs reduzir X de A para B" com quantos riscos passam a ficar (ou deixam de ficar) acima do limite; abas Vigente, Propostas e Histórico; "Propor mudança" só para o CISO |

Diferenças do desenho, com motivo:
- "Aprovado por" saiu da tabela do vigente e ficou no Histórico, que mostra quem propôs e quem decidiu cada versão.
- Proposta que não muda o número (só a declaração ou a revisão) diz "O limite não muda" em vez de "de 6 para 6".
- "Acima dele" abre o Registro de riscos na aba Acima do apetite (sem filtro por assunto, que é função nova).

## Conferência com o mercado da UX-17g8 (23/12/2026)

Motivo: Aceites de risco, página 28 do desenho. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Fila de quem assina, com o pedido ao lado | [ServiceNow IRM: risk response](https://www.servicenow.com/community/grc-articles/risk-response-in-irm-risk-management/ta-p/3511939) (aceite com aprovação e prazo); padrão de lista e detalhe da página 4 (Decisões, UX-8) | Abas Esperando você, Vigentes, Vencem em 30 dias e Histórico; lista à esquerda e o aceite aberto à direita com risco hoje, limite aceito, validade, motivo e o que reduz o risco até lá |
| Assinatura por alçada, imutável | [NIST SP 800-37 Rev. 2](https://csrc.nist.gov/pubs/sp/800/37/r2/final) (aceite por quem tem autoridade); regras da 003, 021 e 025 | Lista de assinaturas com quem e quando, "Falta você", "Assinar o aceite" e "Recusar com motivo" (mínimo 10 caracteres, checado também no banco). Funciona para risco de qualquer origem, inclusive privacidade |

Diferenças do desenho, com motivo:
- "Esperando você" lista todo pedido em aberto, para quem não assina acompanhar; o número da aba conta só os que esperam a assinatura da pessoa.
- A tabela "Todos os aceites" virou as abas Vigentes e Histórico, com "Ver a carta de aceite" no detalhe.
- "Quedas de risco esperando você" (CISO e comitê) fica acima das abas: é outra fila de aprovação que já existia nesta tela.

## Conferência com o mercado da UX-17g7 (23/12/2026)

Motivo: Ficha do risco, página 27 do desenho, e os cartões do Registro de riscos (página 26) que Tanilo aprovou em card em 23/12/2026 ("Sim, 4 cartões e selo"). Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Revisar e encerrar onde o risco está, qualquer que seja a origem | [ServiceNow IRM: risk response](https://www.servicenow.com/community/grc-articles/risk-response-in-irm-risk-management/ta-p/3511939) (o risco é tratado na própria ficha); [ISO 31000](https://www.iso.org/standard/65694.html) (monitoramento e análise crítica contínuos) | "Revisar o risco" e "Encerrar o risco" na ficha, com as mesmas regras do banco (`review_risk` da 072 e `close_vendor_risk` da 073). Antes só existiam na ficha do fornecedor, e o risco de privacidade (sem fornecedor) não tinha onde ser revisto |
| Aceite com prazo e renovação visível | [NIST SP 800-37 Rev. 2](https://csrc.nist.gov/pubs/sp/800/37/r2/final) (aceite de risco por quem tem autoridade, com reavaliação contínua) | Cartão "Aceitos com carta" com "M aceitos 2 vezes ou mais" e "K vencem em 30 dias", e o selo "aceito N vezes" na linha. Conta só aceites decididos (aprovado, vencido, invalidado) |
| Números grandes clicáveis acima da lista | Padrão de painéis de risco (OneTrust e ServiceNow mostram contadores que filtram a lista) | 4 cartões: Abertos, Acima do apetite (em destaque), Aceitos com carta e Pedem ação. Cada um abre a aba certa |

Diferenças do desenho, com motivo:
- Aceitar não aparece na revisão: o banco recusa (072); aceitar passa pelo fluxo de aceite com alçada. A opção mostra "manter" quando o risco já está aceito.
- Sem prazo na revisão: `review_risk` não muda o prazo. O risco de privacidade nasce sem prazo, então a linha mostra "Ver o que falta" e a ficha explica de onde vem o prazo. Revisão com prazo vai para depois da demo (ROADMAP, item 13).
- Subir a alçada na 2ª renovação do aceite (a "exceção perpétua" que Tanilo levantou) é regra nova no banco: vai para depois da demo (item 13). A tela já mostra quantas vezes o risco foi aceito.

## Conferência com o mercado da UX-17g6 (23/12/2026)

Motivo: Registro de riscos, página 26 do desenho. Sem migração. Tanilo pediu em 22/12/2026 o total "N riscos, N acima do apetite" acima da tabela.

| Item | Referência | O que fizemos |
|---|---|---|
| Uma lista para todos os módulos, com resposta e dono | [OneTrust: risk register](https://www.onetrust.com/glossary/risk-register/); [Drata: risk register](https://help.drata.com/en/articles/11690245-understanding-the-drata-risk-register) (risco, dono, residual, tratamento) | Colunas Risco (com fornecedor ou triagem de origem e dono), Origem com a cor do módulo, Residual, Resposta e Próximo passo |
| Resposta com prazo | [ServiceNow IRM: risk response](https://www.servicenow.com/community/grc-articles/risk-response-in-irm-risk-management/ta-p/3511939) (tratar, aceitar, evitar, transferir, com prazo) | "Tratar até", "Aceitar até", prazo vencido e aceite vencido em destaque; nada novo no banco (visão risk_register da 025) |
| Total e recortes | Pedido do Tanilo; regras da 021 e da 025 | "N riscos abertos, N acima do apetite" e o que pede ação (sem dono, revisão vencida, aceite vencido); abas Abertos, Acima do apetite, Aceites que vencem (30 dias) e Encerrados |
| Exportar | Mesmo padrão do CSV das Operações (UX-17g) | Exportar CSV com MFA, a mesma RLS da tela e o acesso registrado para visitante e auditor |

Diferenças do desenho, com motivo:
- Sem "Novo risco": risco nasce do fluxo de origem (ficha do fornecedor, triagem de RIPD) e criar risco solto é função nova (fica para depois da demo, junto da origem "Registro manual").
- Sem "Sem resposta" e "Definir": no banco a resposta nunca fica vazia (padrão "tratar"). O destaque vai para o que falta de fato: "Definir dono", "Definir prazo" e "Revisar aceite".
- O botão da linha abre a ficha do risco, onde ficam o plano, o aceite e a revisão (página 27).
- Os filtros de origem, nível e status e os sete números do topo saíram: as abas e a linha do total cobrem os mesmos recortes, como no desenho.
- O dono aparece na linha de baixo do risco (o desenho não mostra), porque risco sem dono é ponto de auditoria.

## Conferência com o mercado da UX-17g5 (23/12/2026)

Motivo: Triagem de RIPD, página 25 do desenho. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Resultado na hora, com a regra explicada | Resolução CD/ANPD nº 2/2022, art. 4º; OneTrust e TrustArc (triagem que já mostra se a avaliação completa é necessária) | Quadro "Resultado (prévia)" recalculado a cada marcação, com a mesma conta da coluna gerada da 037; o que vale é o que o banco grava |
| Quem conclui e trilha | Regra da 037 (só o Encarregado conclui com parecer; concluída não muda) | Parecer e data no quadro da triagem concluída; "Ver o risco aberto" leva à ficha do risco |

Diferenças do desenho, com motivo:
- Sem botão "Enviar ao Encarregado": o banco só tem rascunho e concluída (037) e não há aviso para o Encarregado nesse passo. O rascunho já aparece para ele na aba "Para concluir"; um aviso no sino seria função nova (lista pós-demo).
- O passo "O RIPD fica como tarefa, com prazo" não entrou: hoje o alto risco abre um risco no registro, não uma tarefa de RIPD. O prazo fica no plano de tratamento do risco.
- Os critérios mantêm o texto completo da resolução com exemplo, não a versão curta do desenho.

## Conferência com o mercado da UX-17g4 (23/12/2026)

Motivo: Triagens de RIPD, página 24 do desenho. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Fila do que falta, não só o histórico | OneTrust e TrustArc (avaliações de privacidade com estados "em andamento" e "a revisar" e o responsável de cada uma); PRIV-02 (operação viva sem triagem concluída) | Aba "Para concluir" com rascunhos e operações vivas sem triagem; coluna "Com quem" |
| Motivo do resultado à vista | Resolução CD/ANPD nº 2/2022, art. 4º (um critério geral e um específico) | Coluna Motivo com os critérios marcados; sem alto risco, diz qual lado faltou |
| Quem conclui | Resolução CD/ANPD nº 2/2022 e a regra da 037 (só o Encarregado conclui com parecer) | "Encarregado, para concluir" no rascunho; o Encarregado vê "Concluir" |

Diferenças do desenho, com motivo:
- "Nova triagem" leva à lista de Operações (ROPA): a triagem nasce de uma operação (037), então primeiro se escolhe qual. Na aba "Para concluir", cada operação sem triagem já tem "Fazer triagem".
- Resultado do rascunho aparece como "Alto risco (rascunho)": o banco calcula na hora, mas só vale depois do parecer.
- Papéis que não leem o ROPA (CISO, comitê) não veem as operações sem triagem, só as triagens.

## Conferência com o mercado da UX-17g3 (23/12/2026)

Motivo: Nova operação, página 23 do desenho. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Registro por perguntas guiadas, não formulário longo | OneTrust Data Mapping (levantamento por questionário que vira o registro da atividade); [modelo de ROPA simplificado da ANPD para agentes de pequeno porte](https://www.mayerbrown.com/pt/insights/publications/2023/06/anpd-publishes-record-of-processing-activities-ropa-template-for-small-processing-agents) (2023), com os mesmos blocos: o que é, titulares e dados, base legal e retenção, compartilhamento e transferência | Quatro etapas com rascunho na aba, como o cadastro de fornecedor (UX-10) |
| Base legal conforme o tipo de dado | LGPD arts. 7º e 11 | A etapa 3 esconde as bases que o banco recusaria (contrato, legítimo interesse e crédito com dado sensível; prevenção à fraude sem dado sensível) |
| Aviso de RIPD | Resolução CD/ANPD nº 2/2022, art. 4º (alto risco = um critério geral e um específico) | "Pode pedir RIPD" com dado sensível ou de criança, sem afirmar que vai pedir |
| Terceiros na criação | LGPD art. 37 e 39 (operador) | Fornecedores marcados na etapa 4 já saem ligados; só aparecem os que têm o papel no tratamento classificado, porque o banco recusa os outros |

Diferenças do desenho, com motivo:
- Os grupos da etapa 2 usam as categorias do banco (com "Navegação", "Localização" e "Outros sensíveis"), não só as oito do desenho, para não perder o que a 036 aceita.
- A etapa 4 também pede transferência internacional e medidas de segurança, que estavam no formulário antigo e no modelo da ANPD.
- O rascunho fica só na aba (sessionStorage), não no servidor: some ao fechar a aba ou ao registrar.

## Conferência com o mercado da UX-17g2 (23/12/2026)

Motivo: ficha da operação, página 22 do desenho. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Ficha em leitura, edição por botão | OneTrust Data Mapping (registro de atividade com abas de leitura e "Edit"); padrão já usado em Áreas e pessoas (UX-15c) | Leitura primeiro; "Editar" abre o formulário, que fica recolhido |
| Próximo passo no topo | ICO, prestação de contas (registro mantido e revisado); Resolução CD/ANPD nº 2/2022 (triagem de alto risco) | Mesma ordem da lista: triagem que falta, revisão anual vencida, depois o registro que o PRIV-01 cobra (teste de balanceamento ou prova do consentimento) |
| Terceiros e riscos ligados | LGPD arts. 37 e 39 (operador); OneTrust (atividade ligada a fornecedores e avaliações) | Cartão Terceiros com papel no tratamento e tier; cartão RIPD e riscos com a triagem e o risco aberto por ela |

Diferenças do desenho, com motivo:
- O próximo passo só tem botão quando o papel pode fazer a ação (o Administrador vê o texto sem botão, porque não edita o ROPA nem faz triagem).
- "Histórico" leva à trilha da operação, que só o admin e o auditor leem (064); os outros papéis veem a explicação.
- Os campos de teste de balanceamento e de prova do consentimento aparecem na ficha quando a base legal pede, porque contam no PRIV-01.

## Conferência com o mercado da UX-17g (23/12/2026)

Motivo: lista de Operações (ROPA), página 21 do desenho. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Registro vivo, revisado em ciclo | ICO, quadro de auditoria de prestação de contas ("records of processing and lawful basis": revisão regular e registro de quem revisou); OneTrust Data Mapping (inventário com revisão periódica e avaliação disparada pelo registro) | Revisão anual, a mesma regra do indicador PRIV-07 (12 meses); a coluna Revisão mostra a data ou "Venceu há N dias", e a aba Para revisar junta as vencidas |
| Triagem de impacto ligada à operação | OneTrust (avaliação de limiar antes do DPIA); Resolução CD/ANPD nº 2/2022 | "Falta a triagem de RIPD" e o botão "Fazer triagem" quando a operação viva não tem triagem concluída (regra do PRIV-02) |
| Recorte por dado sensível | LGPD art. 11 e art. 14; prática de inventário por categoria de dado | Aba Com dado sensível, que inclui dado de criança e adolescente |
| Exportar o registro | LGPD art. 37 (manter o registro) e art. 38 (a ANPD pode pedir); ICO (registro disponível ao regulador) | Exportar CSV com a mesma visão da tela, sessão com MFA, papéis que leem o ROPA, acesso de visitante e auditor registrado |

Diferenças do desenho, com motivo:
- "Falta o RIPD" virou "Falta a triagem de RIPD": o que falta é a triagem (art. 4º da Resolução CD/ANPD nº 2/2022), que diz se o relatório é necessário. Escrever "RIPD" daria a entender que todo tratamento precisa do relatório.
- Os selos Sensível, Criança e Transferência continuam embaixo do nome: o desenho não tem a coluna Atenção, e sem os selos a lista perderia essa informação.
- A operação encerrada aparece em Todas com "Encerrada" na Revisão, porque o registro guarda o histórico.

## Conferência com o mercado da UX-17f3c (23/12/2026)

Motivo: o fornecedor ficou mais exigente (tier subiu) depois de o questionário ser montado. Pedido de Tanilo: validar se o mercado faz assim.

| Item | Referência | O que fazemos |
|---|---|---|
| O tier escolhe o questionário | ProcessUnity (modelo de tiering: o tier define profundidade e frequência da avaliação); OneTrust VRM (questionário pela criticidade) | O Montar parte do tier do fornecedor e o banco recusa questionário de tier menos exigente (054) |
| Mudou o tier, avaliação nova | ServiceNow VRM ("criar avaliação de risco automática quando o tier atribuído muda") | O banco recusa enviar o questionário antigo (`assessments_guard`, 054); a avaliação anterior fica "desatualizada" (052); a tela leva ao Montar do tier novo |
| Diligência proporcional ao risco, revista quando o risco muda | Guia interagências dos EUA de 2023 (OCC, FDIC, Fed), monitoramento contínuo | Mesmo princípio; a decisão vigente pede reavaliação quando o tier sobe |

Diferença do mercado, com motivo: o ServiceNow pode abrir a avaliação nova sozinho. Aqui o analista monta e envia, porque escolher normas e contato é decisão dele e fica na trilha. Abrir automaticamente fica como ideia para depois da demo, se for pedido.

## Conferência com o mercado da UX-17f3 (23/12/2026)

Motivo: Enviar questionário, página 20 do desenho. Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Enviar da tela do questionário, com contato e prazo prontos | Vanta e UpGuard (enviar questionário ao contato cadastrado do fornecedor, com data de entrega) | "Quem vai responder" com os contatos do fornecedor ou outra pessoa; o e-mail aparece antes de enviar; um clique cria e envia |
| Prazo pela criticidade | Guia interagências dos EUA (2023) e prática de mercado (SIG Lite de 2 a 4 semanas) | Prazo preenchido pelo tier, escolhido por Tanilo: Tier 1 em 15 dias, Tier 2 em 20, Tier 3 em 30; o analista muda a data |
| Lembretes antes do prazo | OneTrust e ProcessUnity (lembrete automático antes do vencimento) | Já existiam (7, 3 e 1 dia, quando o contato abre o portal) e "Cobrar" na hora (089); a tela diz isso sem prometer mais |
| Cópia do questionário | UpGuard e OneTrust (exportar questionário) | "Baixar em PDF" abre todas as perguntas e imprime sem o menu |

Diferenças do desenho, com motivo:
- Sem o campo "Mensagem (opcional)": texto livre no e-mail enviado em nome da empresa abre espaço para link de phishing e precisa de revisão de conteúdo. Fica para depois da demo, se for pedido.
- "Lembretes" é texto, e não uma lista: a regra é fixa (7, 3 e 1 dia) e o aviso sai quando o contato abre o portal. Lembrete por e-mail sem o contato entrar fica anotado para depois da demo.
- A tabela de perguntas tem "Não pede" quando a pergunta não pede arquivo.

## Conferência com o mercado da UX-17f2 (23/12/2026)

Motivo: Montar questionário, página 19 do desenho. Com migração (091, só leitura).

| Item | Referência | O que fizemos |
|---|---|---|
| Montar em etapas curtas | GOV.UK "one thing per page" e Vanta/ServiceNow (criar avaliação em passos: fornecedor, modelo, perguntas, envio) | 4 etapas com a barra de progresso: Fornecedor, Normas, Perguntas e Enviar; cada etapa tem endereço próprio e o voltar do navegador funciona |
| Escopo pelo risco do fornecedor | Guia interagências dos EUA para risco de terceiros (2023) e ISO/IEC 27036: a profundidade da avaliação segue a criticidade | O tier e o tipo vêm do fornecedor; as normas sugeridas (regulação e modelo) ficam em cima e já marcadas |
| Ver o tamanho antes de mandar | UpGuard e OneTrust mostram quantas perguntas o questionário tem; questionário longo demais é a maior queixa dos fornecedores (Shared Assessments, SIG Lite) | O Resultado muda na hora: perguntas, repetidas unidas, tempo para responder e cobertura de cada norma |
| Obrigatória não sai | Controles exigidos pela empresa e bloqueios entram sempre (regra da 054) | A prévia mostra as obrigatórias e os bloqueios antes de salvar, e o total é igual ao que o banco grava (teste r66) |

Diferenças do desenho, com motivo:
- Na etapa Perguntas não dá para tirar pergunta: o banco monta a lista pelo tier e pelas normas, e tirar pergunta à mão baixaria o nível pedido ao fornecedor sem trilha. Fica para depois da demo, se for pedido, com motivo e registro.
- O botão "Salvar e ir para o envio" fica dentro da etapa Enviar, e não no Resultado, para mostrar "Salvando..." e não aceitar clique duplo.
- "Ver todas as N" conta todas as normas ativas da biblioteca (21 hoje), e não 19.

## Conferência com o mercado da UX-17f (23/12/2026)

Motivo: Questionários, página 18 do desenho. A UX-17f fica com as páginas 18 a 20, uma por PR: UX-17f (18, esta), UX-17f2 (19, Montar em etapas) e UX-17f3 (20, Enviar). As letras seguintes não mudam (17g Privacidade e Riscos, 17h Indicadores, Modelo, Áreas e Visitantes, 17i portal e tour). Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Biblioteca de modelos prontos ao lado do questionário próprio | Vanta (modelos como SIG Lite e questionário próprio, enviados da ficha do fornecedor), UpGuard (biblioteca de questionários e editor), ServiceNow TPRM (modelo de questionário reutilizável) | Aba "Modelos" com um cartão por perfil pronto da biblioteca (normas, para quem é indicado, até quantas perguntas, quantos envios) e aba "Criados" com os questionários congelados |
| Montar fica numa tela própria | Os mesmos: a biblioteca é a entrada e o editor é outro passo | "Montar questionário" abre `/painel/questionarios/montar`; link antigo com fornecedor, norma ou perfil continua funcionando e vai para lá |
| Botão mostra que está trabalhando e não aceita clique duplo | GOV.UK Design System (evitar envio duplo) e Nielsen (visibilidade do estado do sistema) | Todo formulário com ActionForm ignora o segundo envio enquanto o primeiro roda; "Analisar de novo" mostra "Analisando..." (achado do teste da UX-17e) |

Diferenças do desenho, com motivo:
- A aba diz "Criados", e não "Criados para um fornecedor": há questionários criados sem fornecedor, e a tabela tem a coluna Fornecedor.
- O desenho mostra 4 modelos; a biblioteca tem 13 perfis, e todos aparecem. O número é "até N perguntas", porque o tier do fornecedor só pode diminuir.
- "Sugere o modelo certo para o tier" fica no Montar (UX-17f2): a sugestão depende do fornecedor, que só é escolhido lá.
- Nenhum cartão tem o botão "Enviar" cheio: o desenho destaca o primeiro só como exemplo, e destacar um modelo sem fornecedor seria sugestão sem base.

## Conferência com o mercado da UX-17e (23/12/2026)

Motivo: Nota externa, página 16 do desenho, e avisos de campo em português no app inteiro (achado de Tanilo na homologação da UX-17d: o Edge em inglês mostrava "Please fill out this field"). As páginas 18, 19 e 20 viram a UX-17f, e as fatias seguintes andam uma letra (17g Privacidade e Riscos, 17h Indicadores, Modelo, Áreas e Visitantes, 17i portal e tour). Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Nota de fora com tendência | SecurityScorecard e BitSight (nota de 0 a 100, conceito e linha do tempo da nota) | "Nota de fora" grande, conceito, a nota da análise anterior com a data e a linha das últimas 12 análises, em escala fixa de 0 a 100 |
| Cada ponto vira um pedido ao fornecedor | SecurityScorecard e BitSight (achado com recomendação e envio ao fornecedor para corrigir) | Tabela "O que pedir ao fornecedor" e botão "Criar achado", que abre o achado novo já preenchido (fornecedor, título, severidade, o que pedir); a pessoa confere e grava |
| Nome em português | Desenho p.16 e regra de termo técnico (docs/padrao-de-telas.md) | "Rating externo" vira "Nota externa" na ficha, no perfil de risco, na ficha da decisão, nos avisos e na trilha |
| Avisos de campo no idioma da tela | WCAG 3.3.1 e 3.1.2 (erro identificado em texto, no idioma da página) e GOV.UK (mensagem de erro que diz como corrigir) | Um componente no layout raiz troca o aviso do navegador pela mensagem em português conforme o motivo; `data-aviso` dá a mensagem própria do campo |

Diferenças do desenho, com motivo:
- Severidade "Moderado" no lugar de "Médio", igual ao resto do app (escala de risco).
- Subdomínios e histórico ficam em "Detalhes da análise", fechado: o desenho não os mostra, mas são a evidência da nota para a auditoria.
- A frase de rodapé diz também que a nota não decide sozinha e leva ao perfil de risco.

## Conferência com o mercado da UX-17d (23/12/2026)

Motivo: Editar fornecedor, página 14 do desenho. Uma página por PR: as páginas 16, 18, 19 e 20 viram a UX-17e, e as fatias seguintes andam uma letra (17f Privacidade e Riscos, 17g Indicadores, Modelo, Áreas e Visitantes, 17h portal e tour). Com migração (090).

| Item | Referência | O que fizemos |
|---|---|---|
| A classificação manda no que se exige do fornecedor | [ProcessUnity, modelo de tiering](https://www.processunity.com/resources/blogs/how-to-build-a-vendor-risk-tiering-model/) e [risco inerente](https://www.processunity.com/third-party-risk-management/inherent-risk/) (o tier define a profundidade da diligência e a frequência da reavaliação) | Quadro "O que vai mudar" ao lado: o que mudou, o tier de antes e o de depois e, se o tier muda, o que o tier novo exige (questionário, parecer, reavaliação) |
| Mudar o tier pede justificativa registrada | [OneTrust, gestão de risco de fornecedores](https://onetrust.com/products/vendor-risk-management/) (classificação com trilha) e guia interagências de 2023 dos EUA (decisões de risco documentadas) | Motivo obrigatório quando o tier muda, conferido também pelo banco (migração 090); o motivo entra na trilha no mesmo registro do tier antigo e do novo |
| Cadastro em partes | Desenho p.14 (Dados e acesso, Identificação, Dependência do negócio) | Três abas num só formulário; campo obrigatório vazio numa aba fechada abre a aba dele |

Diferenças do desenho, com motivo:
- O desenho usa "Leitura" e "Alteração" no acesso aos sistemas. O modelo de tier (vendors_compute) separa "só recebe dados" de "acessa nossos sistemas", então a tela usa esses dois nomes. Trocar exigiria mudar a regra do tier, fora do escopo travado.
- "Como se integra" é a resposta sim, não ou ainda não sei, e os cenários ficam logo abaixo, porque é isso que o banco usa no cálculo.
- O botão diz "Salvar alterações" quando o tier não muda, e o motivo fica opcional.

## Conferência com o mercado da UX-17c (23/12/2026)

Motivo: Avaliações, página 17 do desenho. Uma página por PR daqui em diante em Terceiros: o resto (páginas 14, 16, 18 a 20) vira a UX-17d, e as fatias seguintes andam uma letra (17e Privacidade e Riscos, 17f Indicadores, Modelo, Áreas e Visitantes, 17g portal e tour). Com migração (089).

| Item | Referência | O que fizemos |
|---|---|---|
| "Primeiro o que espera por você" | ServiceNow VRM e OneTrust (fila de questionários por responsável: com a equipe ou com o terceiro) | Abas Com você (não enviado, respondido, em revisão), Com o fornecedor (enviado, em andamento, vencido), Concluídas e Canceladas, cada uma com a contagem |
| Cobrar em um clique, com registro | OneTrust e ProcessUnity (lembrete manual ao respondente, além do automático por prazo) | Botão "Cobrar" quando o fornecedor já abriu: lembrete aos contatos ativos no sino e no e-mail do portal, no máximo um por dia, só dentro do prazo; quem cobrou e quando ficam na trilha (`reminded_at` e `reminder_count`, migração 089). Ainda não abriu: "Reenviar" (convite novo). Vencido: "Prorrogar" |
| Progresso em número | WCAG 1.4.1 (não depender só de cor ou de barra) e desenho p.17 | "9 de 13" no lugar da barra |
| Filtros que aplicam sozinhos e CSV | Mesmo padrão da lista de Fornecedores (UX-16b) | Buscar, Tier, Questionário e Prazo (vencido, 7 ou 30 dias); "Exportar CSV" com os mesmos filtros, sem contato do portal |

Diferenças do desenho, com motivo:
- O desenho mostra "Revisar hoje" no prazo de quem respondeu. O banco não tem prazo de revisão da equipe, então a tela mostra o prazo do fornecedor (regra: não inventar prazo).
- O desenho junta "Com você" e "Com o fornecedor" na primeira aba; a tela usa uma aba para cada, com a contagem, como Decisões e Solicitações.
- A coluna de contato saiu da lista; o contato continua na revisão da avaliação, só para quem pode ver contato.
- Depois de cobrar, a linha mostra "Cobrado hoje" no lugar do botão, porque a segunda cobrança do dia é recusada.

## Conferência com o mercado da UX-17b (23/12/2026)

Motivo: Solicitações, páginas 11 e 12 do desenho. O resto de Terceiros (páginas 14, 16 a 20) ficou grande demais para um PR e vira a UX-17c; as fatias seguintes andam uma letra (17d Privacidade e Riscos, 17e Indicadores, Modelo, Áreas e Visitantes, 17f portal e tour). Com migração (088).

| Item | Referência | O que fizemos |
|---|---|---|
| Triagem com aceitar ou recusar | ServiceNow TPRM ("Approving or rejecting requests for due diligence": o pedido entra numa fila e o gestor de risco aprova ou recusa) | Abas Para triar (só a equipe), Minhas, Aceitas e Recusadas; lista à esquerda e o pedido aberto à direita, com "Aceitar e cadastrar" e "Recusar com motivo" |
| Quem pediu acompanha | ServiceNow (quem pede vê a situação no portal) e SAFE TPRM (intake e triagem) | Aba Minhas com a situação de cada pedido; a recusa vira aviso no sino e no e-mail de quem pediu, com o motivo (migração 088). Quem recusa o próprio pedido não recebe aviso |
| Cadastro parecido | OneTrust e ProcessUnity (checagem de duplicidade no intake) | Caixa "Parece com um cadastro existente" com "Comparar", da mesma regra do cadastro em etapas (`parecidos`, UX-10) |
| "Não sei" é resposta | GOV.UK (perguntas com "Não sei" quando a pessoa pode não saber) | "Vai tratar dados pessoais?" com Sim, Não e Não sei. "Não sei" fica gravado e, ao aceitar, o fornecedor nasce com dado pessoal (conservador) até o analista confirmar |
| Rascunho e o que acontece depois | GOV.UK (explicar os próximos passos; salvar e voltar) | Formulário em tela própria com rascunho na aba do navegador (mesma regra da UX-10) e o quadro "O que acontece depois" |

Diferenças do desenho, com motivo:
- O desenho mostra "ativo desde 2025" no cadastro parecido; a tela mostra a data do cadastro, que é o dado que existe.
- O tipo de solução tem "Não sei" como primeira opção, como já era: o desenho mostra só a lista.
- Quem não é da equipe não vê a aba Para triar, porque não tria.

## Conferência com o mercado da UX-17a (23/12/2026)

Motivo: começo da UX-17 (telas que já existem, iguais ao desenho, página por página). Esta fatia fecha a página 13 (lista de Fornecedores) e põe o módulo no caminho de todas as telas (páginas 3 e 13: "Terceiros (TPRM) / Fornecedores"). Sem migração. Plano das próximas fatias: UX-17b, o resto de Terceiros (páginas 11, 12, 14, 16 a 20); UX-17c, Privacidade e Riscos (21 a 29, com o total acima da tabela do Registro de riscos); UX-17d, Indicadores, Modelo do scorecard, Áreas e Visitantes (30, 31, 34, 35, 37, 38); UX-17e, portal do fornecedor e tour (40 a 42, 45, 50, 51).

| Item | Referência | O que fizemos |
|---|---|---|
| Próximo passo em cada linha | OneTrust e ProcessUnity (lista de terceiros com a etapa do ciclo e a ação seguinte); desenho p.13 | Coluna "Próximo passo" com um botão por linha (Decidir, Revisar, Reavaliar, Ver achados, Enviar questionário, Ver ficha), da mesma regra da ficha (UX-7, `lib/vendors/etapas.ts`). Reavaliação em até 60 dias vira "Reavaliar"; fornecedor encerrado só tem "Ver ficha"; quem não é da equipe vê "Ver ficha", "Ver avaliação" ou "Ver perfil" |
| Decisão na lista | ServiceNow VRM (status de aprovação do fornecedor na lista) | Coluna "Decisão" com o veredito vigente; "Exceção em aprovação" quando há uma esperando CISO ou comitê |
| Data relativa | GOV.UK e Atlassian (datas próximas como "Em 2 dias") | Reavaliação em até 30 dias aparece como "Em N dias"; vencida, "Venceu em dd/mm/aaaa" em vermelho |
| Caminho com o módulo | NN/g (breadcrumbs mostram a hierarquia do site) | "Início › Terceiros (TPRM) › Fornecedores" em todas as telas do menu: o módulo vem do menu (`lib/nav/menu.ts`), como texto, porque é um grupo e não uma página |
| Ação em lote com o número | IBM Carbon (o rótulo da ação diz sobre quantos itens age) | "Exportar os N marcados", achado da homologação da 087 (o "Exportar CSV" do topo foi usado no lugar) |

Diferenças do desenho, com motivo: (1) o topo (sino, nome, papel e Sair) fica como está: o sino com número foi testado com leitor de tela na UX-4b, e "Dados sintéticos" já aparece no rodapé do menu; (2) o caminho fica acima do título, e não na barra do topo, porque na barra ele some a 320 px (UX-4); (3) o selo de tier mostra só "Tier 1"; a cor diz o nível, como no desenho; (4) "Maior risco" mostra o nível e a nota ("Alto · 12") no selo com fundo usado no resto do app, em vez de quadradinho e texto colorido; (5) "Validar plano" do desenho aparece como "Ver achados", que abre os achados da ficha, onde o plano é validado; (6) sem dono e sem contato no portal continuam na linha do fornecedor, só quando faltam, porque são pendências que o desenho não tinha.

Resultado: no caminho certo.

## Conferência com o mercado da UX-16b (23/12/2026)

Motivo: item 40 (visões salvas e ações para vários itens nas listas; página 13 do desenho). Hoje cada filtro precisava ser refeito toda vez, e cada ação era feita fornecedor por fornecedor. Migração 087.

| Item | Referência | O que fizemos |
|---|---|---|
| Visões salvas por pessoa | Jira (filtros salvos), Linear e ServiceNow (visões de lista pessoais); BASIS Design System, "Saved views": guarda só filtros, com uma visão padrão | Abas prontas para todos (Todos, Críticos, Reavaliar em 60 dias) e "Salvar esta visão" para cada pessoa. A visão guarda só o texto dos filtros (chaves conhecidas, checadas no banco); quem abre vê só o que a RLS deixa. Até 20 por pessoa, nome único, apagar com um clique; criar e apagar vão para a trilha |
| Filtro sem botão | Linear, Jira e o próprio desenho ("o filtro aplica sozinho") | Seletor e caixa aplicam na hora; a busca espera 400 ms. A navegação não tira o foco do campo, e a contagem "N fornecedores, M críticos" é anunciada (role="status"). Enter ainda aplica |
| Barra de ações em lote | IBM Carbon e Elastic EUI ("table selection": a barra só aparece com algo marcado e diz quantos); Nielsen Norman Group (bulk actions: marcar fácil, contador visível, retorno claro) | Caixa por linha e "marcar todos"; a barra mostra "N selecionados", Enviar questionário, Trocar dono, Exportar e Limpar seleção. Cada ação abre seus campos e diz o resultado (quantos saíram e quantos ficaram de fora) |
| Regra igual à ação de um item só | ServiceNow (update em lote passa pelas mesmas regras de negócio) | O lote repete a ação de um fornecedor só, item por item: RLS, gatilhos e trilha valem para cada um. Trocar dono exige motivo (vai para a trilha de cada fornecedor); no máximo 25 por vez. Visitante e auditor não veem as ações |
| Exportar o que se vê | OneTrust e ServiceNow (exportar a lista filtrada) | "Exportar CSV" leva os filtros da tela; "Exportar" da barra leva só os marcados. O CSV não leva e-mail de contato; fórmula vira texto (injeção de CSV) |

Diferenças do desenho: a tabela continua com as colunas de hoje (Área, Status, Riscos abertos, Maior risco residual) e sem "Decisão" e "Próximo passo"; o alinhamento das colunas fica na UX-17 (página por página), para este PR tratar só do item 40. A aba de exemplo do desenho "Tier 1 de TI" é uma visão salva pela pessoa, não uma aba pronta. Os 3 contadores do topo viraram uma linha de alertas com link, como no desenho ("15 fornecedores, 3 críticos").

Resultado: no caminho certo.

## Conferência com o mercado da UX-16 (23/12/2026)

Motivo: item 41 (avisar antes de uma decisão, exceção ou aceite de risco vencer). Hoje só havia lembrete de prazo de questionário e de ação; a validade vencia sem aviso. Migração 086. O item 40 (visões salvas e ações em lote, página 13) segue na UX-16b, num PR próprio, para cada PR continuar pequeno.

| Item | Referência | O que fizemos |
|---|---|---|
| Aviso antes da validade, em mais de uma janela | ServiceNow (Policy Exceptions e VRM: lembrete antes do vencimento da exceção e da avaliação) e OneTrust (lembrete de reavaliação do fornecedor) | Decisão e exceção: 60 e 15 dias antes (a aba "Vencem em 60 dias" de Decisões usa a mesma janela). Aceite de risco: 30 e 7 dias antes |
| Quem é avisado | Exceção volta para quem aprova; aceite volta para o dono do risco (ISO 31000 e ISO/IEC 27005: o dono do risco responde pela aceitação) | Decisão: analistas e dono do negócio do fornecedor; exceção: também CISO e comitê. Aceite: dono do risco e quem pediu |
| Sem repetição e sem ação por e-mail | GOV.UK Notify e padrão da 078: um aviso por evento, com link; a decisão é feita na plataforma | Um aviso por item, janela e pessoa (`dedupe_key`). O aviso só leva o link; renovar exige login com MFA |
| A pessoa escolhe o e-mail | Mesma regra da UX-15b (GitHub, Atlassian) | Grupo novo "Validades chegando" em Minha conta > Avisos por e-mail; o sino continua com tudo |

Diferenças do desenho: nenhuma tela nova. O aviso aparece no sino e no e-mail, com o mesmo visual dos outros avisos.

Resultado: no caminho certo.

## Conferência com o mercado da UX-15d (23/12/2026)

Motivo: Tanilo notou em 23/12 que a página inicial e o painel do login ainda diziam "Gestão de risco de terceiros, do cadastro ao offboarding", texto de antes da marca Centerline. Pediu a identidade nova em todas as telas de entrada, com o risco no centro, alimentado por terceiros e privacidade. Antecipado da UX-17 (páginas 46 e 49 do desenho; mockups aprovados em 20/12/2026). Sem migração.

| Item | Referência | O que fizemos |
|---|---|---|
| Página inicial diz para que serve antes da tecnologia | Páginas de produto de GRC (OneTrust, ServiceNow IRM, Archer) abrem com o resultado para o negócio e deixam a tecnologia para depois | Título "Terceiros, privacidade e riscos na mesma linha", texto com o risco no centro e "Saiba se pode contratar um fornecedor, quem aprovou e com que prova"; segurança numa seção própria |
| Uma entrada por tipo de pessoa, com o mesmo visual | Portais de TPRM separam a entrada do fornecedor da entrada da equipe; o desenho (página 46) pede "três portas claras" | Três portas no topo de `/login`, `/fornecedor/entrar` e `/visitante/entrar`, cada uma na sua página (links normais, com `aria-current`), em vez de links soltos no rodapé |
| Página pública não expõe dado | OWASP ASVS (V8, proteção de dados): página sem login não lê dados de negócio | O painel escuro mostra a linha e os módulos, sem números |

Diferenças do desenho, com motivo:
- Sem os números no painel escuro da página inicial ("15 fornecedores", "21 riscos"): a página é pública e não lê dados. Na demo, os números aparecem na Início de cada papel.
- Sem o botão "Ver o tour em vídeo": o vídeo ainda não existe. O botão principal é "Entrar na demo"; o tour entra quando o vídeo for gravado (etapa 5).
- Texto de apoio da página inicial: acrescentamos "com o risco no centro" e que terceiros e privacidade alimentam o mesmo registro de riscos, como Tanilo pediu em 23/12/2026.
- As três portas aparecem como cartões lado a lado (mockup do login aprovado em 20/12), não como três botões empilhados (página 46): a porta atual fica marcada e o formulário dela aparece logo abaixo, sem um clique a mais para a equipe.

Resultado: no caminho certo.

## Conferência com o mercado da UX-15c (23/12/2026)

Motivo: item 29 (ajuda no acesso; páginas 46 e 47) e item 32 (Áreas e pessoas só em leitura; página 37). Migração 085.

| Item | Referência | O que fizemos |
|---|---|---|
| "Esqueci a senha" que não revela se o e-mail existe | [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) (mesma resposta para e-mail que existe ou não; código de uso único e curto) | A tela sempre diz "se o e-mail estiver cadastrado, o código chegou"; o e-mail leva só um código, sem link |
| Recuperar a senha não pode pular o MFA | OWASP (a recuperação não deve contornar o segundo fator); [Supabase Auth](https://github.com/supabase/auth/blob/master/internal/api/user.go): quem tem MFA só troca a senha com sessão AAL2 | Depois do código do e-mail, a tela pede o código do app (principal ou reserva) antes de aceitar a senha nova; no fim, as outras sessões se encerram |
| Perdeu o app e não tem reserva: o administrador libera depois de confirmar a identidade | Okta e Microsoft Entra: "reset MFA" pelo administrador, com verificação da pessoa antes; [Supabase](https://supabase.com/docs/reference/javascript/auth-admin-mfa-deletefactor) apaga o fator pelo lado do servidor | "Pedir ajuda" só avisa os administradores (sem MFA, um pedido aberto por vez); "Liberar novo app" exige admin com MFA, motivo dizendo como confirmou, nunca para si mesmo, encerra as sessões da pessoa e fica na trilha |
| Link para o fornecedor na tela da equipe | Portais de TPRM (OneTrust, ProcessUnity) separam a entrada do fornecedor da entrada da equipe | "Sou fornecedor" leva a `/fornecedor/entrar` |
| Tela de administração de pessoas: leitura primeiro, editar por linha | Padrão de Okta, Entra e Google Admin (lista só leitura, painel de edição ao lado) | Tabela só leitura; "Editar" abre um painel ao lado com área, app autenticador e desligamento; o desligamento mostra antes o que passa para o gestor |

Diferenças do desenho, com motivo:
- Desativar: o desenho tem "Quem recebe" para escolher e "Motivo". Hoje o banco transfere sempre para o gestor da área (regra da migração 042, documentada em `docs/rbac.md`); a tela mostra quem recebe, sem escolha. Escolher outra pessoa e registrar motivo é mudança de regra: fica para depois da demo.
- A aba "Revisão de acessos" do desenho é função nova (campanha periódica de revisão): fica para depois da demo, no ROADMAP.
- O código do e-mail e do app ficam em campos simples, não em 6 quadradinhos, na tela de "Esqueci a senha": o gerenciador de senhas e o celular preenchem sozinhos (`autocomplete="one-time-code"`). A tela do código do login continua com os quadradinhos.

Resultado: no caminho certo.

## Conferência com o mercado da UX-15b (23/12/2026)

Motivo: abas Avisos por e-mail e Aparência da Minha conta (página 39), que faltavam na UX-15. Migração 084.

| Item | Referência | O que fizemos |
|---|---|---|
| A pessoa escolhe por tipo de aviso se ele também vai por e-mail; o aviso na tela continua | [GitHub, configurar notificações](https://docs.github.com/en/subscriptions-and-notifications/get-started/configuring-notifications) (e-mail e web separados por tipo); [Jira, configurações pessoais](https://support.atlassian.com/jira-software-cloud/docs/manage-your-jira-personal-settings/) (e-mail por tipo de evento) | 4 grupos em palavras simples (aprovações, respostas de fornecedores, ações e prazos, riscos para revisar); desligar só tira o e-mail, o sino mostra tudo |
| Preferência no servidor, por pessoa, e registrada | Prática de GRC: mudança de configuração que afeta aviso de aprovação deixa rastro | `email_preferences` com RLS (cada um lê só a sua), gravação só por `set_email_preferences` com MFA, trilha de auditoria; a fila de e-mail marca o desligado como "ignorado" |
| Conta só de leitura não muda | Mínimo privilégio (docs/rbac.md) | Visitante e auditor veem a aba desabilitada; o banco recusa também |
| Tema claro, escuro ou igual ao sistema | [Tailwind CSS, dark mode](https://tailwindcss.com/docs/dark-mode) (3 opções com `localStorage` e `matchMedia`, script no `<head>` para não piscar); GitHub e Slack oferecem "sincronizar com o sistema" | `data-tema` no `<html>` pelo script do layout; `dark:` e as cores escuras seguem a escolha; sem escolha, segue o aparelho, inclusive se ele mudar com a página aberta |

Diferenças do desenho, com motivo:
- O tema vale por navegador (fica no `localStorage`), não na conta: não precisa de banco nem de trilha, e é como o tema do aparelho funciona no Slack. Trocar de computador volta ao "Igual ao sistema".
- A ordem das abas segue o desenho (Segurança, Avisos por e-mail, Aparência, Meu papel).
- Avisos ao fornecedor (portal) não entram: o fornecedor não tem Minha conta; avisos de segurança da conta (senha, app autenticador) não são desligáveis, porque vêm do Supabase Auth.

Resultado: no caminho certo.

## Conferência com o mercado da UX-15 (23/12/2026)

Motivo: tela nova Minha conta (item 36, página 39 do desenho), com abas Segurança e Meu papel. Avisos por e-mail e Aparência ficam na UX-15b.

| Item | Referência | O que fizemos |
|---|---|---|
| Trocar a senha pede a senha atual | [OWASP ASVS 4.0, V2.1.6](https://github.com/OWASP/ASVS/blob/v4.0.2/4.0/en/0x11-V2-Authentication.md); Supabase Auth "Require current password" | A tela sempre pede a senha atual; no Supabase, `require_current_password` ligado (local já; homologação pelo painel) |
| Senha com pelo menos 8 caracteres e sem regra de composição | [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b/authenticators): mínimo de 8 com MFA, frase longa, checar vazamento | Mínimo 8 na tela e no Supabase local (era 6); a homologação muda no painel |
| Autenticar antes de vincular ou trocar o app autenticador, e o antigo só sai depois do novo verificado | [NIST SP 800-63B-4, eventos do autenticador](https://pages.nist.gov/800-63-4/sp800-63b/events) | "Trocar app" e "Adicionar" pedem antes um código do app que já vale (principal ou reserva); o app antigo sai só depois do código do novo |
| Segundo método para quem perde o celular | Contas Google e Microsoft: método reserva; Supabase aceita até 10 fatores TOTP | "App reserva" (segundo app TOTP) e, no login, "Perdeu o celular? Usar o app reserva" |
| Avisar a pessoa quando senha ou MFA mudam | NIST SP 800-63B-4 (avisar o titular de mudança de autenticador); Supabase "Security notifications" | Modelos em português: senha trocada, app adicionado, app removido (`supabase/templates/`) |
| Sair dos outros aparelhos | Google e Microsoft: "Sair de todas as outras sessões" | `signOut({ scope: "others" })`: as outras sessões perdem a renovação; esta continua |
| O que o seu papel pode fazer | Padrão de transparência de acesso de OneTrust e ServiceNow (papel e permissões visíveis para a pessoa) | Quadro Pode / Precisa de outra pessoa / Não pode, com base em `docs/rbac.md` |

Diferenças do desenho, com motivo:
- "Senha: trocada em DD/MM" virou "Para trocar, pedimos a senha atual": o Supabase Auth não expõe a data da última troca de senha.
- Abas: só Segurança e Meu papel nesta fatia; Avisos por e-mail e Aparência chegam na UX-15b (sem aba vazia).
- Visitante vê a tela só em leitura, sem os botões: a conta de demonstração é cuidada pelo administrador.
- No celular o nome some do topo (UX-4), então "Minha conta" fica no fim do menu.
- "App de códigos" virou **"App autenticador (MFA)"** (pedido do Tanilo em 23/12/2026): é o nome que o mercado usa ([Google](https://support.google.com/accounts/answer/1066447?hl=pt-br): "app autenticador" dentro de "Verificação em duas etapas"; [Microsoft](https://support.microsoft.com/pt-BR/Office/account-management/set-up-your-microsoft-365-sign-in-for-multi-factor-authentication): "aplicativo autenticador" na autenticação multifator) e o mesmo que o login da plataforma já usava. O reserva virou "App autenticador reserva".

Resultado: no caminho certo.

## Conferência com o mercado da UX-14d (23/12/2026)

Motivo: dois achados da homologação da UX-14c (23/12/2026, 00h06 e 00h08).

| Item | Referência | O que fizemos |
|---|---|---|
| Início do portal com o pedido do analista | [ServiceNow TPRM](https://www.servicenow.com/docs/r/DDKNGuzcS_gt6P_P4KM3Dg/u1nzE7TCSYFXxrV7mEO3PA): o questionário devolvido aparece para o terceiro como pedido de acompanhamento ("Follow up"), não como "em preenchimento" | "Complemento pedido em N perguntas" com o botão "Complementar", ou "Devolvido para correção" com "Corrigir"; o cartão "Devolvidas pelo analista" conta esses questionários |
| Só leitura sem ação de editar | Heurística de Nielsen "consistência e padrões": não mostrar ação que a tela não permite | Depois do envio, as perguntas resumidas não mostram "Alterar resposta" |

Resultado: no caminho certo. Sem diferença do desenho a registrar.

## Conferência com o mercado da UX-14c (22/12/2026)

Motivo: no teste de tela da 081 (22/12/2026, 23h27), Tanilo achou difícil marcar a pergunta na tabela e escrever o motivo num quadro longe dela, e o prazo deu erro sem aviso antes.

| Item | Referência | O que fizemos |
|---|---|---|
| Pedido dentro da pergunta | [ServiceNow TPRM, revisar respostas do questionário externo](https://www.servicenow.com/docs/r/DDKNGuzcS_gt6P_P4KM3Dg/u1nzE7TCSYFXxrV7mEO3PA): "Follow up" e comentário em cada pergunta; [Scrut](https://help.scrut.io/docs/evaluating-vendor-questionnaire) e [Vanta](https://community.vanta.com/x/vanta-product-updates/nyk4uo12qrgo/introducing-comments-in-tprm-assessments-streamlin): comentário por pergunta | "Pedir complemento" em cada linha da tabela Respostas abre "O que falta na pergunta N"; cada pergunta tem a sua nota, guardada no pedido (migração 082) |
| Ação perto do objeto e seleção visível | Proximidade (heurísticas de Nielsen) e a barra de ações de itens marcados (Gmail, Google Drive) | Barra fixa no rodapé com "N perguntas marcadas", "Limpar" e "Enviar pedido ao fornecedor"; o quadro Revisão só explica onde fica o botão |
| Valor padrão em vez de erro | [GOV.UK, datas](https://design-system.service.gov.uk/patterns/dates/) e prevenção de erro (Nielsen) | O novo prazo já vem preenchido (o atual ou hoje + 7), o campo não aceita data fora do limite e diz "Até DD/MM/AAAA (60 dias)" |
| Contexto para quem responde | Mesmo padrão do ServiceNow (o terceiro vê o comentário na pergunta) | O fornecedor vê "O analista pediu" dentro de cada pergunta pedida; o quadro do alto diz em quantas perguntas o pedido está escrito |

Resultado: no caminho certo. Diferença em relação à página 43, com motivo: o desenho mostra um motivo só no alto; agora o alto só aponta para as perguntas e cada uma traz o seu pedido, como no mercado. Pedido feito antes da 082 continua mostrando o motivo único.

## Conferência com o mercado da UX-14b (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 38 Complemento por pergunta | [ServiceNow TPRM, revisar respostas do questionário externo](https://www.servicenow.com/docs/r/UUPLjuAXTo4SlQO8Ml6ZjQ/vvVZqjlhHMKUIWRhSIWsgQ): o revisor marca "Follow up" em cada pergunta, escreve um comentário que o terceiro vê e devolve com prazo novo | O analista marca as perguntas na coluna "Pedir" da tabela Respostas, escreve o que falta e, se quiser, o prazo novo (sem data, pelo menos 7 dias). O fornecedor vê "Complementar N respostas", o pedido entre aspas e só as perguntas pedidas; as outras ficam em "Respostas que não mudam" |
| Trava das outras respostas | O ServiceNow descreve a devolução do questionário inteiro; não achamos trava por pergunta documentada | Fomos além, porque o desenho pede ("as outras respostas ficam travadas"): a trava está no banco (gatilho), não só na tela. Resposta, arquivo e a pergunta de integração fora do pedido são recusados |
| Arquivo antigo | Trilha de auditoria (a evidência enviada não se apaga) | O arquivo anterior continua guardado com a marca "Enviado"; a pergunta pedida aceita até 3 arquivos a mais |
| Sino: número que não baixava (homologação de 22/12/2026) | [Atlassian](https://support.atlassian.com/atlassian-cloud/kb/overview-of-in-app-notifications-in-atlassian-cloud-products/): o número some ao abrir o painel, e os avisos continuam na lista. A [Wikipédia](https://phabricator.wikimedia.org/T141404) separa "visto" de "lido" | Abrir o sino zera o número ("visto"); cada aviso continua destacado até o clique ("lido"). A coluna "Abriu o aviso" da avaliação continua contando só o clique |

Resultado: no caminho certo. Diferenças em relação à página 43, com motivo: (1) para contar como complemento, a pergunta precisa de resposta alterada, arquivo novo ou mensagem de 10 caracteres ou mais, para o fornecedor não reenviar sem fazer nada; (2) a resposta aparece resumida com "Alterar resposta", como na UX-14, em vez de só "Sua resposta: Sim"; (3) "Ver respostas" leva a uma lista só de leitura logo abaixo, na mesma página; (4) o pedido mostra o papel de quem pediu ("Analista de risco"), não o nome, como no desenho.

## Conferência com o mercado da UX-14 (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 37 Uma seção por vez | Portais de questionário de TPRM ([OneTrust Vendorpedia](https://www.onetrust.com/products/third-party-risk-exchange/), [ProcessUnity](https://www.processunity.com/)) e o padrão de formulário em etapas do [GOV.UK Design System](https://design-system.service.gov.uk/patterns/question-pages/) ("uma coisa por página" e "verifique suas respostas" antes de enviar) | O questionário mostra uma seção por vez, com "Voltar" e "Próxima" e a lista de seções ao lado dizendo "Pronta" ou "N de M". As perguntas que já abrem prontas aparecem resumidas, com "Alterar resposta". "Revisar e enviar" virou um passo próprio: o que falta, com um botão "Completar" que leva à pergunta, a declaração com o nome de quem envia e o quadro "Resumo" (Sim, Parcial, Não, Não se aplica, arquivos) |
| Cópia das respostas | Mesmo padrão de "verifique suas respostas" | "Imprimir ou salvar cópia em PDF" mostra todas as seções e abre a impressão do navegador, sem gerar arquivo no servidor |

Resultado: no caminho certo. Diferenças em relação às páginas 41, 42 e 44, com motivo: (1) o item 38 (pedido de complemento por pergunta, página 43) vai para a UX-14b, porque precisa de migração: hoje o analista devolve o questionário inteiro com motivo (076), e pedir complemento de uma pergunta só, com as outras travadas e o arquivo antigo guardado, exige mudança no banco; (2) "Baixar cópia das respostas" virou "Imprimir ou salvar cópia em PDF", pela impressão do navegador; (3) "Salvo às" fica no alto da lista de seções, onde já estava; (4) a pergunta aberta mostra o campo "O que o arquivo comprova" de uma linha, como na U1; (5) só leitura (depois do envio) mostra todas as seções de uma vez, para ler e imprimir; (6) o convite no celular (página 44, à esquerda) já é o da S1 e não mudou.

## Conferência com o mercado da UX-13 (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 25 Biblioteca por assunto | Ferramentas de controle unificado ([ServiceNow Policy and Compliance](https://www.servicenow.com/docs/r/store-release-notes/store-grc-rn-policy-compliance-mgmt.html), [Unified Compliance](https://www.unifiedcompliance.com/products/), [SmartSuite](https://www.smartsuite.com/grc-foundation/control-mapping-software-one-control-many-frameworks)): um controle, várias normas; lista com filtro por norma e ficha do controle com os requisitos ligados | Lista em tabela com Buscar, Assunto, Norma e Situação (padrão Ativo), 20 por página com Anterior e Próxima, e coluna "Normas ligadas" com o nome curto. "Abrir" leva à ficha do controle: a pergunta ao fornecedor, a evidência esperada, os requisitos de cada norma (com "conferido na fonte oficial" ou "a conferir") e onde o controle é usado (obrigatório, questionários e achados abertos que a pessoa pode ver) |
| Obrigatórios da empresa | ISO/IEC 27036-2 (requisitos mínimos ao fornecedor) e o mesmo controle de duas pessoas que já existe (migração 031: quem propõe não aprova) | Aba própria com "Se não cumprir" em palavras simples ("Não pode ser aprovado", "Pede aceite de risco"), "Vale para" ("SaaS, Tier 1 e 2") e a situação ("Em vigor", "Espera o CISO ou o comitê"). Ao lado, quem ficou com pendência e os prazos de correção |
| Prazos e setor | Mesmo princípio da página 33 | Prazos de correção e Setor da empresa viraram abas; as normas da biblioteca, com a conferência de cada uma, ficam na aba do setor |

Resultado: no caminho certo. Diferenças em relação às páginas 32 e 33, com motivo: (1) "Importar CSV" e "Novo controle" não entram: hoje o controle próprio só é criado pela carga da biblioteca, e criar pela tela é função nova, que precisa de desenho, permissão e trilha próprios (fica para depois da demo); no lugar fica "Montar questionário"; (2) "Médio" aparece como "Moderado", o mesmo nome usado no resto do app (item 26, um só vocabulário); (3) a lista mostra 20 controles por página, não 5; (4) o número na aba Obrigatórios conta só os que estão em vigor, e as propostas aparecem na lista com "Espera o CISO ou o comitê"; (5) os cartões das normas saíram da aba Controles e foram para a aba Setor da empresa, porque o desenho deixa na aba Controles só a lista; (6) o topo segue o da UX-4 (fica para a UX-17).

## Conferência com o mercado da UX-12 (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 23 Trilha legível | [NIST SP 800-53 rev. 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final), AU-3 (o registro diz o quê, quando, quem e em qual registro) e AU-6 (revisão da trilha por quem audita); ISO/IEC 27001:2022 A.8.15 (registro de eventos) | Cada linha vira uma frase ("Registrou a decisão", "Avaliação passou para em revisão") com o nome do registro e do fornecedor no lugar do código. O painel ao lado mostra o antes e depois em português ("Vazio para 22/06/2027") e, à parte, os dados técnicos (tabela, campo, valor gravado), para o auditor conferir o original |
| Busca e filtros | Mesmo princípio de AU-7 (redução e relatório da trilha sem alterar o original) e das telas de histórico do ServiceNow e do OneTrust (filtro por assunto, pessoa e período) | Buscar por nome, Assunto em nove grupos, Quem e Período (7, 30, 90 dias ou tudo, e datas escolhidas). A busca só aceita letras, números, espaço, ponto e hífen, para o texto não mudar a consulta |
| Exportação | AU-7 (exportar sem alterar) e AU-9 (proteger a trilha, inclusive de cópia sem registro) | "Exportar CSV" com os mesmos filtros da tela, até 5 mil linhas, só admin e auditor com MFA. Cada exportação é gravada antes de o arquivo sair (migração 080) e aparece na própria trilha como "Exportou a trilha (N linhas)"; se a gravação falhar, o arquivo não sai. Célula que começa com =, +, - ou @ vira texto no CSV |

Resultado: no caminho certo. Diferenças em relação à página 36, com motivo: (1) o topo segue o da UX-4 (fica para a UX-17); (2) o filtro só aplica ao clicar "Filtrar", porque a tela é lida no servidor e funciona sem JavaScript; (3) "Escolher datas" fica embaixo, para quem precisa de um intervalo exato; (4) a frase de cima lembra que ação feita direto no banco aparece como rotina automática (risco aceito RA-03); (5) a Ficha do risco ganhou o aviso "Revisão vencida desde ...", achado do teste de tela da UX-11, e o "Ver tudo" dela abre a trilha só daquele risco.

## Conferência com o mercado da UX-11 (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 39 Ficha do risco | [ISO 31000:2018](https://www.iso.org/standard/65694.html) (risco inerente, controles existentes, residual e tratamento com responsável e prazo); [ServiceNow IRM](https://www.servicenow.com/products/integrated-risk-management.html) (registro do risco com pontuação inerente, residual e alvo no mesmo formulário) | Uma página por risco, venha de onde vier, com a matriz 5×5 marcando Antes dos controles, Hoje e Alvo, os controles existentes e o dono |
| Quatro respostas | [NIST SP 800-39, seção 3.3](https://csrc.nist.gov/pubs/sp/800/39/final) (aceitar, evitar, mitigar, compartilhar ou transferir) e ISO 31000, 6.5 | Tratar, aceitar, transferir e evitar com uma frase cada; a resposta atual com prazo, limite aceito (apetite aprovado da categoria) e se está acima ou dentro dele |
| Histórico | Trilha de auditoria por registro (mesmo princípio da UX-9 e da trilha da U19) | Registro, revisões, pedidos de queda do residual e aceites, do mais novo para o mais antigo; "Ver tudo" abre a trilha para admin e auditor, e o histórico do fornecedor para os demais |

Resultado: no caminho certo. Diferenças em relação à página 27, com motivo: (1) o topo segue o da UX-4 e o caminho fica acima do título, com "Voltar para o registro de riscos", como nas outras telas (o topo é da UX-17); (2) as cores da matriz são as da escala de risco do app (tokens da UX-0a), não as do desenho, para o mesmo nível ter a mesma cor em todas as telas; (3) "Editar", "Encerrar risco" e "Mudar resposta" abrem o risco na aba Riscos do fornecedor, onde os formulários já existem com as regras do banco (aceite, SoD, encerramento com arquivo), em vez de duplicar formulários; esses botões só aparecem para admin e analista com o risco aberto; (4) a ficha mostra também a data da próxima revisão e os controles existentes, que o desenho não tem. Na mesma fatia: Novo e Editar fornecedor passam a voltar para a lista com aviso quando a pessoa não é da equipe de TPRM (o banco já recusava gravar; achado do teste de tela da UX-10), e o rascunho do cadastro volta na etapa em que a pessoa estava.

## Conferência com o mercado da UX-10 (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 20 Cadastro em etapas | [GOV.UK Design System, páginas de pergunta](https://design-system.service.gov.uk/patterns/question-pages/) e [conferir respostas](https://design-system.service.gov.uk/patterns/check-answers/) (poucas perguntas por vez, revisão com "Alterar" antes de enviar); [ServiceNow TPRM, questionário de risco inerente](https://www.servicenow.com/community/grc-articles/third-party-risk-management-gt-inherent-risk-questionnaires-irqs/ta-p/3305039) (o tier sai das respostas do intake) | Quatro etapas: quem é o fornecedor; dado pessoal, acesso, volume e integração; dependência do negócio e regulação; conferir. Perguntas em botões de opção com o rótulo inteiro clicável; "Continuar" confere só os campos da etapa; a última etapa lista tudo com "Alterar" |
| Tier enquanto responde | Mesmo princípio do ServiceNow (classificação calculada do questionário inerente) | Prévia do tier ao lado, com o motivo em uma frase e o que o tier exige (questionário, parecer, reavaliação). O piso de Tier 1 da 052 já aparece antes da última resposta; o tier gravado é o do banco |
| 21 Aviso de repetido | Prática comum de deduplicação no cadastro de terceiros (fornecedor duplicado espalha avaliação e achados) | Compara o nome sem acento, caixa e sufixo (Ltda, S.A.) com os cadastros que a pessoa vê, com até 2 letras de diferença, e mostra o link para abrir o existente. Só aviso: nomes parecidos podem ser empresas diferentes |
| Rascunho | [WCAG 2.2, 3.3.7 Entrada redundante](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) e GOV.UK "keep what the user entered" | O que foi preenchido fica no armazenamento desta aba do navegador e volta ao recarregar; sai ao cadastrar, ao descartar ou ao fechar a aba. Nunca vai para o servidor |

Resultado: no caminho certo. Diferenças em relação à página 7, com motivo: (1) o topo segue o da UX-4 (fica para a UX-17); (2) as quatro perguntas de tiering ficaram como no desenho, mas "Quanto o negócio depende dele?" foi para a etapa 3, junto da criticidade, porque é continuidade; (3) "Sim" na integração abre os cenários e a marcação de essencial, que o desenho não mostra e o banco usa para o nível de acesso; (4) as faixas de volume ficam na dica embaixo ("Poucas é menos de 1 mil titulares..."), para os botões não quebrarem linha; (5) o rascunho é da aba do navegador, não do servidor, para não guardar cadastro pela metade no banco; (6) a edição de um fornecedor continua com o formulário completo, porque ali a pessoa muda um campo e salva.

## Conferência com o mercado da UX-9 (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 18 Achados e planos | [ServiceNow TPRM, gerenciar problemas](https://www.servicenow.com/docs/r/governance-risk-compliance/third-party-risk-management/tprm-ws-issue-manage.html) e [artigo da comunidade sobre gestão de problemas e remediação em TPRM](https://www.servicenow.com/community/grc-articles/third-party-risk-management-gt-issue-management-and-remediation/ta-p/3305048) (lista única de problemas de terceiros com responsável, prazo e estado, tarefas de remediação com o terceiro); [SAFE, acompanhamento da remediação de fornecedores até o fechamento verificado](https://safe.security/resources/insights/vendor-remediation-tracking/) (fechar só com evidência validada, separar "com o fornecedor" de "para validar") | Uma lista de todos os achados abertos no escopo de quem vê, com quatro números no topo e filtros por situação; "Com quem" diz se está com você, com o analista, com o fornecedor, com uma pessoa interna ou sem plano; o botão é o próximo passo de quem vê e leva ao ponto da ficha onde a ação já existe com as checagens do banco |
| Validação com segregação | Mesmo princípio da validação de evidência (016) e de ISO/IEC 27001:2022 A.5.3 | "Validar" só aparece para a equipe de TPRM que não enviou a evidência nem é dona da ação; para os demais aparece "Analista de risco" e "Ver plano" |
| Exportar | Relatórios de problemas do ServiceNow TPRM | CSV com as mesmas linhas da tela (escopo da RLS), separador ";" para o Excel em português e texto que começa com = + - @ protegido contra fórmula |

Resultado: no caminho certo. Diferenças em relação à página 5, com motivo: (1) o topo segue o da UX-4 (fica para a UX-17); (2) "Médio" do desenho aparece como "Moderado", o vocabulário único da UX-5, e a severidade vem no selo com fundo usado no resto do app, em vez de quadradinho e texto colorido; (3) além de Validar, Cobrar e Ver plano há "Criar plano", para achado ainda sem ação, porque é o próximo passo real nesse caso; (4) "Com quem" mostra o nome da pessoa interna dona da ação quando há (no desenho, "Dono de negócio"); (5) "Cobrar" leva ao bloco do plano na ficha, onde se gera o link do convite do fornecedor, porque a cobrança por e-mail sai de lá; (6) "Novo achado" abre uma página curta que pede o fornecedor, já que todo achado pertence a um.

## Conferência com o mercado da UX-8 (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 19 Tela de Decisões | [ServiceNow GRC, revisar pedido de exceção](https://www.servicenow.com/docs/r/DDKNGuzcS_gt6P_P4KM3Dg/Lj8Pd9RNx7ql4TrmE2A~5A) e [aprovações pendentes de exceção](https://www.servicenow.com/docs/r/Fh_8fL03pu2DUFUbNbQAvw/VI_dNaSEx1D42ICPoaYfqg) (fila de quem aprova, pedido com justificativa e data de fim da exceção); ISO/IEC 27001:2022 A.5.19 e guia interagências de terceiros de 2023 (decisão revista periodicamente) | Fila "Esperando você" só com o que a pessoa pode aprovar; o pedido inteiro ao lado (calculado × pedido, nota, motivo, achados abertos, quem pediu e quando); aprovar com validade de até 12 meses, recusar com motivo; abas Vigentes, Vencem em 60 dias e Histórico para a revisão periódica |
| Segregação de funções | Mesmo princípio do aceite de risco (ISO 31000; COSO) | Quem pediu vê o próprio pedido sem botão e com o aviso de segregação; fornecedor crítico fica "Com o comitê" para o CISO |

Resultado: no caminho certo. Diferenças em relação à página 4, com motivo: (1) o topo segue o da UX-4 (fica para a UX-17); (2) para quem não aprova, a primeira aba se chama "Esperando aprovação" e mostra todos os pedidos, sem formulário, para o analista acompanhar o que pediu; (3) o motivo é um campo só para aprovar ou recusar, e a data "Válida até" vale só para aprovar; (4) "Médio" do desenho aparece como "Moderado", o vocabulário único da UX-5; (5) a data vem preenchida com 6 meses, dentro do máximo de 12.

## Conferência com o mercado da UX-7b (22/12/2026)

| Item | Referência | O que fizemos |
|---|---|---|
| 22 Decisão no topo do perfil | [ServiceNow TPRM, notas e classificação do fornecedor](https://www.servicenow.com/docs/r/governance-risk-compliance/third-party-risk-management/vendor-ratings-scoring.html) (classificação geral no topo do registro, detalhe abaixo); pirâmide invertida do desenho (página 15) | Bloco do topo com o veredito calculado ou a decisão vigente/pendente, a frase "Nota N de 100, conceito X. N bloqueios. N achados abertos." e o botão da ação só para quem pode: "Registrar decisão" (analista), "Aprovar ou recusar" (CISO/comitê, nunca quem decidiu), "Concluir a revisão" (avaliação em revisão) ou "Ver a ficha da decisão" |
| Confirmar antes de decidir (página 9) | [WCAG 2.2, 3.3.4 Prevenção de erro](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html); [Microsoft, confirmações](https://learn.microsoft.com/en-us/windows/win32/uxguide/mess-confirm) (botão com o verbo da ação); [eBay Playbook, confirmation dialog](https://playbook.ebay.com/design-system/components/confirmation-dialog) | A janela repete o que vai ser gravado (veredito, nota, calculado, validade, justificativa); botões "Voltar e revisar" (foco inicial) e "Registrar <veredito>"; quando é exceção, diz que fica pendente e quem aprova; quando o banco recusaria, diz o motivo e não mostra o botão de enviar |

Resultado: no caminho certo. Diferenças em relação às páginas 9 e 15, com motivo: (1) o título e o texto de introdução da página ficam (o desenho começa no bloco escuro; o topo de todas as telas é a UX-17); (2) os três cartões, as notas por domínio e "Onde as fontes não batem" seguem o leiaute atual, que é a UX-17 (página por página); (3) no tema escuro o bloco é um cartão com borda verde, como o próximo passo da ficha (UX-7); (4) "Vale até" de uma exceção aparece como "Quem aprovar define (até 12 meses)", porque a validade da exceção é escolhida por quem aprova (`approve_vendor_decision`); (5) com controle obrigatório não atendido o calculado aparece como "Vetado (controle obrigatório)", que é o único veredito que o banco aceita nesse caso.

## Conferência com o mercado da UX-7 (22/12/2026)

| Tema | Referência | O que adotamos |
|---|---|---|
| Ficha em abas | [WAI-ARIA APG, padrão de abas](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/); [GOV.UK Design System, abas](https://design-system.service.gov.uk/components/tabs/); a ficha do terceiro no [ServiceNow TPRM](https://www.servicenow.com/docs/r/zurich/governance-risk-compliance/tprm-ws-home-page.html) também separa avaliações, problemas e riscos em abas | Abas com `role="tab"`, setas e Home/End; cada aba é um link `?aba=`, então funciona sem JavaScript e o endereço pode ser copiado; âncora antiga abre a aba que tem o bloco |
| Onde o fornecedor está | [GOV.UK, lista de tarefas](https://design-system.service.gov.uk/patterns/complete-multiple-tasks/) (estado de cada etapa em texto) | Cinco etapas com "Concluído", "Agora" e "Depois" em texto, não só em cor; `aria-current="step"` na etapa atual |
| Próximo passo | ServiceNow e OneTrust mostram a ação pendente no topo do registro | Um bloco "Próximo passo" com um botão só, que aparece apenas para quem pode fazer a ação (analista decide; admin e analista enviam e revisam); quem não pode vê o texto e um link de leitura |
| Enviar questionário pela ficha (item 15) | Fluxo do ServiceNow (avaliação a partir do terceiro) | "Enviar questionário" abre o montador já com o fornecedor, que preenche tier e tipo |

Resultado: no caminho certo. Diferenças em relação à página 6, com motivo: (1) o topo segue o da UX-4 (fica para a UX-17); (2) o Resumo também traz o dono de negócio e a criticidade, que eram blocos da página antiga e o tour da demo aponta para o dono; (3) "Médio" do desenho aparece como "Moderado", o vocabulário único da UX-5; (4) o próximo passo não repete a nota (ela está no perfil de risco, que a UX-7b traz para o topo); (5) no tema escuro o bloco do próximo passo é um cartão com borda verde, em vez do fundo invertido, para não ofuscar.

## Conferência com o mercado da UX-6 (22/12/2026)

| Tema | Referência | O que adotamos |
|---|---|---|
| Página de tarefas por pessoa | [ServiceNow TPRM, página de tarefas no workspace](https://www.servicenow.com/docs/r/DDKNGuzcS_gt6P_P4KM3Dg/gaLyBwfJ7_fMTjBzUtB4yg) ("My tasks"); OneTrust e Archer abrem no mesmo tipo de caixa de tarefas | A Início é a lista do que está com a pessoa, em ordem de prazo, vencidas primeiro, com o botão que leva à tela da ação |
| O que espera outra pessoa | ServiceNow ("solicitado por mim") e o painel de pedidos do OneTrust | Bloco "Aguardando outra pessoa": aceites, quedas de risco, exceções, apetite e modelo que a pessoa pediu, e questionários com o fornecedor |
| Quem vê o quê | Mínimo privilégio; regra do projeto (esconder não é controle) | Cada lista é lida com a sessão da pessoa, então o RLS filtra; a tela só aplica a segregação de funções que o banco já exige (quem enviou a correção não a valida; quem pediu não aprova) |
| Prazo honesto | [GOV.UK, datas](https://www.gov.uk/guidance/style-guide/a-to-z-of-gov-uk-style) | "Venceu há 3 dias", "Hoje", "Em 5 dias"; tarefa cujo fluxo não tem prazo mostra "Sem prazo", em vez de um prazo inventado |

Resultado: no caminho certo. Diferenças em relação à página 3, com motivo: (1) o topo segue o da UX-4 (sino, nome e Sair; sem "Dados sintéticos" e "Notificações (2)" em texto), porque o cabeçalho é de todas as telas e fica para a UX-17; (2) os números e as tarefas são os do banco de cada papel, não os do desenho; (3) "Revisar respostas", "Registrar decisão", aceites e aprovações aparecem como "Sem prazo", porque esses fluxos ainda não têm prazo no banco.

## Conferência com o mercado da UX-5 (22/12/2026)

| Item | Referência | O que adotamos |
|---|---|---|
| 24 Menu e cabeçalho fixos | [WCAG 2.2, 2.4.11 Foco não escondido](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html); padrão de ServiceNow e OneTrust (barra lateral fixa) | Menu lateral e cabeçalho ficam ao rolar; `scroll-padding-top` para o foco e as âncoras não ficarem atrás do cabeçalho |
| 26 Um só vocabulário | [GOV.UK, estilo](https://www.gov.uk/guidance/style-guide/a-to-z-of-gov-uk-style) (números e plurais por extenso, sem parênteses) | Nível "Moderado" em todas as telas (antes "Médio" em duas); `plural()` no lugar de "controle(s)" e "1 altos"; papel depois de "·", sem parênteses duplos; teste novo `plural-com-parenteses` |
| 27 Área de clique de 24 px | [WCAG 2.2, 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) | Já resolvido na UX-0b (`summary` com 24 px de altura mínima); o axe confirma em todo PR |
| 28 404 em português | [GOV.UK Design System, página não encontrada](https://design-system.service.gov.uk/patterns/page-not-found-pages/) | Título que diz o que houve, causa provável e um caminho; no painel, com o menu |
| 30 Tabela que rola | [WCAG 2.1.1 Teclado](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html); [Deque, região rolável com foco](https://dequeuniversity.com/rules/axe/4.10/scrollable-region-focusable) | Sombra na borda que tem mais conteúdo; a caixa entra no Tab só quando rola, com nome "(role para o lado)" |
| 31 Pular para o conteúdo | [WCAG 2.4.1 Blocos repetidos](https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html) | Primeiro Tab da página mostra "Pular para o conteúdo"; antes eram 17 toques |

Resultado: no caminho certo, sem ajuste no desenho.

## Conferência com o mercado da UX-4 (22/12/2026)

| Tema | Referência | O que adotamos |
|---|---|---|
| Corte em tela pequena | [WCAG 2.2, critério 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) | 320 px de largura (igual a 1280 px com zoom de 400%) sem rolar para o lado; tabela de dados pode rolar dentro da própria caixa, que é a exceção do critério |
| Prova automática | [W3C, avaliação com ferramentas](https://www.w3.org/WAI/test-evaluate/tools/selecting/) | `scripts/a11y/reflow.mjs` mede 26 telas em todo PR, junto do axe; ferramenta não substitui gente, por isso fica a passada com leitor de tela |
| Linguagem da tela | [ISO 24495-1:2023, linguagem simples](https://www.iso.org/standard/78907.html), [GOV.UK, escrever para a web](https://www.gov.uk/guidance/content-design/writing-for-gov-uk) | A tela fala do que a pessoa faz, não de como o sistema foi feito: sem número de migração, "SQL Editor", "RLS" ou "append-only" |
| Leitor de tela | [WebAIM, testar com leitor de tela](https://webaim.org/articles/screenreader_testing/) | Passada com NVDA ou Narrador do Windows na homologação, em login, sino e uma ficha de fornecedor |

Resultado: no caminho certo. Dois ajustes em relação ao desenho: (1) em 320 px o topo mostra só Menu, sino e Sair (nome, avatar e marca voltam a partir de 640 px; "Sair" segue com nome para o leitor de tela); (2) selo (badge) com texto longo quebra a linha em vez de empurrar a tela. "Em breve" no corpo da Início e nas abas da ficha sai na promoção para a demo (5.1), como já estava no plano. A plataforma só diz que atende WCAG depois da passada com leitor de tela.

## Conferência com o mercado da UX-3 (22/12/2026)

| Tema | Referência | O que adotamos |
|---|---|---|
| Aviso ao aprovador | [ServiceNow TPRM, aprovar due diligence](https://www.servicenow.com/docs/r/governance-risk-compliance/third-party-risk-management/tprm-approving.html), [ServiceNow, exceção de política](https://www.servicenow.com/docs/r/DDKNGuzcS_gt6P_P4KM3Dg/q5iSvCFYYfSmW6lqsRflVg), [OneTrust, fluxo de risco](https://kb.wisc.edu/security/114882) | Quem aprova recebe aviso e e-mail com link para o item; a decisão é feita na plataforma |
| Texto do e-mail | [GOV.UK, enviar e-mails e SMS](https://www.gov.uk/service-manual/design/sending-emails-and-text-messages), [GOV.UK Notify, formatação](https://www.notifications.service.gov.uk/using-notify/formatting) | Assunto diz o que é e até quando; um título, o texto e um botão só |
| Golpe por e-mail | [NCSC, phishing](https://www.ncsc.gov.uk/guidance/phishing) | Código nunca no assunto; aprovação nunca por e-mail ou telefone; o e-mail diz isso |

Resultado: no caminho certo. Um ajuste em relação ao desenho: o resumo semanal e as preferências de e-mail (página 52) ficam para a prioridade 2, porque não são dos itens 33 a 35.

## Conferência com o mercado da UX-0b (22/12/2026)

| Componente | Referência | O que adotamos |
|---|---|---|
| Erro de campo | [GOV.UK error message](https://design-system.service.gov.uk/components/error-message), [CMS.gov](https://design.cms.gov/patterns/Forms/error-validation/) | Mensagem logo abaixo do campo, ligada por `aria-describedby`, com `aria-invalid`; diz o que corrigir (WCAG 3.3.1 e 3.3.3) |
| Resumo de erros | [GOV.UK error summary](https://design-system.service.gov.uk/components/error-summary) | A partir de dois erros, resumo no topo que recebe o foco e leva a cada campo |
| Confirmação | [IBM Carbon dialog](https://carbondesignsystem.com/patterns/dialog-pattern), [Elastic](https://eui.elastic.co/pr_8098/new-docs/docs/patterns/confirmation-prompts) | Só no que não tem volta; diz a consequência; botão com o nome da ação, nunca "OK"; foco começa em "Voltar" (WCAG 3.3.4) |
| Tela vazia | [IBM Carbon empty states](https://carbondesignsystem.com/patterns/empty-states-pattern/) | Diz por que está vazio e o próximo passo, só para quem pode dá-lo |
| Verificador | [Playwright + axe](https://playwright.dev/docs/accessibility-testing) | axe dentro do teste do PR, nas telas logadas, com Supabase local (escolha de Tanilo) |

Resultado: no caminho certo. A primeira passada achou 9 violações graves em 62 telas (contraste do selo padrão no tema claro, link sem sublinhado no meio do texto, área de clique dos "Revisar risco" e lista de problemas sem semântica de lista), todas corrigidas no mesmo PR.

## Ideias do mercado para etapas futuras

Pedem regra e código novos. Não entram com a troca do visual.

| Ideia | Etapa | Desenho |
|---|---|---|
| Busca geral com Ctrl K | Nova, depois da prioridade 2 | 61 |
| IA lê a evidência e cita o trecho; a pessoa confirma | I5 | 62 |
| Reaproveitar respostas válidas e pedir ajuda a um colega | I2c | 63 |
| Alertas entre uma avaliação e outra | I8 | 64 |
| Consultar todos os afetados em um incidente | I8 | 65 |
| Mapa de fornecedores dos fornecedores e concentração | I8 | 66 |
| Relatório de uma página para a diretoria | I4 | 67 |
| Checklist de contrato e de saída | I7 e I9 | 68 |
