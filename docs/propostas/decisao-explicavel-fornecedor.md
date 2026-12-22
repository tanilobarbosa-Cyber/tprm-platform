# Proposta: decisão de fornecedor explicável

Status: **direção aprovada por Tanilo em 16/12/2026**: só a D1 (modelo do scorecard configurável e versionado, com ficha da decisão e o indicador de revisão do modelo). Cortadas no mesmo dia: a D2, contestação pelo fornecedor (DP-01, seção 4.2), e a D3, indicadores de decisão (DP-02, seção 4.3). Entrega em fatias pequenas, uma por PR (seção 6). Ainda não implementado. Não há tela de pesos hoje; eles só mudam pelo SQL Editor.
Origem: post sobre fornecedores barrados por score automatizado e o art. 20 da LGPD, lido por Tanilo em 16/12/2026. A pergunta do post: "hoje, um fornecedor barrado pelo score da sua empresa teria a quem pedir revisão?"
Dados: todos os exemplos são sintéticos (fornecedores fictícios, nomes de papel, não de pessoas).

## 1. Resposta curta (conferida no código em 16/12/2026)

| # | Pergunta | Resposta | Onde está |
|---|---|---|---|
| 1 | A decisão é humana ou automática? | **Humana.** O banco calcula um *veredito sugerido*; quem registra a decisão é analista ou admin com MFA, com justificativa de no mínimo 10 caracteres. Veredito mais brando que o calculado é exceção e precisa de uma segunda pessoa (CISO ou comitê; comitê se o fornecedor for crítico), nunca quem decidiu. **Mas:** veredito igual ou mais rígido que o calculado (inclusive "vetado") entra em vigor na hora, com uma pessoa só. Hoje não há IA na decisão (I5 e I6 não foram implementados). | `decide_vendor` na migração 033 (linhas 35 e 90); `approve_vendor_decision` nas migrações 019 e 044 |
| 2 | Os pesos ficam guardados na data da decisão? | **Em parte.** A decisão grava uma foto (`vendor_decisions.snapshot`) com pesos dos domínios, faixas de conceito e faixas de veredito usados naquele momento. Porém: (a) a versão da regra é fixa no código (`'I3-v1'`) e não muda quando um peso muda; (b) os pesos **não são versionados** e **não há tela para ajustá-los**: hoje só mudam pelo SQL Editor do Supabase (`update public.score_domains ...`), sem motivo, sem aprovação e sem data de vigência. Nesse caminho a trilha grava a linha antes e depois, mas com `actor_id` vazio e papel `postgres`, ou seja, sem dizer quem mudou. As permissões do banco também deixariam um admin do app mudar pela API com o próprio login, mas nenhuma tela usa isso; (c) a lista de controles de bloqueio vigentes e o `evidence_min_pct` não entram em `config` (entram só os bloqueios acionados e o mínimo de evidência no bloco `evidence`); (d) a tela de perfil de risco **não lê a foto**: mostra o scorecard recalculado com os pesos de hoje e, da foto, só nota e conceito. | migração 018 (linhas 142 e 419); tela `app/painel/fornecedores/[id]/perfil-risco/page.tsx` (linhas 122 e 450) |
| 3 | As fontes ficam registradas na decisão, com data? | **Sim, quase todas.** A foto traz a avaliação (`assessment_id`, `closed_at`), as notas por domínio, os 5 piores controles, os bloqueios acionados, a qualidade da evidência e o rating externo (`scan_id`, domínio, `scanned_at`, nota e conceito), além dos controles obrigatórios (033). **Faltam:** a lista completa de respostas e pareceres (só os 5 piores vão para a foto; o resto depende de a avaliação concluída continuar intacta), a versão da regra do rating externo e a fonte dele (`passivo_interno` ou `importado`), que ficam só na linha do `external_scans`. A tela não mostra essas fontes para a decisão já registrada. | `scorecard_compute` na migração 018; `external_scans` na 017 |
| 4 | Existe responsável formal pelo modelo? | **Não.** Ninguém é dono do scorecard. Pesos e faixas só mudam por quem tem acesso ao painel do Supabase (SQL Editor) ou, em tese, pelo admin do app via API. Nos dois casos é papel técnico, que pela própria regra da plataforma é papel técnico e não decide risco de negócio (migrações 003, 019 e 025). O apetite de risco (025) já tem o desenho certo: CISO propõe, comitê aprova, versão com declaração, data de revisão e vigência. O scorecard não segue esse padrão. | migração 018 (grants de `update` ao admin) × migração 025 (`risk_appetite`) |
| 5 | O fornecedor tem canal de contestação no portal? | **Não.** O fornecedor nem vê a decisão: `vendor_decisions` só é lido por membros da equipe (e, desde a 040, pelo dono de risco no escopo dele). O portal mostra questionário e plano de ação, nada sobre veredito. Uma revisão hoje só aconteceria por fora (e-mail ao dono do negócio), sem registro. | RLS de `vendor_decisions` (018 e 040); `app/portal/` |

**Em uma frase:** a plataforma decide com uma pessoa no circuito e registra bem *quem* decidiu e *o que* o sistema sugeriu, mas ainda não consegue mostrar *com qual versão do modelo*, nem dar ao fornecedor um caminho registrado para pedir revisão.

## 2. Lacunas

| ID | Lacuna | Gravidade |
|---|---|---|
| L1 | Pesos e faixas sem versão, sem dono, sem aprovação de negócio e sem tela; quem tem acesso ao banco muda o modelo sozinho e a trilha não registra quem foi | Alta |
| L2 | `rule_version` fixo em `'I3-v1'`: duas decisões com pesos diferentes aparecem com a mesma versão | Média |
| L3 | A tela de decisão mostra o cálculo de hoje, não a foto; quem audita uma decisão antiga vê números que não foram os usados | Alta |
| L4 | Foto incompleta: faltam a lista de bloqueios vigentes, todas as respostas e pareceres, e a versão e a fonte do rating externo | Média |
| L5 | Sem canal de contestação: o fornecedor não sabe da decisão nem pode pedir revisão registrada | **Não será tratada** (DP-01, seção 4.2) |
| L6 | Decisão rígida ("vetado", "condicional A") entra em vigor com uma pessoa só; não há segundo olhar quando a decisão barra o fornecedor | Média |
| L7 | O cartão de decisão não mostra o nome de quem decidiu e de quem aprovou (está no banco e no `audit_log`, não na tela) | Baixa |
| L8 | Sem carta de decisão para o fornecedor, com critérios em linguagem clara (existe carta de aceite de risco, migração 026, mas não de decisão) | Média |

## 3. Riscos

**LGPD art. 20 (revisão de decisão automatizada).** O direito é do **titular**, pessoa natural, e vale para decisão tomada *unicamente* com base em tratamento automatizado. Hoje a plataforma fica fora do núcleo do artigo por dois motivos: só cadastra pessoa jurídica (`synthetic_tax_id` aceita só formato de CNPJ) e uma pessoa registra a decisão. Três pontos mudam esse quadro:
- **Carimbo.** Se o analista sempre copia o veredito calculado, a decisão é humana no papel e automática na prática. Um juiz ou a ANPD olharia a taxa de decisões iguais ao calculado e o tempo gasto. A justificativa obrigatória ajuda, mas não prova revisão real.
- **Autônomo e MEI.** Se um dia a plataforma aceitar fornecedor pessoa física (ou MEI, em que a empresa se confunde com a pessoa), o fornecedor é titular e o art. 20 se aplica direto, inclusive o §1º: informações claras sobre critérios e procedimentos, respeitados os segredos comercial e industrial.
- **Dados de sócios.** Se entrar mídia negativa, PEP ou processos de sócios e administradores, eles são titulares afetados pela decisão.

**LGPD art. 6º (princípios).** Mesmo sem titular, os princípios são a régua de boa prática e valem para o dia em que houver: **transparência** (VI) e **livre acesso** (IV) pedem que o critério seja informável; **qualidade dos dados** (V) pede que a decisão use a resposta e a evidência corretas e permita correção; **não discriminação** (IX) pede que o modelo não penalize por critério sem relação com o risco; **responsabilização e prestação de contas** (X) pede demonstrar como se chegou à decisão, que é exatamente o que L1 a L4 enfraquecem.

**ISO/IEC 27036 (segurança na relação com fornecedores).** A norma trata seleção de fornecedor como processo com critérios definidos, documentados, aplicados de forma consistente e revistos periodicamente, com papéis e responsabilidades claros. L1 (modelo sem dono e sem revisão) é o ponto mais fraco diante dela; o retorno ao fornecedor acontece no fluxo normal de avaliação e plano de ação (ver DP-01). Na ISO/IEC 27001:2022, o mesmo aparece nos controles A.5.19 e A.5.20 (requisitos de segurança na relação e nos acordos com fornecedores).

**Trilha de auditoria.** O `audit_log` guarda a linha inteira antes e depois de cada mudança em `score_domains`, `score_grades`, `score_verdicts`, `score_blockers` e `vendor_decisions`, e não aceita alteração nem exclusão. É bom, mas como os pesos hoje só mudam pelo SQL Editor, a linha fica sem autor (`actor_id` vazio, papel `postgres`). E mesmo com autor, não responde "por que o peso de Acesso caiu de 12 para 8 em tal data, e quem aprovou". Uma mudança de modelo sem motivo registrado é um achado clássico de auditoria. Os limites já aceitos da trilha (RA-03 e RA-04 no SPEC) continuam valendo.

## 4. Desenho aprovado

Uma frente, a D1, entregue em fatias (seção 6). D2 e D3 foram cortadas (DP-01 e DP-02). Seguem padrões que a plataforma já usa (apetite de risco 025, segregação de funções 019).

### 4.1 D1: modelo do scorecard configurável e versionado (fecha L1 a L4 e L7)

**Onde:** tela nova **Configurações › Modelo do scorecard**. Hoje não existe tela para isso.

**O que se configura (cada empresa a sua):**
- **peso por domínio**, somando 100;
- **peso por controle** (criticidade de 1 a 5), hoje só no banco;
- **faixas** de conceito (A a E) e de veredito;
- **bloqueadores** (controle que força "vetado", com tier e dado sensível);
- **desconto para "Sim" sem evidência**: a resposta "Sim" com parecer "só declara" ou "insuficiente" vale menos que 100 (padrão sugerido: 50, configurável). Hoje vale 100 e só baixa a confiança;
- ~~**perfis de peso por tipo de fornecedor**~~ (cancelado em 22/12/2026; ver a etapa 4 do ROADMAP: o tipo já escolhe as perguntas, o domínio sem nota sai da conta e a ficha mostra o peso que valeu) (segunda etapa da D1): por exemplo, SaaS com dado sensível pesa mais Privacidade, Desenvolvimento e Vulnerabilidades; consultoria sem acesso a dado pesa mais Pessoas e Governança. Sem perfil, vale o modelo geral.

**Quem e como:**
- o **CISO edita** uma proposta de versão, com motivo obrigatório, e é o **dono do modelo**;
- o **comitê aprova**, nunca quem propôs; versão aprovada vira vigente com data, e a anterior fica no histórico (nada se edita nem apaga);
- revisão anual (`review_due`), com alerta quando vencer;
- o admin técnico e o SQL Editor deixam de ser o caminho normal: um trigger recusa mudança nas tabelas do modelo fora da função de ativação.

**Modelo padrão de fábrica:** a versão inicial `M-2026-01` registra os pesos atuais, sem mudança (fatia 2.2). A primeira proposta pelo fluxo novo, `M-2026-02` (fatia 2.4), traz dois ajustes da análise de 16/12/2026: **Vulnerabilidades de 6 para 10** e **Privacidade de 12 para 14**, compensados em Governança (8 → 5), Saída (4 → 3), IA (4 → 3) e Pessoas (4 → 3). Soma 100. A tabela final fica no SPEC 5.2 quando a D1 for implementada.

**Na decisão:** `scorecard_compute` grava `model_version` e `config_sha256` (em vez do `'I3-v1'` fixo), mais bloqueios vigentes, todas as respostas com parecer e `rule_version` e `source` do rating externo. Um desvio por fora do fluxo aparece porque o hash da decisão deixa de bater com o da versão.

**Ficha da decisão:** na tela de perfil de risco, uma decisão registrada abre a ficha montada **só a partir da foto**: versão e dono do modelo, pesos usados, fontes com data, bloqueios, veredito calculado × decidido, **quem decidiu e quem aprovou, com nome**. Se o modelo mudou depois, aparece o aviso "esta decisão usou M-2026-01; a vigente é M-2026-02". O cálculo de hoje continua como **prévia**, com rótulo claro.

**Risco residual:** o dono do projeto no Supabase sempre consegue mexer no banco. A trava é o trigger mais o hash na decisão.

### 4.2 Decisão de produto DP-01: sem canal de contestação pelo fornecedor (D2 cortada)

**Data:** 16/12/2026. **Decidido por:** Tanilo Barbosa. **Status:** aceita.

**Contexto.** O post que originou esta proposta pergunta se um fornecedor barrado por um score teria a quem pedir revisão. A primeira versão desta proposta trazia uma D2: o fornecedor contestaria um achado no plano de ação do portal, e outra pessoa decidiria.

**Decisão.** Não haverá canal de contestação do veredito nem do achado pelo fornecedor. A plataforma investe em tornar a decisão **explicável** (D1), não **contestável**.

**Motivos.**
1. **O art. 20 da LGPD não se aplica ao caso.** O direito de revisão é do **titular** (pessoa natural) e vale para decisão tomada **unicamente** com base em tratamento automatizado. Aqui o fornecedor é pessoa jurídica, o banco só sugere o veredito e uma pessoa com MFA decide, com justificativa obrigatória; a exceção ainda passa por uma segunda pessoa (CISO ou comitê). Não há IA na decisão.
2. **Não é prática de mercado.** Em geral, ferramentas e programas de TPRM não oferecem ao fornecedor um recurso formal contra o veredito. O diálogo acontece no fluxo normal: o fornecedor já pode corrigir respostas devolvidas, enviar evidência e cumprir o plano de ação, e uma nova avaliação gera nova decisão.
3. **A D1 já entrega a explicação.** Com o modelo versionado e a ficha da decisão lida da foto, a empresa consegue demonstrar a qualquer momento como chegou ao resultado: versão e dono do modelo, pesos, fontes com data, bloqueios, quem decidiu e quem aprovou. É isso que sustenta a prestação de contas (art. 6º, X) e a auditoria.
4. **Custo e superfície de ataque.** Um canal novo no portal traria texto livre e arquivo do fornecedor, novos prazos e uma fila a mais, sem ganho proporcional.

**Consequências.**
- Lacunas L5, L6 e L8 ficam registradas e não serão tratadas.
- **Gatilhos para rever esta decisão:** (a) a plataforma passar a aceitar fornecedor pessoa física, autônomo ou MEI; (b) entrarem dados pessoais de sócios ou administradores (PEP, mídia negativa, processos); (c) a IA passar a definir a nota ou o veredito. Em qualquer um, há titular afetado e o art. 20 volta a valer: a contestação precisa existir, aberta ao titular.

### 4.3 Decisão de produto DP-02: sem indicadores de concordância com o modelo (D3 cortada)

**Data:** 16/12/2026. **Decidido por:** Tanilo Barbosa. **Status:** aceita.

**Contexto.** A D3 propunha medir a taxa de decisões iguais ao veredito calculado, a taxa de exceções e o tempo até decidir, para flagrar revisão humana de fachada (carimbo).

**Decisão.** Esses indicadores não entram. Fica **um só**: **"Modelo do scorecard sem revisão há mais de 12 meses"** (meta 0), entregue junto com a D1.

**Motivos.**
1. **O mercado mede o ciclo da avaliação**, não a concordância com a máquina. Os indicadores de TPRM da plataforma (TPRM-01 a 10) já cobrem cobertura, prazo e achados.
2. **A revisão humana acontece ao longo da avaliação**, não só no veredito final: o analista dá parecer em cada evidência, devolve perguntas não atendidas ao fornecedor, pede evidência, comenta e registra achados antes de decidir. Concordar com o veredito calculado no fim é o resultado esperado desse trabalho, não sinal de carimbo.
3. **O dono do modelo precisa de cobrança periódica**: por isso fica o indicador de revisão do modelo, que fecha o ciclo da D1 (ISO/IEC 27036: critérios revistos periodicamente).

**Consequências.** Se um dia a IA passar a sugerir o parecer da evidência (I5), a concordância entre IA e humano volta a ser medida, como já previsto no aceite do I5.

### 4.4 Decisão de produto DP-03: régua única de conceito e veredito, sem faixas por tier

**Data:** 21/12/2026. **Decidido por:** Tanilo Barbosa. **Status:** aceita.

**Contexto.** A revisão independente apontou duas coisas (U4 e U9): a letra do conceito e o veredito usam faixas diferentes (nota 87 sai "B" e "aprovado"), e a régua é igual para todo tier.

**Decisão.** Uma régua só: o conceito A começa na nota mínima de aprovado, B na de condicional B e C na de condicional A; D e E ficam dentro de vetado. O banco recusa proposta de versão nova fora disso (migração 069). Não haverá faixas de aprovação por tier.

**Motivos.**
1. **Letra e decisão não podem se contradizer.** Na auditoria, "B aprovado" ou "C condicional B" pede explicação que a regra não tem.
2. **O mercado usa o tier para profundidade e frequência, não para outra régua.** Os guias de tiering ([UpGuard](https://www.upguard.com/blog/vendor-tiering-mapping-to-inherent-risk), [Mitratech](https://mitratech.com/resource-hub/blog/third-party-risk-scoring-tiering/)) ligam o tier ao tamanho do questionário, à evidência exigida e ao prazo de reavaliação. A plataforma já faz isso: questionário por tier (054), prazo de reavaliação (059), piso por domínio crítico mais duro no Tier 1 (056) e bloqueios.
3. **Faixas por tier multiplicariam a régua** (três tiers vezes quatro vereditos) sem ganho claro, e tornariam a decisão mais difícil de explicar.

**Consequências.** A régua nova entra pelo fluxo da 2.4: o CISO propõe a M-2026-03 (A 86, B 71, C 51, D 31, E 0) e o comitê aprova. Nenhum veredito muda; só a letra de algumas notas. O veredito ainda pode ficar abaixo da letra por bloqueio, piso, inconclusivo ou baixa confiança, e a ficha mostra o motivo. **Gatilho para rever:** se um dia o mesmo fornecedor puder ser aprovado com notas diferentes conforme o tier por exigência de norma ou regulador.

### 4.5 Fora do escopo agora (pré-requisitos registrados)

- **Dados pessoais de sócios, PEP, mídia negativa, processos:** não entram. Se um dia entrarem, antes: base legal definida e registrada (por exemplo, obrigação legal para setores sujeitos à Lei 9.613/1998, ou legítimo interesse com teste de balanceamento), minimização, entrada no ROPA (036), triagem de RIPD (037), retenção, e um canal de contestação aberto ao **titular** (gatilho de revisão da DP-01), não só ao fornecedor.
- **Fornecedor pessoa física ou autônomo:** a plataforma só aceita CNPJ. Se mudar, é gatilho de revisão da DP-01: a explicação e a revisão viram obrigação legal (art. 20).
- **IA na decisão (I5, I6):** continua sem nota final por IA. Quando entrar, a ficha da decisão grava modelo e versão do prompt, como já previsto no I5.
## 5. Critérios de aceite

Cada item vira teste SQL em `supabase/tests/`, como nas migrações anteriores.

**D1**
1. Só o CISO propõe versão do modelo e só o comitê aprova, nunca quem propôs; admin e analista são recusados.
2. Mudança direta em `score_domains`, `score_grades`, `score_verdicts`, `score_blockers` ou no peso do controle, fora da função de ativação, é recusada.
3. Pesos por domínio somam 100 em toda versão; faixas sempre em ordem.
4. Toda decisão nova grava `model_version` e `config_sha256`; ativar outra versão depois não altera decisão anterior nem a ficha dela.
5. "Sim" com parecer "só declara" ou "insuficiente" vale o desconto configurado (teste com o padrão 50).
6. ~~Perfil por tipo de fornecedor~~ (cancelado em 22/12/2026): o tipo de solução escolhe as perguntas; o domínio sem nota sai da conta e o peso se divide entre os outros, e a ficha mostra o peso que valeu.
7. A ficha da decisão mostra os pesos da foto, não os de hoje (decidir, ativar outra versão, conferir a ficha).

**Geral**
8. Tudo no `audit_log`. Demo só com fornecedores sintéticos: duas decisões do mesmo fornecedor em versões diferentes do modelo, cada ficha mostrando os pesos do seu dia.

## 6. Entrega em fatias (uma por PR)

Cada fatia tem entrega visível e critério de aceite próprio, com teste SQL quando mexe no banco. Numeração igual à do ROADMAP (etapa 2).

| Fatia | Entrega visível | Critério de aceite |
|---|---|---|
| 2.1 | Tela **Configurações › Modelo do scorecard**, só leitura: pesos por domínio, peso de cada controle, faixas e bloqueadores de hoje | Todo membro com MFA vê; nada é editável; os números batem com as tabelas `score_*` |
| 2.2 *(feita na migração 065)* | **Versão e hash na decisão:** versão inicial M-2026-01 com os pesos atuais; cada decisão nova grava `model_version`, `config_sha256` e a foto completa (bloqueios vigentes, todas as respostas, versão e fonte do rating externo) | Decisão nova sai com versão e hash; decisões antigas ficam como "anterior ao versionamento" |
| 2.3 *(feita na migração 066)* | **Ficha da decisão** no perfil de risco, lida só da foto, com nome de quem decidiu e de quem aprovou e aviso de modelo alterado | Mudar um peso depois de decidir não muda a ficha; o cálculo de hoje aparece como "prévia" |
| 2.4 *(feita na migração 067)* | **Proposta e aprovação:** o CISO propõe nova versão com motivo na tela; o comitê aprova ou recusa; a aprovada vira vigente. Na demo, a proposta M-2026-02 traz Vulnerabilidades 10 e Privacidade 14 | Só o CISO propõe, só o comitê aprova, nunca quem propôs; pesos somam 100; faixas em ordem |
| 2.5 *(feita na migração 068)* | **Trava no banco:** mudança direta nas tabelas do modelo, inclusive pelo SQL Editor sem a função de ativação, é recusada; a ficha avisa se o hash não bate | Teste: `update score_domains` direto falha; ativação pela função passa |
| 2.4b *(feita na migração 069)* | **Régua única** (DP-03): o conceito A, B e C começa na nota de aprovado, condicional B e condicional A; o banco recusa proposta fora disso; a tela marca a régua pendente. Na demo, a M-2026-03 traz A 86, B 71, C 51, D 31 | Proposta desalinhada é recusada com os números; a M-2026-03 aprovada não muda nenhum veredito |
| 2.6 *(feita na migração 070)* | **Parâmetros na versão do modelo:** a proposta muda o valor do "Sim" sem evidência (padrão 50, de 0 a 75), o mínimo de evidência (60) e a cobertura mínima (70), estes de 50 a 100 | Fora do limite é recusado; aprovada, o valor vai para `org_settings` dentro da trava e entra no hash da versão |
| 2.7 *(em PR, migração 071)* | **Indicador TPRM-11 "Modelo do scorecard sem revisão há mais de 12 meses"** na tela de indicadores (meta 0). Revisão = versão nova aprovada ou "revisado, sem mudança" registrado pelo comitê | Aparece vermelho quando a revisão vence; entra no CSV e na foto diária; revisão sem mudança zera o prazo |
| 4.1 | ~~cancelada em 22/12/2026~~ **Perfis de peso por tipo de fornecedor** (etapa 4 do ROADMAP): cadastro do perfil dentro da versão do modelo | Perfil passa pelo mesmo fluxo de proposta e aprovação |
| 4.2 | ~~cancelada em 22/12/2026~~ Cálculo usa o perfil do tipo de solução; a ficha mostra qual perfil valeu | Sem perfil, vale o modelo geral; teste com dois tipos de fornecedor |

### 6.1 Conferência com o mercado antes de cada fatia

Pedido do Tanilo em 21/12/2026: antes de cada fatia, cruzar o desenho com o que o mercado faz, na regra de negócio e na TI.

**Fatia 2.2 (migração 065), conferida em 21/12/2026:**

| O que o mercado e a auditoria esperam | Como a 2.2 atende |
|---|---|
| Controle de versão explícito do modelo de pontuação, das regras e dos limites, com cada mudança documentada, versionada e datada ([AuthBridge, governança e controle de mudança em TPRM](https://insights.authbridge.com/tprm/third-party-risk-due-diligence-buying/requirements-rfp-framing/governance-workflows-change-control/index.html)) | `scorecard_models` com uma linha por versão (M-AAAA-NN), JSON e SHA-256 congelados, data de início e nota |
| Caso histórico mostra a versão da configuração que valia na hora da decisão; a exportação para auditoria cita essa versão; nunca sobrescrever a configuração sem guardar a anterior (mesma fonte) | Cada decisão grava a versão e o hash pelo banco, e a foto leva o modelo inteiro; versão gravada não muda nem é apagada |
| Inventário dos modelos em uso, documentação para quem não conhece o modelo entender como ele funciona, e revisão ao menos anual ([SR 11-7, Federal Reserve](https://www.federalreserve.gov/supervisionreg/srletters/sr1107.htm); substituída em abril de 2026, ver a nota da fatia 2.4) | A tela Modelo do scorecard já documenta pesos e regras (2.1) e agora mostra a versão vigente; a revisão anual é o indicador da 2.7 |
| Ferramentas comuns de VRM recalculam a nota com a configuração atual ([ServiceNow, cálculo da nota do fornecedor](https://www.servicenow.com/docs/r/governance-risk-compliance/third-party-risk-management/vendor-ratings-scoring.html)) | Aqui a foto da decisão nunca é recalculada; o cálculo de hoje aparece à parte (a "prévia" da 2.3). É mais rígido que o padrão dessas ferramentas, de propósito, para a decisão ser explicável |
| Mudança na configuração passa por revisão e assinatura do dono do risco antes de entrar em vigor (AuthBridge) | Ainda não: é a 2.4 (CISO propõe, comitê aprova) e a 2.5 (trava no banco). Até lá, mudança direta é marcada na decisão e na tela, não barrada |

Conclusão: estamos no caminho certo. A lacuna que sobra, aprovação antes da mudança, já está nas fatias 2.4 e 2.5.

**Fatia 2.3 (migração 066), conferida em 21/12/2026:**

| O que o mercado e a auditoria esperam no registro da decisão | Como a 2.3 atende |
|---|---|
| A decisão (aprovado, aprovado com condições, recusado), quem decidiu, com qual papel e em que data ([Safe Security, relatório de avaliação de fornecedor](https://safe.security/resources/insights/vendor-risk-assessment-report/)) | Veredito, calculado e exceção; nome e papel de quem decidiu e de quem aprovou **congelados na data** (antes só existia o nome de hoje) |
| Condições da aprovação ligadas a itens de remediação (mesma fonte) | A foto passa a guardar os achados abertos na data, com severidade, prazo e número de ações |
| Risco aceito com justificativa e data de validade; próxima reavaliação (mesma fonte) | Exceção com justificativa, nota da aprovação e validade; "vale até" da reavaliação |
| Explicar como a nota foi determinada, com o mesmo modelo para todas as avaliações; registro único com versão e aprovações ([UpGuard, avaliações à prova de auditoria](https://www.upguard.com/blog/writing-audit-proof-risk-assessments.md)) | Modelo, hash, pesos por domínio, bloqueios, pisos, evidência e todas as respostas, lidos da foto; aviso quando o modelo mudou depois |
| Reexecução pelo auditor ("re-performance") (UpGuard) | Parcial: a foto tem tudo para refazer a conta (modelo e respostas), mas a ficha ainda não refaz e compara sozinha. Fica como melhoria possível depois da 2.5 |

Conclusão: no caminho certo. Duas diferenças conscientes: a ficha não recalcula nada (o cálculo de hoje é só prévia), e o nome congelado vale só para decisões novas; as antigas mostram o nome de hoje, marcado.

**Fatia 2.4 (migração 067), conferida em 22/12/2026:**

| O que o mercado e a auditoria esperam na mudança do modelo | Como a 2.4 atende |
|---|---|
| Quem cria a mudança não a aprova ("maker-checker", quatro olhos), com papéis separados na configuração da regra ([OneSpan, regras com papéis de maker e checker](https://docs.onespan.com/docs/designing-rules-with-maker-and-checker-roles); [ServiceNow GRC, configuração de aprovadores](https://www.servicenow.com/docs/r/C17ZqvSaMwUVpMBg8Nc5sg/wEapy8UejGnCjEseNfNtjw)) | Só o CISO propõe e só o comitê aprova ou recusa, ambos com MFA; o banco recusa quem propôs decidindo (regra na função e restrição na tabela) |
| Mudança documentada, versionada e datada, com aprovação registrada antes de entrar em vigor, sem sobrescrever a anterior ([AuthBridge](https://insights.authbridge.com/tprm/third-party-risk-due-diligence-buying/requirements-rfp-framing/governance-workflows-change-control/index.html)) | Proposta com motivo obrigatório, o modelo inteiro e o hash; aprovada, vira M-AAAA-NN com quem propôs, quem aprovou e o parecer; a anterior fica como "anterior" com data de fim |
| "Desafio efetivo" por pessoas independentes, com competência e autoridade, e documentação que ajude a gerir mudanças no modelo ([guia interagências de risco de modelo, abril de 2026, resumo da KPMG](https://kpmg.com/us/en/articles/2026/model-risk-management-revised-interagency-guidance-reg-alert.html)) | O comitê é a segunda linha que desafia a proposta do CISO e precisa registrar parecer; a tela mostra item a item o que muda |
| A aprovação vale para a proposta que foi analisada, não para o que estiver no sistema na hora (controle de mudança) | A aprovação confere que o modelo não mudou desde a proposta (versão e hash de partida) e que o modelo aplicado tem o hash proposto; se não, nada muda |

**Correção sobre a SR 11-7:** em abril de 2026 as agências americanas publicaram um guia revisado que substitui a SR 11-7. Ele estreita a definição de "modelo" e deixa de fora processos determinísticos baseados em regras, como este scorecard. Por isso a SR 11-7 e o guia novo servem aqui como boa prática, não como exigência; a referência da fatia 2.2 continua válida nesse sentido.

Conclusão: no caminho certo. Duas diferenças conscientes: (a) a proposta muda pesos dos domínios e faixas; bloqueios e parâmetros (mínimo de evidência, desconto, cobertura) seguem iguais à versão de partida e entram no fluxo quando forem editáveis; (b) ainda não há análise de impacto antes de aprovar (quantos fornecedores mudariam de veredito com a versão nova). Depois da aprovação, o quadro "Decisões afetadas pela regra atual" já mostra o efeito. A régua única de conceito e veredito e as faixas por tier (U4 e U9 da revisão independente) mudam a regra de cálculo, não só os números, e foram propostas como fatia própria.

**Fatia 2.5 (migração 068), conferida em 22/12/2026:**

| O que o mercado e a auditoria esperam | Como a 2.5 atende |
|---|---|
| Mudança em produção só pelo processo de mudança aprovado, sem atalho (ISO/IEC 27001:2022, A.8.32 gestão de mudanças) | As tabelas do modelo recusam qualquer gravação fora da aprovação do comitê, também pelo SQL Editor e pela chave de serviço |
| Acesso privilegiado restrito e controlado; o administrador do sistema não altera regra de negócio sozinho (A.8.2 e A.5.3 segregação de funções) | Nem o dono do banco grava direto; a única porta é `decide_scorecard_model`, que exige comitê com MFA e proposta de outra pessoa |
| Quando não dá para impedir o superusuário, detectar e registrar o que ele fez (A.8.15 registros e A.8.16 monitoração) | Desligar a trava é ato deliberado e fica visível: hash que não confere na tela e na prova, marca em cada decisão nova (065) e trilha das linhas alteradas |

Conclusão: no caminho certo, com um risco residual aceito e escrito. No plano gratuito do Supabase o dono do projeto sempre consegue desligar um gatilho; fechar isso de vez pede tirar esse acesso do dia a dia ou monitoração externa do banco, fora do escopo do portfólio. Migração futura que mude o modelo liga a marca dentro dela e registra a versão nova junto.

**Fatia 2.4b (migração 069), conferida em 21/12/2026:**

| O que o mercado faz | Como a 2.4b atende |
|---|---|
| O tier define a profundidade da avaliação, a evidência exigida e a frequência de reavaliação, não uma régua de aprovação própria ([UpGuard, tiering](https://www.upguard.com/blog/vendor-tiering-mapping-to-inherent-risk); [Mitratech, scoring e tiering](https://mitratech.com/resource-hub/blog/third-party-risk-scoring-tiering/)) | Sem faixas por tier (DP-03). O tier já muda o questionário (054), o prazo (059), o piso por domínio crítico (056) e os bloqueios |
| Nota em letra com faixas fixas e públicas, a mesma para todos ([UpGuard, security ratings](https://help.upguard.com/en/articles/3765166-what-are-security-ratings)) | A letra passa a seguir a mesma régua do veredito: A = aprovado, B = condicional B, C = condicional A |
| Critério documentado e aplicado de forma consistente (ISO/IEC 27036) | O banco recusa proposta de versão nova com letra e veredito em réguas diferentes; a tela marca "régua única pendente" enquanto a versão vigente não alinhar |

Simulação nas 15 decisões da carga local com A 86, B 71, C 51, D 31: 87 (B, aprovado) vira A; 79 e 77 (C) viram B; 36 (E) vira D; 83 segue B. **Nenhum veredito muda.**

Conclusão: no caminho certo. Diferença consciente: a régua entra pelo fluxo normal (CISO propõe, comitê aprova), não pela migração, para ficar com motivo, parecer e versão como qualquer mudança. Até a aprovação, a versão vigente segue desalinhada e a tela avisa.

**Fatia 2.6 (migração 070), conferida em 21/12/2026:**

| O que o mercado faz | Como a 2.6 atende |
|---|---|
| Resposta só declarada pesa menos que resposta comprovada. O SIG tem versão com validação de evidência ([Shared Assessments, SIG](https://sharedassessments.org/sig/)), e a lacuna de confiança da autodeclaração é tema conhecido ([UpGuard](https://www.upguard.com/blog/vendor-assurance-confidence-gap); [CSA](https://cloudsecurityalliance.org/blog/2025/04/02/why-security-questionnaires-are-a-familiar-but-ineffective-norm-for-assessing-risk)) | O "Sim" com parecer só declara ou insuficiente vale menos (056). Agora esse valor é parâmetro da versão e só muda pelo fluxo, nunca acima de 75 |
| Parâmetros de pontuação versionados e com aprovação antes de valer (mesmo controle de mudança das fatias 2.2 e 2.4) | Mínimo de evidência e cobertura entram no mesmo fluxo (CISO propõe, comitê aprova), com limites de 50 a 100 |

Conclusão: no caminho certo. Decisão de Tanilo em 21/12/2026: abrir os três parâmetros, com limites. Os bloqueios seguem fora do fluxo (mudam só por migração revisada).

**Fatia 2.7 (migração 071), conferida em 21/12/2026:**

| O que o mercado e as normas esperam | Como a 2.7 atende |
|---|---|
| Critérios de seleção e avaliação de fornecedor revistos periodicamente, com papéis definidos (ISO/IEC 27036-2; ISO/IEC 27001:2022 A.5.19) | O comitê revisa a versão vigente ao menos a cada 12 meses; o TPRM-11 acusa o atraso |
| Revisão de modelo ao menos anual, com registro de quem revisou, quando e a conclusão, mesmo sem mudança (guias de risco de modelo, como a SR 11-7 e o guia interagências de 2026, aqui como boa prática) | "Revisado, sem mudança" grava versão, hash conferido, quem, quando e parecer, sem apagar nem alterar; versão nova aprovada também conta |
| Revisar o que está em uso de fato | A revisão é recusada se o modelo em uso não confere com o hash da versão vigente, ou se há proposta pendente |

Conclusão: no caminho certo. Decisão de Tanilo em 21/12/2026: revisão sem mudança conta, para não forçar mudança só para o indicador ficar verde.

A 2.7 foi homologada em 22/12/2026 e fechou a D1. A conferência de mercado da etapa seguinte (5.0, revisão externa do código) está no [briefing](../homologacao/2026-12-22-5.0-briefing-revisao-externa.md).

**Fatia 5.0a banco (migração 072), conferida em 22/12/2026:** a trava do peso e do ativo dos controles usa o mesmo fluxo da 2.4 (CISO propõe, comitê aprova), sem entrar no hash, para não invalidar a versão vigente nem as decisões tomadas com ela. A queda de risco passa a ser medida contra a linha de base, como fazem as ferramentas de GRC (a redução é uma decisão sobre o risco, não sobre o último degrau). Conclusão: no caminho certo, nenhuma regra mudou. Detalhes no [parecer da revisão externa](../homologacao/2026-12-22-5.0-revisao-externa-parecer.md).

## 7. Exemplo sintético

> Fornecedor fictício **Ômega Nuvem Sintética Ltda.** (tier 1), avaliação concluída em 10/12/2026, nota 64, conceito C, modelo M-2026-01. Achado aberto: TP-INC-02 ("Não" para aviso de incidente em prazo definido), que aciona bloqueio e veredito vetado; a analista registra "vetado" com justificativa. Em fevereiro o comitê aprova o modelo M-2027-01 (Incidentes de 12 para 14). Na auditoria de março, a ficha da decisão de 10/12 continua mostrando M-2026-01, os pesos daquele dia, o rating externo de 08/12/2026, o bloqueio acionado e quem decidiu, com o aviso de que o modelo vigente mudou. O fornecedor corrige a cláusula, recebe nova avaliação e a nova decisão sai "condicional A"; a antiga fica como "substituída".

## 8. Decisões

Confirmadas por Tanilo em 16/12/2026:
1. Direção: D1 configurável e versionada, em fatias pequenas (seção 6).
2. D2 cortada (DP-01, seção 4.2).
3. D3 cortada; fica só o indicador de revisão do modelo (DP-02, seção 4.3).
4. Tour do visitante não muda.

Confirmada por Tanilo em 21/12/2026:
5. Régua única de conceito e veredito, sem faixas por tier (DP-03, seção 4.4).

Valores padrão adotados (ajustáveis na implementação, sem nova aprovação): desconto de 50 para "Sim" sem evidência; pesos de fábrica da seção 4.1.

