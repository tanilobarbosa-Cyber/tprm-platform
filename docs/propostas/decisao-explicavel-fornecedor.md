# Proposta: decisão de fornecedor explicável

Status: **direção aprovada por Tanilo em 16/12/2026**: D1 (modelo do scorecard configurável e versionado, com ficha da decisão) e D3 (indicadores). **A D2 (contestação pelo fornecedor) foi cortada** no mesmo dia; a justificativa está na seção 4.2 (decisão de produto DP-01). Ainda não implementado. Não há tela de pesos hoje; eles só mudam pelo SQL Editor.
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

Duas fatias (a D2 foi cortada, ver DP-01). Seguem padrões que a plataforma já usa (apetite de risco 025, segregação de funções 019).

### 4.1 D1: modelo do scorecard configurável e versionado (fecha L1 a L4 e L7)

**Onde:** tela nova **Configurações › Modelo do scorecard**. Hoje não existe tela para isso.

**O que se configura (cada empresa a sua):**
- **peso por domínio**, somando 100;
- **peso por controle** (criticidade de 1 a 5), hoje só no banco;
- **faixas** de conceito (A a E) e de veredito;
- **bloqueadores** (controle que força "vetado", com tier e dado sensível);
- **desconto para "Sim" sem evidência**: a resposta "Sim" com parecer "só declara" ou "insuficiente" vale menos que 100 (padrão sugerido: 50, configurável). Hoje vale 100 e só baixa a confiança;
- **perfis de peso por tipo de fornecedor** (segunda etapa da D1): por exemplo, SaaS com dado sensível pesa mais Privacidade, Desenvolvimento e Vulnerabilidades; consultoria sem acesso a dado pesa mais Pessoas e Governança. Sem perfil, vale o modelo geral.

**Quem e como:**
- o **CISO edita** uma proposta de versão, com motivo obrigatório, e é o **dono do modelo**;
- o **comitê aprova**, nunca quem propôs; versão aprovada vira vigente com data, e a anterior fica no histórico (nada se edita nem apaga);
- revisão anual (`review_due`), com alerta quando vencer;
- o admin técnico e o SQL Editor deixam de ser o caminho normal: um trigger recusa mudança nas tabelas do modelo fora da função de ativação.

**Modelo padrão de fábrica:** a plataforma traz a versão `M-2026-01` com os pesos atuais, já com dois ajustes da análise de 16/12/2026: **Vulnerabilidades de 6 para 10** e **Privacidade de 12 para 14**, compensados em Governança (8 → 5), Saída (4 → 3), IA (4 → 3) e Pessoas (4 → 3). Soma 100. A tabela final fica no SPEC 5.2 quando a D1 for implementada.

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

### 4.3 D3: indicadores (detectar revisão de fachada)

Entram no I4 com as regras dos outros indicadores: % de decisões iguais ao calculado, % de exceções, tempo entre a conclusão da avaliação e a decisão, e modelo do scorecard com revisão vencida. Taxa de 100% igual ao calculado com decisão muito rápida é sinal de carimbo.

### 4.4 Fora do escopo agora (pré-requisitos registrados)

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
6. Perfil por tipo de fornecedor, quando existir, substitui só os pesos que define; sem perfil, vale o modelo geral.
7. A ficha da decisão mostra os pesos da foto, não os de hoje (decidir, ativar outra versão, conferir a ficha).

**Geral**
8. Tudo no `audit_log`. Demo só com fornecedores sintéticos: duas decisões do mesmo fornecedor em versões diferentes do modelo, cada ficha mostrando os pesos do seu dia.

## 6. Entrega em fatias (ROADMAP)

| Fatia | O que entra | Depende de |
|---|---|---|
| D1a | Tela Configurações › Modelo do scorecard, versões com CISO e comitê, trava no banco, hash na decisão, ficha da decisão, modelo de fábrica M-2026-01, desconto para "Sim" sem evidência | nada |
| D1b | Perfis de peso por tipo de fornecedor | D1a |
| D3 | Indicadores de decisão no I4 | D1a, para medir por versão do modelo |

## 7. Exemplo sintético

> Fornecedor fictício **Ômega Nuvem Sintética Ltda.** (tier 1), avaliação concluída em 10/12/2026, nota 64, conceito C, modelo M-2026-01. Achado aberto: TP-INC-02 ("Não" para aviso de incidente em prazo definido), que aciona bloqueio e veredito vetado; a analista registra "vetado" com justificativa. Em fevereiro o comitê aprova o modelo M-2027-01 (Incidentes de 12 para 14). Na auditoria de março, a ficha da decisão de 10/12 continua mostrando M-2026-01, os pesos daquele dia, o rating externo de 08/12/2026, o bloqueio acionado e quem decidiu, com o aviso de que o modelo vigente mudou. O fornecedor corrige a cláusula, recebe nova avaliação e a nova decisão sai "condicional A"; a antiga fica como "substituída".

## 8. Decisões

Confirmadas por Tanilo em 16/12/2026:
1. Direção: D1 configurável e versionada e D3 indicadores.
2. D2 cortada (DP-01, seção 4.2).
3. Tour do visitante não muda.

Valores padrão adotados (ajustáveis na implementação, sem nova aprovação): desconto de 50 para "Sim" sem evidência; pesos de fábrica da seção 4.1.

