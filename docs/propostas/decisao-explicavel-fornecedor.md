# Proposta: decisão de fornecedor explicável e contestável

Status: **proposta para aprovação de Tanilo (16/12/2026).** Revisada no mesmo dia: não há tela de pesos, eles só mudam pelo SQL Editor. Só documentação; nenhuma migração ou tela muda antes do ok.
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
| L5 | Sem canal de contestação: o fornecedor não sabe da decisão nem pode pedir revisão registrada | Alta |
| L6 | Decisão rígida ("vetado", "condicional A") entra em vigor com uma pessoa só; não há segundo olhar quando a decisão barra o fornecedor | Média |
| L7 | O cartão de decisão não mostra o nome de quem decidiu e de quem aprovou (está no banco e no `audit_log`, não na tela) | Baixa |
| L8 | Sem carta de decisão para o fornecedor, com critérios em linguagem clara (existe carta de aceite de risco, migração 026, mas não de decisão) | Média |

## 3. Riscos

**LGPD art. 20 (revisão de decisão automatizada).** O direito é do **titular**, pessoa natural, e vale para decisão tomada *unicamente* com base em tratamento automatizado. Hoje a plataforma fica fora do núcleo do artigo por dois motivos: só cadastra pessoa jurídica (`synthetic_tax_id` aceita só formato de CNPJ) e uma pessoa registra a decisão. Três pontos mudam esse quadro:
- **Carimbo.** Se o analista sempre copia o veredito calculado, a decisão é humana no papel e automática na prática. Um juiz ou a ANPD olharia a taxa de decisões iguais ao calculado e o tempo gasto. A justificativa obrigatória ajuda, mas não prova revisão real.
- **Autônomo e MEI.** Se um dia a plataforma aceitar fornecedor pessoa física (ou MEI, em que a empresa se confunde com a pessoa), o fornecedor é titular e o art. 20 se aplica direto, inclusive o §1º: informações claras sobre critérios e procedimentos, respeitados os segredos comercial e industrial.
- **Dados de sócios.** Se entrar mídia negativa, PEP ou processos de sócios e administradores, eles são titulares afetados pela decisão.

**LGPD art. 6º (princípios).** Mesmo sem titular, os princípios são a régua de boa prática e valem para o dia em que houver: **transparência** (VI) e **livre acesso** (IV) pedem que o critério seja informável; **qualidade dos dados** (V) pede que a decisão use a resposta e a evidência corretas e permita correção; **não discriminação** (IX) pede que o modelo não penalize por critério sem relação com o risco; **responsabilização e prestação de contas** (X) pede demonstrar como se chegou à decisão, que é exatamente o que L1 a L4 enfraquecem.

**ISO/IEC 27036 (segurança na relação com fornecedores).** A norma trata seleção de fornecedor como processo com critérios definidos, documentados, aplicados de forma consistente e revistos periodicamente, com papéis e responsabilidades claros. L1 (modelo sem dono e sem revisão) e L5 (sem retorno ao fornecedor) são os pontos mais fracos diante dela. Na ISO/IEC 27001:2022, o mesmo aparece nos controles A.5.19 e A.5.20 (requisitos de segurança na relação e nos acordos com fornecedores).

**Trilha de auditoria.** O `audit_log` guarda a linha inteira antes e depois de cada mudança em `score_domains`, `score_grades`, `score_verdicts`, `score_blockers` e `vendor_decisions`, e não aceita alteração nem exclusão. É bom, mas como os pesos hoje só mudam pelo SQL Editor, a linha fica sem autor (`actor_id` vazio, papel `postgres`). E mesmo com autor, não responde "por que o peso de Acesso caiu de 12 para 8 em tal data, e quem aprovou". Uma mudança de modelo sem motivo registrado é um achado clássico de auditoria. Os limites já aceitos da trilha (RA-03 e RA-04 no SPEC) continuam valendo.

**Segurança do canal novo.** Contestação aberta no portal é superfície de ataque: texto livre e arquivo do fornecedor. Reaproveitar as regras do portal (link com token em hash, limite de tentativas) e de upload (tipo conferido pelos bytes, SHA-256, bucket privado, migrações 015 e 023), e nunca colocar conteúdo da decisão no e-mail.

## 4. Desenho mínimo

Três peças, na ordem em que entregam valor. Todas seguem padrões que a plataforma já usa.

### 4.1 Modelo de decisão versionado, com dono (fecha L1, L2 e parte de L4)

- Tabela `score_model_versions` (uma linha por versão, nada se edita ou apaga), no molde do `risk_appetite` (025):
  - `version` (ex.: `M-2026-01`), `config` (JSON com pesos dos domínios, faixas de conceito, faixas de veredito, bloqueios ativos e `evidence_min_pct`), `config_sha256`, `rationale` (por que mudou), `model_owner` (o responsável pelo modelo), `proposed_by`, `approved_by`, `effective_from`, `superseded_at`, `review_due` (12 meses).
  - **Onde:** tela nova **Configurações › Modelo do scorecard** (hoje não existe tela para isso), com a versão vigente, o histórico e o formulário de proposta.
  - **Quem:** o **CISO propõe** e é o dono do modelo; o **comitê aprova**, nunca quem propôs. O admin do app e o SQL Editor deixam de ser o caminho normal: ninguém altera `score_domains`, `score_grades`, `score_verdicts` e `score_blockers` direto: as tabelas passam a ser escritas só pela função que ativa uma versão aprovada.
  - **Risco residual:** o dono do projeto no Supabase sempre consegue mexer no banco. A trava é um trigger que recusa mudança fora da função de ativação, e um desvio fica visível porque o `config_sha256` da decisão deixa de bater com o da versão vigente.
  - A migração cria a versão inicial com os valores atuais, marcada como "carga inicial sintética".
- `scorecard_compute` passa a gravar `config.model_version` e `config.config_sha256` em vez de `'I3-v1'`, e a incluir os bloqueios vigentes, o `evidence_min_pct`, todas as respostas com parecer e a `rule_version` e a `source` do rating externo.
- `vendor_decisions` ganha `model_version` (coluna, para filtro e indicador).

### 4.2 Ficha da decisão, lida da foto (fecha L3, L4 na tela e L7)

- Na tela de perfil de risco, uma decisão registrada abre a **ficha da decisão**, montada **só a partir de `snapshot`**, nunca do cálculo de hoje:
  - versão do modelo e dono; pesos e faixas usados; fontes com data (avaliação concluída em, rating externo de tal domínio em tal data, regra tal); bloqueios acionados; controles obrigatórios; veredito calculado × decidido; justificativa; **quem decidiu e quem aprovou, com nome e data**.
  - Se o modelo mudou depois, um aviso: "esta decisão usou o modelo M-2026-01; o vigente é M-2026-02" com o que mudou.
- O cálculo de hoje continua na página como **prévia**, com rótulo claro, para quando ainda não há decisão.

### 4.3 Pedido de revisão pelo fornecedor (fecha L5, L6 e L8)

- **O fornecedor fica sabendo.** Ao entrar em vigor uma decisão que não seja "aprovado", o fornecedor recebe pelo portal (login da migração 011) uma **carta de decisão** em linguagem clara: veredito, data, os domínios e controles que mais pesaram, bloqueios acionados, fontes e datas consultadas, e o prazo para pedir revisão. O e-mail (fila da 013) diz só "há uma atualização no portal", sem conteúdo.
- **Segredo comercial.** A carta mostra *quais* critérios pesaram e *por quê*, mas não a tabela de pesos e faixas, que é o modelo da empresa. Isso segue a ressalva do art. 20 §1º. (Decisão a confirmar na seção 8.)
- **Pedido de revisão:** tabela `decision_reviews`, só inclusão, auditada:
  - quem pode abrir: o contato do fornecedor no portal, ou o dono do negócio internamente; uma revisão aberta por decisão, no máximo duas por decisão;
  - prazo para abrir: até **30 dias** depois da decisão; motivo obrigatório (mín. 30 caracteres); evidência nova opcional, com as regras de upload existentes;
  - **quem revisa:** CISO ou comitê com MFA (comitê se o fornecedor for crítico), **nunca quem decidiu nem quem aprovou a exceção**; resposta em até **15 dias** úteis, com indicador de atraso;
  - **resultado:** `mantida` (com justificativa, mín. 30 caracteres) ou `revista`. Revista gera uma **nova decisão** pelo caminho normal (`decide_vendor`), que aponta para a revisão; a antiga vira "substituída". Nunca se edita a decisão original;
  - o fornecedor vê o resultado e a justificativa no portal.
- **Segundo olhar opcional nas decisões rígidas (L6):** parâmetro em `org_settings`, desligado por padrão; ligado, um "vetado" de fornecedor tier 1 ou crítico fica pendente até outra pessoa confirmar.

### 4.4 Indicadores (para detectar carimbo)

Entram no I4, com as mesmas regras dos outros: % de decisões iguais ao calculado, % de exceções, pedidos de revisão abertos e atrasados, % de revisões que mudaram a decisão, tempo médio de resposta. Taxa de 100% igual ao calculado com tempo de decisão muito curto é sinal de revisão humana só de fachada.

### 4.5 Fora do escopo agora (pré-requisitos registrados)

- **Dados pessoais de sócios, PEP, mídia negativa, processos:** não entram. Se um dia entrarem, antes: base legal definida e registrada (por exemplo, obrigação legal para setores sujeitos à Lei 9.613/1998, ou legítimo interesse com teste de balanceamento), minimização, entrada no ROPA (036), triagem de RIPD (037), retenção, e o canal da seção 4.3 aberto também ao **titular**, não só ao fornecedor.
- **Fornecedor pessoa física ou autônomo:** a plataforma só aceita CNPJ. Se mudar, a carta e a revisão viram obrigação legal (art. 20), não só boa prática.
- **IA na decisão (I5, I6):** continua sem nota final por IA. Quando entrar, a ficha da decisão grava modelo e versão do prompt, como já previsto no I5.

## 5. Critérios de aceite

Cada item vira teste SQL em `supabase/tests/`, como nas migrações anteriores.

1. Admin não altera pesos, faixas ou bloqueios direto; só uma versão aprovada pelo comitê muda o modelo, e quem propôs não aprova.
2. Toda decisão nova grava `model_version` e `config_sha256`; mudar o modelo depois não altera nenhuma decisão anterior nem a ficha dela.
3. A ficha da decisão mostra os pesos da foto, não os de hoje (teste: decidir, mudar o modelo, conferir a ficha).
4. A foto traz bloqueios vigentes, todas as respostas com parecer, e `rule_version` e `source` do rating externo.
5. O fornecedor vê no portal só as decisões dele e só a carta (sem tabela de pesos); outro fornecedor não vê nada (RLS).
6. Pedido de revisão: só dentro de 30 dias, um aberto por vez, motivo obrigatório; quem decidiu ou aprovou não revisa; resultado com justificativa; "revista" gera nova decisão ligada à revisão e a antiga vira "substituída".
7. Nada se edita nem apaga em `score_model_versions` e `decision_reviews`; tudo aparece no `audit_log`.
8. O e-mail ao fornecedor não traz veredito nem motivo.
9. Demo só com fornecedores sintéticos: um vetado que pede revisão e tem a decisão mantida, outro que traz evidência nova e tem a decisão revista.

## 6. Entrega em fatias (ROADMAP)

| Fatia | O que entra | Depende de |
|---|---|---|
| D1 | Modelo versionado com dono (4.1) e ficha da decisão lida da foto (4.2) | nada; fecha a parte "explicável" |
| D2 | Carta de decisão e pedido de revisão no portal (4.3) | D1, para a carta citar a versão do modelo |
| D3 | Indicadores de revisão e carimbo (4.4) no I4; segundo olhar opcional (L6) | D2 |

## 7. Exemplo sintético

> Fornecedor fictício **Ômega Nuvem Sintética Ltda.** (tier 1), avaliação concluída em 10/12/2026, nota 64, conceito C. Bloqueio acionado: TP-INC-02 ("Não" para aviso de incidente em prazo definido). Veredito calculado e decidido: vetado, modelo M-2026-01, rating externo de 08/12/2026 (B). Em 12/12 o contato do fornecedor pede revisão e anexa a cláusula contratual de aviso em 24 h. O comitê revisa em 18/12: parecer da evidência muda para "comprova", o bloqueio cai, nova decisão "condicional A" com plano de remediação; a decisão de 10/12 fica como "substituída", com o caminho inteiro na trilha.

## 8. Decisões para Tanilo

1. **O que a carta mostra ao fornecedor:** critérios que pesaram e por quê, sem a tabela de pesos (recomendado), ou a tabela inteira?
2. **Prazos:** 30 dias para pedir revisão e 15 dias úteis para responder estão bons?
3. **Quem revisa:** CISO ou comitê (recomendado, porque é decisão de negócio), ou também o analista sênior que não decidiu?
4. **Segundo olhar em "vetado" de tier 1 ou crítico:** entra desligado por padrão (recomendado) ou já ligado na demo?
5. **Ordem:** começar pela D1 (explicável) antes da D2 (contestável)?
