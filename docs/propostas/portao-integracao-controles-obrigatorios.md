# Proposta: pergunta de integração no cadastro e controles obrigatórios da empresa (TPRM)

Status: proposta registrada no ROADMAP (I2d, revisão 2) em 08/12/2026. Nada implementado.
Complementa [`integracoes-requisitos-minimos.md`](integracoes-requisitos-minimos.md) (07/12/2026), que continua valendo. Aqui entram duas mudanças pedidas por Tanilo em 08/12:

1. **Pergunta de integração no cadastro:** "o serviço vai se integrar ao ambiente interno?" entra já no cadastro do fornecedor. Quem responde é o analista que cadastra ou o fornecedor no questionário, e ela pode ficar em aberto para depois. Quando a resposta é "sim", o tier sobe e entram as perguntas de arquitetura. **Não trava a avaliação** (ajuste de Tanilo em 08/12, 20h38 UTC): só alertas e achados.
2. **Controles obrigatórios da empresa (guardrails):** requisitos mínimos que valem para a **solução**, não só para a integração (SSO com o IdP corporativo, MFA, segregação de perfis, dados no Brasil). Cada empresa define os seus, ou nenhum.

Tudo com dados sintéticos e texto próprio. Nada vai para a `release` antes do lançamento de 09/12 e sem o ok de Tanilo.

## 1. Fluxo

```
Cadastro do fornecedor: "O serviço vai se integrar ao ambiente interno da empresa?"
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
     não atende, efeito "bloqueia" ...... não aprova (só corrigindo)
     não atende, efeito "exige exceção" . segue só com exceção ou aceite formal
                                          pela alçada, com validade
     não atende, efeito "gera achado" ... segue, com achado e SLA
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

### 3.1 Conceito

Um controle obrigatório é um requisito que a empresa decide que **todo fornecedor de um certo tipo precisa cumprir**, independentemente da nota do questionário. É o que o mercado chama de *knockout question*, *deal-breaker* ou *minimum security requirement* (seção 5).

- Unifica os `MIN-*` da proposta de 07/12 (escopo `integracao`) com os novos de escopo `solucao`. Uma tabela só.
- **Nenhum também é uma escolha:** a política aprovada pode ter zero controles. Fica registrado "sem controles obrigatórios", aprovado e auditado, diferente de "ainda não configurado" (que mostra um aviso no painel).
- **Versionada, CISO propõe e comitê aprova**, admin técnico não decide (mesmo padrão do apetite de risco, migração 025).
- A avaliação **congela a versão** da política ao começar. Versão nova vale para o próximo ciclo, ou para a avaliação aberta só por reavaliação explícita (auditada).

### 3.2 Modelo de dados

| Tabela | Campos principais |
|---|---|
| `mandatory_control_policies` | `version`, `status` (`rascunho`/`aprovada`/`substituida`), `proposed_by`, `approved_by` (≠ `proposed_by`, papel comitê), `approved_at`, `review_due` (anual), `is_empty_by_decision` |
| `mandatory_controls` | `policy_id`, `code` (`GR-…` solução, `MIN-…` integração), `title`, `description` (texto próprio), `control_id` (biblioteca, herda o crosswalk), `question_id` (pergunta-gatilho), `scope` (`solucao`/`integracao`), filtros `solution_types[]`, `tiers[]`, `min_classification`, `scenarios[]`, `essential_only`, `effect` (`bloqueia`/`exige_excecao`/`gera_achado`), `severity`, `evidence_required` |
| `mandatory_control_results` | `assessment_id`, `mandatory_control_id`, `integration_id` (se escopo integração), `policy_version`, `result` (`atende`/`nao_atende`/`pendente`/`na`), `source` (`resposta`/`atributo_integracao`/`validacao_analista`), `validated_by`, `exception_id` |
| `mandatory_control_exceptions` | `result_id`, `requested_by`, `approved_by` (≠ solicitante; alçada pela severidade e pelo fornecedor crítico), `compensating_control`, `valid_until` (≤ 12 meses), `risk_id` (risco criado no registro com origem `controle_obrigatorio`), `status` |

**Como o resultado é calculado:** a pergunta-gatilho entra no questionário sempre que o controle se aplica, mesmo que o tier não puxaria aquela pergunta. `atende` exige resposta "Sim" **com evidência validada pelo analista**; declaração sozinha fica `pendente`. A IA pode sugerir, nunca marcar `atende`. Função `evaluate_mandatory_controls(assessment)`; ninguém digita o resultado.

### 3.3 Efeitos e trava

| Efeito | O que acontece ao concluir |
|---|---|
| `bloqueia` | Não deixa aprovar. Caminhos: o fornecedor corrige (plano de ação) ou o veredito é "não aprovado". Sem exceção. |
| `exige_excecao` | Só aprova com exceção vigente: cria risco no registro (origem `controle_obrigatorio`) e passa pela alçada de aceite já existente (migrações 003, 021, 025), com controle compensatório e validade. Exceção vencida vira achado e pede reavaliação. |
| `gera_achado` | Aprova, com achado e SLA (regra `GR-v1`). |

Na decisão, os resultados são **congelados** junto com o perfil de risco (como o snapshot da carta de aceite, migração 026). Tudo no `audit_log`: proposta e aprovação da política, cálculo de cada resultado, validação, exceção, recusa da trava.

### 3.4 Política inicial sintética (exemplo para a demo)

| Código | Controle | Aplica a | Efeito |
|---|---|---|---|
| GR-01 | SSO com o IdP corporativo (SAML 2.0 ou OIDC, por exemplo Microsoft Entra ID) para os nossos usuários | SaaS e on-premise com usuários internos, todos os tiers | exige exceção |
| GR-02 | MFA em todo acesso humano, sem conta compartilhada | todos | bloqueia |
| GR-03 | Segregação de perfis (RBAC, administrador separado do usuário comum) | SaaS e on-premise, Tier 1 e 2 | exige exceção |
| GR-04 | Dados armazenados no Brasil | dado pessoal sensível, Tier 1 | bloqueia; demais com dado pessoal: exige exceção com mecanismo do art. 33 da LGPD |
| MIN-* | requisitos de integração da proposta de 07/12 | escopo integração | como lá |

GR-04 é **escolha de negócio**, não exigência legal: a LGPD permite transferência internacional com os mecanismos do art. 33. O texto da tela deixa isso claro.

## 4. Riscos que aponto (segurança e trilha de auditoria)

1. **Baixar o tier marcando "não integra".** Mitigação: vale a resposta mais conservadora entre analista e fornecedor, a troca de "sim" para "não" exige justificativa auditada, divergência vira achado e integração descoberta depois pede reavaliação do tier.
1b. **Tier provisório esquecido.** Fica marcado na ficha e na lista, e concluir com a pergunta em aberto exige motivo gravado. KRI sugerido: "fornecedores com tier provisório há mais de 30 dias".
2. **Declaração sem prova.** "Tem SSO" sem evidência não conta como `atende`; fica `pendente` e trava igual.
3. **Mudar a política para destravar um fornecedor.** Versão congelada na avaliação, SoD na aprovação, admin técnico sem poder de aprovar, e a troca de versão em avaliação aberta é auditada com motivo.
4. **Exceção que vira regra.** Validade máxima de 12 meses, rotina diária que vence a exceção, KRI novo "exceções a controles obrigatórios vigentes" e "fornecedores com controle obrigatório vencido".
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
| 2 | 031 — política de controles obrigatórios | `mandatory_control_policies`, `mandatory_controls`, aprovação CISO → comitê, política vazia por decisão, seed sintético | Quem propõe não aprova; admin não aprova; versão anterior vira "substituída" |
| 3 | 032 — resultado, trava e exceção | `evaluate_mandatory_controls()`, resultados, exceção com alçada e risco, vencimento diário, congelamento na decisão | `bloqueia` não aprova nem com exceção; `exige_excecao` só com exceção vigente aprovada por outra pessoa; declaração sem evidência fica `pendente` |
| 4 | telas | pergunta de integração no cadastro e no questionário, bloco de arquitetura na ficha do fornecedor, tela da política, painel de resultados na avaliação | testes E2E do fluxo leve e do fluxo com integração |
| 5 | relatório do fornecedor | como na proposta de 07/12, com a seção de controles obrigatórios | hash confere com o snapshot |

Cada item é uma branch e um PR para a `main`. A promoção para a `release` é um PR separado, só com o ok de Tanilo depois de 09/12.

## 7. Para Tanilo decidir

1. Integração essencial com acesso lógico força no mínimo Tier 2? (recomendo sim; continua fazendo sentido sem a trava)
2. Enquanto a pergunta está em aberto, o tier provisório conta como "dados" (2 pontos)? (recomendo sim: conservador sem ser alarmista. A alternativa é contar como 0 e só subir quando alguém responder)
3. GR-04 (dados no Brasil) como `bloqueia` só para dado sensível em Tier 1? (recomendo sim, o resto com exceção)

A decisão antiga "em Tier 1, 'não integra' precisa de segunda pessoa" saiu: com duas fontes e a regra da resposta mais conservadora, ela deixou de ser necessária.
