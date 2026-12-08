# Proposta: pergunta de integração no cadastro e controles obrigatórios da empresa (TPRM)

Status: aprovada por Tanilo em 08/12/2026. Seções 1 e 3 implementadas na `main` (migrações 030 e 031), ainda não promovidas para a demo. O bloco de arquitetura (seção 2) é a próxima etapa.
Decisões da seção 7 confirmadas por Tanilo em 08/12/2026: as três como "sim".
Complementa [`integracoes-requisitos-minimos.md`](integracoes-requisitos-minimos.md) (07/12/2026), que continua valendo. Aqui entram duas mudanças pedidas por Tanilo em 08/12:

1. **Pergunta de integração no cadastro:** "o sistema do fornecedor vai se integrar aos sistemas internos da empresa?" (integração entre sistemas, ou seja, troca de dados ou conexão entre o sistema dele e os nossos) entra já no cadastro do fornecedor. Quem responde é o analista que cadastra ou o fornecedor no questionário, e ela pode ficar em aberto para depois. Quando a resposta é "sim", o tier sobe e entram as perguntas de arquitetura. **Não trava a avaliação** (ajuste de Tanilo em 08/12, 20h38 UTC): só alertas e achados.
2. **Controles obrigatórios da empresa (guardrails):** requisitos mínimos que valem para a **solução**, não só para a integração (SSO com o IdP corporativo, MFA, segregação de perfis, dados no Brasil). Cada empresa define os seus, ou nenhum.

Tudo com dados sintéticos e texto próprio. Nada vai para a `release` antes do lançamento de 09/12 e sem o ok de Tanilo.

## 1. Fluxo

```
Cadastro do fornecedor, campo "Integração entre sistemas":
   "O sistema do fornecedor vai se integrar aos sistemas internos da empresa?"
   (troca de dados ou conexão direta entre o sistema dele e os nossos;
    usar o SaaS só pelo navegador, sem ligação com nossos sistemas, é "não")
   Sim · Não · Ainda não sei
   respondida por: analista no cadastro  OU  fornecedor no questionário
   (as duas respostas ficam gravadas, com quem respondeu e quando)
│
├─ NÃO (ex.: site institucional, SaaS isolado onde o time só sobe arquivos)
│    nível de acesso conforme o dado que o time envia (0 ou 2 pontos)
│    questionário pelo tipo de solução, sem bloco de arquitetura
│
├─ AINDA NÃO SEI (em aberto)
│    tier PROVISÓRIO, calculado como "dados" (2 pontos) e marcado como provisório
│    a pergunta vai no questionário do fornecedor, na seção "Dados gerais do serviço"
│    quando alguém responder, o tier é recalculado na hora (com trilha de auditoria)
│
└─ SIM
     marcar cenários (API, conector SAP/ERP/iPaaS, SaaS integrado, add-on,
     arquivo, VPN/acesso remoto, agente, banco direto)
     → pior cenário define o nível de acesso do tier (sobe o tier)
     → entra o bloco de ARQUITETURA no questionário e na ficha:
          sentido, endpoints e portas, autenticação, rotação e
          privilégio mínimo, dados e classificação, diagrama
     → regras ARQ-v1 geram achados automáticos

Nada disso trava o botão "concluir avaliação". Ver os alertas na seção 1.1.

Controles obrigatórios da empresa (seção 3), em qualquer caminho:
     atende ............................ segue
     não atende, "eliminatório" ......... não aprova (só corrigindo)
     não atende, "exige aceite" ......... aprova só com aceite de risco
                                          pela alçada, com validade
```

**Duas fontes, uma resposta valendo.** O campo guarda `integration_answer_analyst` e `integration_answer_vendor`, cada um com autor e data. A resposta que vale para o tier é a **mais conservadora**: se qualquer um disse "sim", conta como "sim" até o analista registrar por que a outra está certa (justificativa auditada). Assim o fornecedor não consegue baixar o tier sozinho, e o analista também não.

### 1.1 Controles leves (no lugar da trava)

| Situação | O que acontece | Por quê |
|---|---|---|
| Pergunta ainda em aberto ao concluir a avaliação | Alerta na tela e pedido de confirmação "concluir mesmo assim", com motivo. O motivo vai para o `audit_log` e o tier continua marcado como provisório | O tier provisório não pode virar definitivo sem ninguém perceber |
| Analista e fornecedor divergem | Alerta na ficha, vale a resposta mais conservadora e o sistema gera achado médio "integração divergente" para o analista resolver | Integração não declarada é um dos riscos mais comuns em terceiros |
| "Sim", mas o bloco de arquitetura está incompleto ao concluir | Alerta e achado médio "arquitetura não documentada" com SLA, que o fornecedor resolve pelo portal | Mantém o controle sem parar a avaliação |
| Integração aparece depois (diagrama, contrato, questionário) e a resposta era "não" | Achado e reavaliação do tier (já previsto no I2d) | Detecção tardia |

## 2. Bloco de arquitetura (quando a resposta é "sim")

Um ou mais registros em `integrations`. O fornecedor preenche pelo questionário e o analista completa ou corrige na ficha. Campos esperados por integração:

| Item | Campo | Valores |
|---|---|---|
| Cenário | `scenario` | `api`, `conector` (SAP/ERP/iPaaS, com `target_system`), `saas`, `addon`, `arquivo`, `rede_vpn`, `agente`, `banco_dados` |
| Sentido | `direction` | `envia`, `recebe`, `ambos` (visto do nosso ambiente) |
| Endpoints e portas | `endpoints` (jsonb) | host sintético, porta, protocolo; quem inicia a conexão |
| Autenticação | `auth_method` | `oauth2`, `mtls`, `certificado`, `chave_estatica`, `usuario_tecnico`, `usuario_nominal_mfa`, `outro` |
| Rotação | `credential_rotation_days`, `credential_vault` | dias; segredo em cofre (sim/não) |
| Privilégio mínimo | `scopes`, `technical_user_profile` | escopos ou perfil do usuário técnico (`leitura`, `escrita_restrita`, `admin`) |
| Dados | `data_flows` (≥ 1) | categorias, classificação (`publico`…`sensivel`), volume, frequência |
| Diagrama | `diagram_evidence_id` | arquivo com hash (mesmo upload das evidências, migração 015/023) |

O analista registra o parecer da arquitetura (`architecture_reviews`: `status` `pendente`/`em_revisao`/`concluida`, `reviewed_by`, `reviewed_at`, parecer). Faltar campo ou diagrama gera alerta e achado (seção 1.1), não trava.

**Regras ARQ-v1 (achado automático, versão gravada no achado, texto próprio):**

| Regra | Severidade |
|---|---|
| Chave estática com dado pessoal ou sensível | alto (sensível: crítico) |
| Sem rotação ou rotação > 180 dias; segredo fora de cofre | médio |
| Usuário técnico com perfil `admin` | alto |
| Conexão iniciada de fora para dentro da nossa rede sem lista de IPs | alto |
| VPN ou acesso remoto sem usuário nominal com MFA | crítico |
| TLS abaixo de 1.2 | alto |
| Banco de dados direto | alto (e exige exceção do comitê, MIN-DB-01) |

**Efeito no tier:** o pior cenário vira o nível de acesso (arquivo e API só leitura = `dados`, 2 pontos; conector com escrita, VPN, agente, add-on, banco = `logico`, 4 pontos). Proposta para Tanilo decidir: **integração essencial com acesso lógico força no mínimo Tier 2**.

**Sem trava:** `review_assessment(…, 'concluir')` (hoje na migração 008) não recusa por causa da integração. Ele só exige o motivo quando a pergunta está em aberto e gera os achados da seção 1.1 na mesma transação.

## 3. Controles obrigatórios da empresa (guardrails)

**Revisão 3 (08/12/2026):** Tanilo pediu uma avaliação crítica do primeiro desenho. A análise está em 3.1 e o desenho recomendado, mais simples, em 3.2 a 3.5. Ele substitui as quatro tabelas da versão anterior.

### 3.1 Avaliação crítica do primeiro desenho

**O que estava certo e fica:**
- **Separar o controle obrigatório da nota.** Nota média compensa: um fornecedor com 85 pontos pode não ter MFA. O controle obrigatório olha item por item, e é isso que o mercado chama de *knockout question*.
- **Segregação de funções** (quem cadastra o controle não aprova) e **trilha de auditoria** em cada decisão.
- **Exceção formal com validade**, para não virar "sim" para sempre.
- **Lista vazia é válida**, desde que registrada como decisão.

**O que era pesado ou fraco:**

| Ponto | Problema | Ajuste |
|---|---|---|
| 4 tabelas novas e política com versões (rascunho, aprovada, substituída) | Burocracia para um time pequeno. A empresa muda essa lista poucas vezes por ano | **1 tabela** e a foto da lista gravada na avaliação. O histórico fica no `audit_log` |
| Requisito com texto próprio, separado da biblioteca | Duplica o que a biblioteca já tem (pergunta, evidência, mapeamento ISO e NIST) | **O controle obrigatório é uma marca num controle da biblioteca.** Herda a pergunta, a evidência e o crosswalk. Na auditoria, dá para mostrar "exigimos MFA por causa da ISO 27001 A.5.20" |
| 3 efeitos (bloqueia, exige exceção, gera achado) | "Gera achado" já acontece com qualquer "Não" (regra de achados da migração 008). Não é um controle obrigatório | **2 efeitos:** *eliminatório* e *exige aceite* |
| Tabela própria de exceções | Repete o aceite de risco que já existe, com alçada e validade (003, 021, 025) | **A exceção é um aceite de risco**, com origem "controle obrigatório" |
| Evidência validada para tudo | Para Tier 3, pedir prova de SSO é desproporcional e trava o time | **Evidência proporcional ao tier**: Tier 1 e 2 com evidência validada; Tier 3 aceita declaração formal do fornecedor |
| Filtros demais (cenário, classificação mínima, só essencial) | Difícil de configurar e de explicar | **3 filtros:** tipo de solução, tier e "trata dado pessoal". A integração entra pelo tipo de solução e pela resposta "sim" da seção 1 |
| Checagem no fim da avaliação | O analista descobre o problema depois de semanas de questionário | **Pré-qualificação:** as perguntas obrigatórias vão para o topo do questionário. Quem não atende aparece na hora, antes do resto do trabalho |
| Nada dizia o que acontece com quem já foi aprovado | Mudança na lista podia deixar fornecedores fora da regra sem ninguém ver | **Sem efeito retroativo automático:** vira lacuna com prazo (seção 3.4) |

**Um ponto de negócio que vale apontar:** SSO costuma ser vendido só no plano mais caro do SaaS. Se o controle obrigatório só aparecer depois da compra, a empresa perde o poder de negociação. Por isso a pré-qualificação deve acontecer **antes do contrato**, e o controle deve virar cláusula no I7 (contratação).

### 3.2 Desenho recomendado

Uma tabela só:

| `mandatory_controls` | |
|---|---|
| `control_id` | controle da biblioteca (herda pergunta, evidência e mapeamentos) |
| `solution_types[]`, `tiers[]`, `personal_data_only` | quando se aplica (vazio = todos) |
| `effect` | `eliminatorio` ou `exige_aceite` |
| `rationale` | por que a empresa exige (texto curto, aparece para o fornecedor) |
| `active`, `proposed_by`, `approved_by` (≠ `proposed_by`, papel CISO ou comitê), `approved_at` | aprovação simples, com segregação |

Mais um campo em `assessments`: `mandatory_snapshot` (jsonb), a lista que valia quando a avaliação começou. Mudanças na tabela vão para o `audit_log` com antes e depois. A lista vazia aprovada fica registrada como uma decisão no `audit_log` ("sem controles obrigatórios"), e o painel mostra um aviso enquanto ninguém decidiu.

O resultado (`atende`, `não atende`, `pendente`) é **calculado** a partir da resposta e da evidência que já existem. É uma view, e ninguém digita.

### 3.3 Os dois efeitos

| Efeito | Quando usar | O que acontece se não atende |
|---|---|---|
| **Eliminatório** | Raro: exigência legal, regulatória ou contratual da própria empresa | Não aprova. Só segue se o fornecedor corrigir |
| **Exige aceite** | O padrão para os demais | Só aprova com **aceite de risco** pelo fluxo que já existe: cria risco com origem "controle obrigatório", passa pela alçada, exige controle compensatório e validade de até 12 meses |

Quando atende pela metade (por exemplo, MFA só para administradores), a resposta é "Parcial" e conta como "não atende". Quem decide se é aceitável é a alçada, não o sistema.

### 3.4 Quando a lista muda

- **Avaliações em andamento** continuam com a lista da foto. Quem quiser aplicar a nova precisa fazer isso de forma explícita, com motivo auditado.
- **Fornecedores já aprovados** não são reprovados automaticamente. O sistema lista os que ficam fora da regra nova como **lacuna**, com prazo: na próxima reavaliação, ou em até 90 dias para fornecedor crítico. A lacuna aparece como KRI.

### 3.5 Exemplo sintético para a demo

| Controle da biblioteca | Aplica a | Efeito |
|---|---|---|
| SSO com o IdP corporativo (SAML 2.0 ou OIDC, por exemplo Microsoft Entra ID) | SaaS e on-premise, Tier 1 e 2 | exige aceite |
| MFA em todo acesso humano, sem conta compartilhada | todos | eliminatório |
| Segregação de perfis (administrador separado do usuário comum) | SaaS e on-premise, Tier 1 e 2 | exige aceite |
| Dados armazenados no Brasil | trata dado pessoal, Tier 1 | exige aceite |
| Autenticação forte entre sistemas (OAuth 2.0 ou mTLS, sem chave estática) | integração = sim | exige aceite |

"Dados no Brasil" é **escolha de negócio**, não exigência legal: a LGPD permite transferência internacional com os mecanismos do art. 33. Por isso o exemplo usa "exige aceite", não "eliminatório".

## 4. Riscos que aponto (segurança e trilha de auditoria)

1. **Baixar o tier marcando "não integra".** Mitigação: vale a resposta mais conservadora entre analista e fornecedor, a troca de "sim" para "não" exige justificativa auditada, divergência vira achado e integração descoberta depois pede reavaliação do tier.
1b. **Tier provisório esquecido.** Fica marcado na ficha e na lista, e concluir com a pergunta em aberto exige motivo gravado. KRI sugerido: "fornecedores com tier provisório há mais de 30 dias".
2. **Declaração sem prova.** Em Tier 1 e 2, "tem SSO" sem evidência validada fica `pendente` e não aprova. Em Tier 3 vale a declaração formal, e o risco disso fica explícito.
3. **Mudar a lista para destravar um fornecedor.** Foto da lista na avaliação, quem propõe não aprova, admin técnico não aprova, e aplicar a lista nova em avaliação aberta exige motivo auditado.
4. **Aceite que vira regra.** Validade máxima de 12 meses (o aceite de risco já vence e invalida, migração 021), KRIs "aceites de controle obrigatório vigentes" e "lacunas de controle obrigatório".
5. **Gravação direta nas tabelas.** Resultados e trava só por funções `security definer` com `search_path` fixo; RLS em todas as tabelas novas; trigger de visitante só leitura; nada de `service_role` no app.
6. **Demo.** Seeds novos com `is_demo` e só dados sintéticos; nenhuma migração vai para o Supabase da demo antes do ok de Tanilo depois do lançamento.

## 5. Mercado: como as ferramentas fazem (pesquisa de 08/12/2026)

| Ferramenta | Nome da funcionalidade | Como funciona | Fonte |
|---|---|---|---|
| ServiceNow VRM | *Issue generation rules* | A regra observa perguntas e respostas de um modelo de questionário. Quando o avaliador move a avaliação para "Generating Observations", cria um *issue* e uma tarefa de tratamento. O tier vem do questionário de risco inerente (IRQ). | [docs ServiceNow](https://www.servicenow.com/docs/r/UUPLjuAXTo4SlQO8Ml6ZjQ/~ktxFxiBGzUAta2OVRlYGQ) |
| OneTrust TPRM | Riscos sinalizados na avaliação e *risk workflow* | Riscos identificados na avaliação recebem plano de tratamento; o nível geral sai da contagem de riscos por severidade. Clientes documentam o fluxo de tratamento e revisão. | [UW-Madison KB](https://kb.wisc.edu/security/109830), [Stanford](https://uit.stanford.edu/security/dra/onetrust/riskmitigation) |
| Mitratech Prevalent | *Pre-packaged rules* e registro de riscos na conclusão | Biblioteca de regras para automatizar onboarding, avaliação e revisão; gera o registro de riscos quando o questionário é concluído; pontua risco inerente. | [datasheet Prevalent](https://mitratech.com/wp-content/uploads/Prevalent-Vendor-Risk-Assessment.pdf) |
| Whistic | Perfil do fornecedor contra o MVSP | Apoia o *Minimum Viable Secure Product* (Google, Okta, Salesforce, Slack), uma linha de base mínima de segurança para software B2B. É uma base do setor, não da empresa compradora. | [Whistic](https://www.whistic.com/about-whistic/news-press/whistic-announces-support-of-googles-minimum-viable-secure-product-framework) |
| SecurityScorecard | Validação de respostas pelo rating | Confere respostas do questionário contra o rating externo; não achei regra de requisito eliminatório. | [datasheet](https://securityscorecard.com/wp-content/uploads/2025/03/Datasheet-Automate-Your-Third-Party-Risk-Assessment-Process-With-Atlas-0325.pdf) |

**Conclusão:** a ideia faz sentido e existe no mercado, mas aparece espalhada: regras sobre respostas que criam *issues* ou riscos, mais um fluxo de exceção. Nos materiais públicos que li, nenhuma delas mostra um objeto próprio de "política de controles obrigatórios" versionada, por tipo de solução e tier, com bloqueio e exceção governada. Isso é um diferencial do portfólio. Limite da pesquisa: só documentação pública; os produtos podem ter configuração equivalente que não está publicada.

Base normativa (já na biblioteca): ISO/IEC 27001:2022 A.5.19 e A.5.20 (requisitos de segurança acordados com o fornecedor), ISO/IEC 27036-2, NIST CSF 2.0 GV.SC-05, LGPD arts. 33 e 46.

## 6. Entregas (substitui o backlog da proposta de 07/12)

| # | Branch / migração | Entrega | Aceite |
|---|---|---|---|
| 1 | 030 — pergunta de integração e integrações | pergunta no cadastro (analista e fornecedor), tier provisório, `integrations`, `data_flows`, `architecture_reviews`, alertas e achados da seção 1.1, regras ARQ-v1 | "Sim" sobe o tier; em aberto deixa o tier provisório; divergência vale "sim" e gera achado; concluir em aberto exige motivo e não é recusado; chave estática com dado sensível gera achado crítico |
| 2 | 031 — controles obrigatórios | `mandatory_controls` (marca na biblioteca), aprovação com segregação, lista vazia como decisão, `mandatory_snapshot` na avaliação, seed sintético | Quem propõe não aprova; admin não aprova; mudança aparece no `audit_log` com antes e depois |
| 3 | 032 — resultado e aprovação | view de resultado, perguntas obrigatórias no topo do questionário, trava da aprovação, aceite via registro de riscos, lacunas quando a lista muda | eliminatório não aprova; exige aceite só aprova com aceite vigente de outra pessoa; Tier 1 e 2 sem evidência ficam `pendente` |
| 4 | telas | pergunta de integração no cadastro e no questionário, bloco de arquitetura na ficha do fornecedor, tela de controles obrigatórios, painel de resultados na avaliação | testes E2E do fluxo leve e do fluxo com integração |
| 5 | relatório do fornecedor | como na proposta de 07/12, com a seção de controles obrigatórios | hash confere com o snapshot |

Cada item é uma branch e um PR para a `main`. A promoção para a `release` é um PR separado, só com o ok de Tanilo depois de 09/12.

## 7. Decisões (confirmadas em 08/12/2026: sim nas três)

1. Integração essencial com acesso lógico força no mínimo Tier 2? (recomendo sim; continua fazendo sentido sem a trava)
2. Enquanto a pergunta está em aberto, o tier provisório conta como "dados" (2 pontos)? (recomendo sim: conservador sem ser alarmista. A alternativa é contar como 0 e só subir quando alguém responder)
3. Aceitar declaração formal (sem evidência) para controles obrigatórios em Tier 3? (recomendo sim, pela proporcionalidade)

A decisão antiga "em Tier 1, 'não integra' precisa de segunda pessoa" saiu: com duas fontes e a regra da resposta mais conservadora, ela deixou de ser necessária.
