# SPEC — Plataforma de TPRM (MVP)

> Versão 1.0 (aprovada como V1, será revisada a cada iteração) · 2026-12-05 · Autor: Tanilo Barbosa (com Claude Code)
> **Só dados sintéticos.** Nenhum fornecedor, documento ou dado real de empregador, nem "anonimizado".

## 1. Objetivo

Demonstrar, como case de portfólio, um ciclo completo de gestão de risco de terceiros: cadastro → tiering → questionário → evidências → análise por IA → revisão humana → nota de risco → plano de ação → reavaliação. O foco é mostrar **método de GRC** (critérios explícitos, rastreabilidade, segregação humano/IA) e **segurança do próprio app**.

### Fora do escopo do MVP
- Integração com Google Forms/Apps Script (fica para a v2; no MVP o questionário é respondido dentro do app).
- ~~Portal externo para o fornecedor responder~~: entra no incremento I2a. Desde a migração 055 o link do e-mail é só convite: responder exige login por código no e-mail.
- Multiempresa (multi-tenant), notificações por e-mail, SSO corporativo.
- Qualquer dado real.

## 2. Usuários e papéis

| Papel | Quem | Pode |
|---|---|---|
| `admin` | Tanilo | Tudo, incluindo gerir catálogo de controles e pesos |
| `analyst` | Tanilo (mesmo login no MVP) | Cadastrar fornecedores, responder questionário, rodar IA, revisar, aprovar nota |
| `risk_owner` | Pessoa fictícia de negócio | Dono de fornecedor e de risco; assina sempre o aceite dos próprios riscos. Nunca é analista nem admin |
| `ciso` | CISO fictício | Assina aceite de risco alto; propõe o apetite de risco |
| `committee` | Comitê ou diretoria fictícios | Assina aceite crítico, de fornecedor crítico ou acima do apetite; aprova o apetite |
| `dpo` (migração 034) | Encarregado fictício (art. 41 LGPD) | Lê o programa como o dono de risco (MFA obrigatório) e define o papel do fornecedor no tratamento (migração 035); não decide aceite nem apetite. Cria e edita o ROPA com o analista (migração 036); vai ser quem conclui a triagem de RIPD (I2b) |
| `visitante` (demo por convite, migração 027) | Pessoa convidada pelo admin | Só leitura de tudo que um membro lê, no **projeto de demo separado** (só seeds sintéticos). Convite de uso único, acesso de no máximo 30 dias, MFA obrigatório, cada sessão registrada em `access_log`. Não escreve em nenhuma tabela (trigger em todas) e não vê o nome de outros visitantes. Sem acesso anônimo |
| `auditor` (migração 064) | Auditoria interna ou externa fictícia (`auditor@example.com`) | Só leitura, independente do programa: lê o mesmo que o visitante e mais a trilha de auditoria (`/painel/trilha`), sempre com MFA, cada sessão registrada em `access_log`. Não grava, não decide, não aprova (o gatilho de só leitura barra o papel). Criado pelo SQL Editor |

> **Em revisão (09/12/2026):** a matriz papel × ação está em [`docs/rbac.md`](docs/rbac.md), em rascunho para aprovação, com o estado de hoje lido do banco e a proposta para ROPA e RIPD. Até a aprovação, a regra continua a das políticas RLS e funções descritas lá.

Separação de funções (SoD) **aplicada no banco** desde a migração 003: quem registra o risco ou pede o aceite não assina; ninguém assina dois níveis do mesmo aceite; quem propõe o apetite não o aprova; admin é papel técnico e não decide risco de negócio (aceite, apetite ou exceção ao veredito). No portfólio, cada papel é um usuário sintético separado (`@example.com`) com MFA.

## 3. Fluxo e telas

1. **Login** — Supabase Auth (e-mail + senha) com **MFA TOTP obrigatório** para `admin`/`analyst`.
2. **Painel** — lista de fornecedores com tier, nota, status, próxima reavaliação; filtros por tier e status.
3. **Novo fornecedor** — nome fictício, CNPJ sintético (gerado, com aviso "fictício"), categoria de serviço, contato fictício.
4. **Tiering** — 4 perguntas que definem o tier (seção 5.1).
5. **Questionário** — perguntas por domínio, filtradas pelo tier; resposta (Sim / Parcial / Não / N/A) + comentário + upload de evidência; pergunta com entrada (Sim/Não) e com detalhe em texto quando o controle pede (migração 061).
6. **Evidências** — upload (PDF, PNG, JPG, TXT; máx. 2 MB; máx. 5 por pergunta), armazenadas em bucket privado.
7. **Análise por IA** — botão por pergunta ou por domínio; mostra o parecer da IA (seção 5.3) **como sugestão**.
8. **Revisão humana** — o analista aceita, ajusta ou rejeita cada parecer, com justificativa obrigatória quando diverge da IA.
9. **Resultado** — nota por domínio, nota final, nível de risco, mapa de calor por domínio.
10. **Plano de ação** — achados com dono, prazo, status, vínculo ao controle.
11. **Trilha de auditoria** — linha do tempo de eventos do fornecedor (somente leitura).
12. **Demo pública** (`/demo`) — mesmas telas 2, 9, 10 em modo leitura com dados pré-processados.

## 4. Modelo de dados (Supabase / Postgres)

Todas as tabelas com `id uuid`, `created_at`, `created_by`, `updated_at`. RLS ativa em todas.

| Tabela | Campos principais |
|---|---|
| `profiles` | `user_id`, `role` (`admin`/`analyst`), `display_name` |
| `vendors` | `name`, `synthetic_tax_id`, `service_category`, `tier`, `status` (`draft`/`in_assessment`/`in_review`/`approved`), `next_review_at`, `is_critical`, `critical_confirmed_by`, `critical_justification`, `exit_plan` (jsonb), `executive_owner`, `is_demo` |
| `vendors` (papel no tratamento, migração 035) | `privacy_role` (`nao_trata`/`operador`/`suboperador`/`controlador`/`controlador_conjunto`, nulo = não classificado), `privacy_role_parent_id` (operador que contratou o suboperador), `privacy_role_note` (motivo, obrigatório ao mudar um papel já definido), `privacy_role_by`, `privacy_role_at`. Regras no banco: coerência com o tipo de dado do tiering; suboperador aponta para outro fornecedor operador; operador com suboperadores ligados não deixa de ser operador. Analista, admin e Encarregado definem pela função `set_vendor_privacy_role` |
| `processing_activities` (ROPA, migração 036) | Operação de tratamento (LGPD art. 37): `code` (ROPA-NNN, do banco), `name`, `purpose`, `legal_basis` (11 bases dos arts. 7º e 11), `area_id` (área responsável), `data_subjects[]`, `data_categories[]`, `has_sensitive` e `has_children` (calculados pelo banco a partir das listas), `retention`, `international_transfer` + `transfer_countries`, `security_measures`, `status` (`ativa`/`em_revisao`/`encerrada`), `reviewed_at`. Regras no banco: dado sensível não aceita legítimo interesse, proteção do crédito nem execução de contrato; prevenção à fraude só com dado sensível; transferência exige países; nunca é apagada. Lê tudo: analista, Encarregado, admin (só leitura) e visitante na demo; dono de risco lê só a própria área; CISO e comitê não leem. Cria e edita: analista e Encarregado |
| `ripd_screenings` (triagem de RIPD, migração 037) | `code` (RIPD-NNN), `activity_id` + cópia de `activity_code`, `activity_name` e `area_id` da operação; critérios da Resolução CD/ANPD nº 2/2022, art. 4º: gerais `g_large_scale`, `g_significant_effect` e específicos `s_new_technology`, `s_public_monitoring`, `s_automated_decision`, `s_sensitive_or_vulnerable`; `justification`; `result` calculado (`alto_risco` se pelo menos um geral e um específico); `status` (`rascunho`/`concluida`), `dpo_opinion`, `concluded_by`, `concluded_at`, `risk_id`. Regras: um rascunho por operação; operação com dado sensível ou de criança no ROPA obriga o critério (d); concluída não muda; nunca é apagada. Preenchem: analista, Encarregado e dono de risco da área; conclui só o Encarregado (`conclude_ripd_screening`), e alto risco abre risco de privacidade com o gestor da área como dono |
| `processing_activity_vendors` (ROPA, migração 036) | Fornecedor que participa da operação, com `shared_data` (o que é compartilhado). Só entra fornecedor com papel no tratamento classificado (035) e diferente de "não trata". Ligar e retirar: analista e Encarregado. Desde a 037 o vínculo não é apagado: é encerrado com `ended_at`, `ended_by` e `end_reason` (mínimo 10 caracteres), e o fornecedor pode voltar com um vínculo novo; tudo na trilha |
| `indicator_targets` (indicadores, migrações 043 e 045) | Ficha de cada indicador (ISO/IEC 27004, NIST SP 800-55): `code` (`PRIV-NN`, `TPRM-NN`, `RISK-NN`), `grp`, `name`, `unit` (`contagem`/`percentual`/`dias`), `direction` (`max`/`min`/`info`), `target`, `target_critical` (meta do recorte crítico), `formula_version`, `change_reason`, `updated_by`, `updated_at`. Membros leem; só o admin com MFA muda a meta, pela função `set_indicator_target`, com motivo (mínimo 10 caracteres) e trilha |
| `indicator_snapshots` (indicadores, migrações 043 e 045) | Foto diária (visão da empresa inteira): `code`, `ref_date`, `value`, `denominator`, `critical_value`, `status`, `formula_version`, `taken_at`; uma por indicador e dia. Append-only: nem admin nem dono do banco alteram ou apagam. Gravada na primeira leitura do dia de alguém da equipe (visitante não grava). Leitura: membros, exceto o dono de risco (047) |
| `indicator_area_snapshots` (indicadores, migração 048) | Foto diária por área de negócio: `code`, `area_id`, `ref_date`, `value`, `denominator`, `critical_value`, `formula_version`, `taken_at`; uma por indicador, área e dia, só para indicadores em contagem e percentual (sem `dias` nem `info`, que não somam entre áreas). Append-only como a foto da empresa. Gravada junto com ela, na primeira leitura do dia de alguém da equipe. Leitura: membros; o dono de risco só nas áreas dele (`in_my_areas`). A área de um risco é a do fornecedor, ou, sem fornecedor, a do dono do risco (`_risk_area_id`); risco sem fornecedor e com dono sem área não entra em nenhuma área |
| `tiering_answers` | `vendor_id`, `data_type`, `access_level`, `criticality`, `volume`, `computed_tier` |
| `frameworks` | `name`, `version`, `kind` (`norma`/`regulacao`/`boa_pratica`), `jurisdiction`, `sector`, `is_active` |
| `framework_requirements` | `framework_id`, `ref_id` (ex.: `A.5.19`, `GV.SC-05`, `Art. 46`), `short_title` (texto próprio) |
| `controls` | `code` interno, `domain`, `title` e `description` (texto próprio), `weight`, `origin` (`biblioteca`/`customizado`) |
| `control_mappings` | `control_id`, `requirement_id`, `source` (`crosswalk_oficial`/`mapeamento_proprio`) |
| `assessment_frameworks` | `assessment_id`, `framework_id` (frameworks escolhidos na avaliação) |
| `questions` | `control_id`, `text`, `guidance`, `min_tier` (pergunta aparece do tier X para cima) |
| `assessments` | `vendor_id`, `cycle` (1, 2, …), `started_at`, `submitted_at`, `approved_at`, `approved_by`, `final_score`, `risk_level` |
| `answers` | `assessment_id`, `question_id`, `response` (`yes`/`partial`/`no`/`na`), `comment` |
| `evidences` | `answer_id`, `storage_path`, `mime_type`, `size_bytes`, `sha256` |
| `ai_reviews` | `answer_id`, `model`, `prompt_version`, `verdict` (`comprova`/`so_declara`/`insuficiente`/`contradiz`), `confidence`, `rationale`, `injection_flag`, `tokens_in`, `tokens_out` |
| `human_reviews` | `answer_id`, `ai_review_id`, `decision` (`accept`/`override`), `final_verdict`, `justification` |
| `findings` | `vendor_id`, `assessment_id` + `item_position` (resposta de origem), `control_id`, `severity` (`critico`/`alto`/`medio`/`baixo`), `origin` (`regra`/`manual`), `rule_version`, `owner_id`, `due_date` (calculado pelo SLA, só muda por prorrogação justificada), `status` (`aberto`/`em_tratamento`/`encerrado`), `closure_note` |
| `finding_risks` | `finding_id`, `risk_id` (N:N, mesmo fornecedor) |
| `remediation_actions` | `finding_id` e/ou `risk_id`, `title`, `owner_party` (`interno`/`fornecedor`), `owner_id`, `due_date` (≤ SLA do achado, imutável), `status` (`aberta`/`em_andamento`/`aguardando_validacao`/`concluida`/`cancelada`), `evidence_note`, `submitted_by`, `validated_by` (≠ quem enviou e ≠ dono) |
| `criticality_answers` | `vendor_id`, `essential_process`, `hard_to_replace`, `no_alternative`, `downtime_over_tolerance`, `sensitive_data_at_scale`, `regulatory_relevant`, `suggested_critical` |
| `vendor_risks` | `vendor_id`, `finding_id` (opcional), `title`, `category`, `likelihood` (1–5), `impact` (1–5), `inherent_score`, `existing_controls`, `residual_likelihood`, `residual_impact`, `residual_score`, `response` (`tratar`/`aceitar`/`evitar`/`transferir`), `owner_name`, `due_date`, `status` (`aberto`/`em_tratamento`/`aceito`/`encerrado`) |
| `risk_acceptances` | `risk_id`, `requested_by`, `approved_by` (≠ `requested_by`), `justification`, `valid_until`, `decided_at` |
| `integrations` | `vendor_id`, `scenario` (`api`/`conector`/`saas`/`addon`/`arquivo`/`rede_vpn`/`agente`), `direction` (`envia`/`recebe`/`ambos`), `auth_method`, `credential_rotation_days`, `tls_min`, `ip_allowlist`, `needs_vpn`, `named_users_mfa`, `diagram_evidence_id` |
| `data_flows` | `integration_id`, `source`, `destination`, `data_categories`, `classification` (`publico`/`interno`/`confidencial`/`pessoal`/`sensivel`), `volume`, `frequency`, `ropa_activity_id` |
| `architecture_reviews` *(planejado, próxima etapa do I2d)* | `assessment_id`, `status` (`pendente`/`em_revisao`/`concluida`), `reviewed_by`, `reviewed_at`, `opinion`. `vendors` ganha *(migração 030)* `integration_answer_analyst` e `integration_answer_vendor` (`sim`/`nao`/`nao_sei`, com autor e data), `integration_scenarios`, `integration_essential`, `integration_effective`, `integration_divergent`, `effective_access_level` e `tier_provisional`; `integrations` ganha `scenario` `banco_dados`, `target_system`, `endpoints`, `scopes`, `technical_user_profile`, `credential_vault`, `is_essential` |
| `mandatory_controls` *(migração 031)* | `control_id` (marca num controle da biblioteca), `solution_types[]`, `tiers[]`, `personal_data_only`, `effect` (`eliminatorio`/`exige_aceite`), `rationale`, `active`, `proposed_by`, `approved_by` (≠ `proposed_by`). `assessments` ganha `mandatory_snapshot` (jsonb); o resultado é uma view; o aceite usa `risk_acceptances` |
| `scorecard_models` *(migração 065)* | `version` (M-AAAA-NN), `config` (JSON canônico do modelo), `config_sha256`, `status` (`vigente`/`anterior`, uma vigente), `note`, `created_by`, `approved_by`, `valid_from`, `valid_to`. Só leitura pela API; versão gravada não muda nem é apagada (gatilho). `vendor_decisions` ganha `model_version`, `config_sha256` e `model_hash_ok`, gravados pelo banco |
| `scorecard_model_proposals` *(migração 067)* | `base_version` e `base_sha256` (versão de partida), `changes`, `config` e `config_sha256` (modelo inteiro proposto), `reason`, `status` (`pendente`/`aprovada`/`recusada`/`cancelada`, uma pendente), `proposed_by` e `proposed_by_name`, `decided_by` e `decided_by_name`, `decision_note`, `approved_version`. Só leitura pela API; gravam só `propose_scorecard_model` (CISO), `decide_scorecard_model` (comitê) e `cancel_scorecard_model_proposal` (o CISO que propôs). Proposta não muda de conteúdo nem é apagada |
| `external_scans` | `vendor_id`, `domain`, `scanned_at`, `source` (`passivo_interno`/`importado`), `score_total`, `score_email`, `score_tls`, `score_headers`, `score_surface`, `score_dnssec`, `raw` (jsonb), `subdomain_count` |
| `audit_log` | `actor_id`, `action`, `entity`, `entity_id`, `before` (jsonb), `after` (jsonb), `ip_hash`, `at` — **append-only** |

## 5. Critérios de risco

### 5.1 Tiering (risco inerente)

| Pergunta | Opções (pontos) |
|---|---|
| Tipo de dado tratado | Nenhum (0) · Pessoal comum (2) · Pessoal sensível ou de crianças, art. 5º II e art. 14 LGPD (4) |
| Nível de acesso | Nenhum (0) · Acesso a dados via API/arquivo (2) · Acesso lógico a sistemas internos ou privilegiado (4) |
| Criticidade para o negócio | Baixa (0) · Média (2) · Alta, parada afeta operação (4) |
| Volume de titulares | < 1 mil (0) · 1 mil a 100 mil (1) · > 100 mil (2) |

**Tier:** 0–4 → Tier 3 (baixo) · 5–9 → Tier 2 (médio) · 10–14 → Tier 1 (alto).
**Piso de Tier 1 (migração 052, regra TIER-v2):** dado pessoal sensível ou de crianças em volume médio ou alto, ou nível de acesso efetivo lógico (marcado pelo analista ou vindo de integração com conector, VPN, agente, add-on ou banco de dados), é Tier 1 qualquer que seja a soma; a soma continua gravada. Avaliação feita com questionário de tier menos exigente que o tier atual fica **desatualizada**: o perfil de risco avisa e a decisão só aceita vetado até a reavaliação.
Reavaliação: Tier 1 a cada 12 meses · Tier 2 a cada 24 · Tier 3 a cada 36. **Ciclo da decisão (migração 059):** a data da reavaliação é só calculada pelo banco (tier e decisão) e é recalculada quando uma decisão entra em vigor; a decisão vale até essa data (a exceção, até o que vier antes) e depois vira "vencida". "Em contratação" e "Ativo" exigem decisão vigente, não vetada e dentro da validade. Marcar crítico é do analista; desmarcar, só de CISO ou comitê. Fornecedor que vira crítico devolve ao comitê a exceção que o CISO tinha aprovado. Questionário: Tier 3 responde só domínios essenciais; Tier 1 responde tudo. **Amarrado ao tier do fornecedor (migração 054):** questionário de tier menos exigente que o do fornecedor é recusado na montagem e ao criar a avaliação (com ou sem fornecedor no questionário); **bloqueio aplicável entra sempre**, mesmo fora dos frameworks escolhidos; bloqueio ausente de questionário antigo aparece como "não avaliado" e veta.

### 5.1a Pergunta de integração (implementado na `main`, migração 030; demo após ok)

No cadastro do fornecedor, campo **"Integração entre sistemas"**: **"O sistema do fornecedor vai se integrar aos sistemas internos da empresa?"** (troca de dados ou conexão direta; usar o SaaS só pelo navegador é "não") (sim, não, ainda não sei). Responde o analista no cadastro ou o fornecedor no questionário; as duas respostas ficam gravadas e vale a mais conservadora.
- **Sim:** cenários marcados, o pior define o nível de acesso do tier e entra o bloco de arquitetura (sentido, endpoints e portas, autenticação, rotação e privilégio mínimo, dados e classificação, diagrama); regras ARQ-v1 geram achados.
- **Não:** nível de acesso pelo dado enviado; sem bloco de arquitetura.
- **Em aberto:** tier provisório, recalculado quando houver resposta.
- **Sem trava:** concluir com a pergunta em aberto exige motivo no `audit_log`; divergência entre as respostas e arquitetura incompleta geram achado.
Detalhes em [`docs/propostas/portao-integracao-controles-obrigatorios.md`](docs/propostas/portao-integracao-controles-obrigatorios.md).

### 5.1b Fornecedor crítico (dependência, não risco)

Seis perguntas sim/não: suporta processo essencial; difícil de substituir em até 90 dias; sem alternativa ou plano de saída; parada acima do tempo tolerável pelo negócio; trata dado sensível em escala; exigência regulatória (serviço relevante). **Sugestão de crítico:** "sim" em processo essencial **e** em mais uma pergunta, ou "sim" em exigência regulatória. Uma pessoa confirma ou rejeita com justificativa; tudo vai para o `audit_log`.

### 5.1c Registro de riscos

O registro de riscos é o **núcleo** da plataforma (migração 020): todo risco de TI tem o mesmo método, a mesma alçada e a mesma trilha, e cada módulo é uma **origem** (`tprm` hoje; `privacidade`, `ia`, `vulnerabilidades`, `acessos` depois). Risco de terceiro exige fornecedor; risco sem fornecedor exige dono. Risco não é apagado (encerra-se com status) e não some com o fornecedor.

Risco = probabilidade (1–5) × impacto (1–5). Faixas: 1–4 baixo · 5–9 moderado · 10–16 alto · 20–25 crítico. Categorias (escopo TPCRM, migração 025): segurança, privacidade, continuidade, concentração em terceiro e regulatório; financeiro e reputação não recebem risco novo.

**Aceite de risco (migrações 003, 021, 025, 026):**

| Situação do risco | Quem assina | Validade máxima |
|---|---|---|
| Residual 1–9 | Dono do risco | 12 meses |
| Residual 10–16 | Dono + CISO | 6 meses |
| Residual 20–25, fornecedor crítico **ou acima do apetite da categoria** | Dono + comitê | 3 meses |

- O pedido exige justificativa e **controles compensatórios e condições**. Rejeitar exige justificativa.
- **Validade real:** rotina diária (pg_cron, 06:00) vence o aceite e devolve o risco para revisão; assinatura fora da validade é recusada.
- **Invalidação:** residual que sobe, fornecedor que vira crítico ou apetite que baixa anulam o aceite aberto que não cobre mais o risco.
- **Carta de aceite:** na última assinatura o banco congela uma carta (snapshot JSON + SHA-256) com risco, apetite, condições, validade, quem pediu e quem assinou cada nível; não é editável nem apagável.
- Quem pediu, decidiu, assinou, criou ou é dono de risco não pode ser apagado (só desativado).

**Apetite de risco (migração 025):** residual máximo e declaração em texto por categoria, versionados; o CISO propõe, o comitê aprova (nunca quem propôs), revisão anual. Valores iniciais sintéticos.

### 5.1d Achados e SLA (padrão de mercado)

Ao **concluir a revisão** de uma avaliação, cada resposta que falha vira um **achado** ligado ao controle (regra v2, migração 060, gravada no achado com a resposta e o parecer de origem). Falha é a regra única da 053: "Não", "Parcial", "Sim" ou "Parcial" com evidência insuficiente ou que contradiz, N/A recusado, e N/A em bloqueio aplicável:

- base pelo peso do controle: 4–5 → alto · 3 → moderado · 1–2 → baixo;
- fornecedor Tier 1 sobe um nível; Tier 3 desce um nível;
- "Parcial" e evidência insuficiente descem um nível; "contradiz" e N/A recusado não descem;
- **controle de bloqueio aplicável: sempre crítico**, marcado no achado (`is_blocker`).

Pela API, o analista rebaixa no máximo um nível e não rebaixa nem descarta achado de bloqueio; isso só CISO ou comitê, com MFA e justificativa (`decide_finding_exception`). A regra v1 (só "Não" e "Parcial") vale para achados anteriores à 060.

Prazo = data de criação + **SLA da severidade** (padrão: crítico 15 dias, alto 30, moderado 90, baixo 180; admin ajusta). O prazo só muda por prorrogação com motivo (máximo 180 dias por vez). Mudar a severidade exige justificativa e recalcula o prazo. Encerrar exige descrever a correção. Um ou mais achados alimentam um risco do registro ("Promover a risco" cria o risco já ligado). O portal do fornecedor não acessa achados.

**Plano de ação e encerramento (migração 009):** cada achado ou risco recebe ações com responsável e prazo dentro do SLA. Fluxo: aberta → em andamento → aguardando validação → concluída. **Quem envia a evidência ou é dono da ação não a valida.** O achado só fica "encerrado" com pelo menos uma ação validada e nenhuma em aberto; falso positivo vira "descartado", por alguém que não registrou o achado.

**Risco alvo e revisão:** além de inerente e residual, o risco tem **alvo** (P × I ≤ inerente) e data alvo. A **próxima revisão** sai do nível residual: crítico 3 meses, alto 6, moderado 12, baixo 24. "Revisar risco" grava novo residual, alvo e nota em um passo auditado; a data de revisão não é editável fora dele. Desde a migração 058 (C2.1), inerente, residual, categoria e resposta só mudam por "Revisar risco" (sem UPDATE direto; só a troca de dono continua direta, com motivo). Queda de dois níveis ou mais de 8 pontos, no residual ou no inerente, vira pedido pendente (`risk_review_requests`): o risco não muda até CISO ou comitê aprovar, com MFA e justificativa, e quem pediu não aprova. A revisão não troca a resposta para "aceitar": aceite tem fluxo próprio, com alçada.

**Plano de ação no portal (migração 010):** o analista gera um **link do plano** por fornecedor (só o hash é guardado; 30 dias; um link novo revoga o anterior; pode ser revogado). O fornecedor vê **só título, prazo e status** das ações marcadas "no portal" (padrão: responsável = fornecedor) e envia a evidência; nunca vê descrição do achado, riscos, notas ou nomes internos. A evidência chega como "aguardando validação" e o analista valida ou devolve. Desde a migração 055 o link é só um convite que leva ao login do portal; a evidência é enviada logado e a auditoria registra o contato (`actor_id`).

**Portal do fornecedor com login (migração 011):** o analista cadastra os **contatos** do fornecedor. Cada contato entra em `/fornecedor/entrar` com um **código enviado ao e-mail** e vê um painel "O que fazer" só da própria empresa: questionários (responder abre um link novo), ações com prazo, devoluções do analista e o status de cada evidência. O fornecedor não tem acesso direto a tabelas: tudo passa por funções que filtram pelo `vendor_id` do contato. Um usuário interno nunca é contato. Nome e e-mail dos contatos só são lidos por analista, admin e Encarregado (migração 038); dono de risco, CISO, comitê e visitante não veem o bloco. O mesmo vale para o contato de cada avaliação e o e-mail de contato do cadastro (migração 039, por privilégio de coluna). Desativar o contato corta o acesso na próxima requisição. Risco aceito: o cadastro por e-mail fica ligado para o primeiro acesso, então qualquer pessoa cria uma conta **vazia**, sem perfil nem contato, que não vê nada.

**Notificações (migração 012):** um sino no portal do fornecedor e no painel interno. Fornecedor: questionário novo, questionário devolvido com o motivo (migração 076), complemento pedido em perguntas escolhidas (migração 081), ação nova, ação devolvida, evidência validada e prazo em 7/3/1 dias. Analista: questionário respondido e evidência para validar. Geradas por gatilhos no banco (ninguém digita), lidas só por funções que devolvem as do próprio usuário; a mesma tabela é a fila de e-mail do próximo passo. O número do sino conta só o que chegou depois da última vez que o painel foi aberto (`seen_at`, migração 081); o destaque de cada aviso só sai com o clique (`read_at`).

**E-mail (migração 013):** o servidor envia a fila pelo **Gmail do projeto** (SMTP com senha de app), logo depois da ação que gerou a notificação e numa rodada diária de segurança (Vercel Cron). O servidor não tem chave de serviço do Supabase: usa uma **chave da fila** (só o hash fica no banco, gerada por `rotate_outbox_key()`). Domínios sintéticos (`example.com`, `.test`) nunca recebem; limite de 400 envios por dia; nenhum log com destinatário ou conteúdo. Risco aceito: remetente Gmail pode cair no spam; domínio próprio com SPF/DKIM/DMARC fica para a versão da empresa.

### 5.1e Rating externo (de fora para dentro, migração 017)

Padrão de mercado: SecurityScorecard, BitSight, UpGuard. A partir do **domínio** do fornecedor, a plataforma calcula uma nota de 0 a 100 só com **dados públicos e checagens passivas**:

| Categoria | O que olha | Fonte | Peso |
|---|---|---|---|
| E-mail | SPF (até 40: `-all` 40, `~all` 30, `?all` ou inválido 10) e DMARC (até 60: reject 60, quarantine 45, none 15; `pct` < 100 tira 10) | DNS público (DNS over HTTPS) | 30 |
| Certificado e TLS | certificado válido e com o nome certo (50), TLS 1.3 (50) ou 1.2 (40); vence em menos de 15 dias tira 10 | 1 conexão em `https://dominio` | 25 |
| Cabeçalhos HTTP | HTTP → HTTPS (25), HSTS ≥ 6 meses (25; menor 15), CSP (20), proteção contra clickjacking (15), `nosniff` (15) | a mesma requisição | 20 |
| Superfície exposta | 100, menos 10 por subdomínio com nome sensível (dev, hml, vpn, admin…, até 60), menos 10 acima de 50 subdomínios e 20 acima de 200 | crt.sh (Certificate Transparency) | 15 |
| DNSSEC | zona assinada | DNS público | 10 |

Categoria sem dado (ex.: crt.sh fora do ar) sai do cálculo e os pesos são renormalizados. Conceito: A ≥ 90 · B ≥ 80 · C ≥ 60 · D ≥ 40 · E < 40. O servidor coleta **fatos**; o banco calcula a nota e os achados de superfície (`external_score`, regra `EXT-v1`), então a regra fica num lugar só e versionada. Histórico append-only em `external_scans`.

**Limites:** sem varredura de portas, de vulnerabilidades ou força bruta, e nenhuma requisição aos subdomínios (só listados). Fazer isso em domínio de terceiro sem autorização escrita é risco legal (Lei 12.737/2012) e viola termos dos provedores. DKIM fica fora (o seletor não é descoberto de forma passiva). É uma visão parcial e não substitui o questionário.

**Segurança do próprio app:** proteção contra SSRF (o domínio é resolvido pelo app; qualquer endereço interno, privado, link-local ou reservado bloqueia a análise; a conexão vai para o IP já conferido, sem segunda resolução, e nenhum redirecionamento é seguido); só o cabeçalho da resposta é lido; tempo limite curto. Rodada manual só por analista ou admin com MFA, no máximo 1 por fornecedor a cada 10 minutos. Rodada semanal pelo Vercel Cron com **chave do rating externo** (só o hash no banco, `rotate_scan_key()`), sem chave de serviço do Supabase; até 3 fornecedores por rodada.

**Dado sintético:** o fornecedor continua fictício; o domínio real é só demonstração técnica de dado público. Não publicar a nota de uma empresa real como avaliação dela.

### 5.1f Nomes usados na plataforma

| Nome | O que é | De onde vem | Peso no veredito |
|---|---|---|---|
| **Rating externo** | Nota automática da fachada pública do fornecedor (de fora para dentro), estilo SecurityScorecard e BitSight | Domínio: DNS, crt.sh, uma conexão HTTPS (5.1e) | **Nenhum**: é sinal de alerta; gera contradições e pede diligência |
| **Avaliação do questionário** | O que o fornecedor declara, controle a controle, com nota por domínio, segurança e privacidade | Respostas do questionário (5.2) | É ela que define o veredito calculado |
| **Qualidade da evidência** | O quanto do que ele declara foi comprovado | Parecer do analista em cada Sim ou Parcial (5.2) | Não muda a nota; muda a confiança. "Contradiz" zera a pergunta |
| **Perfil de risco do fornecedor** | Tela que cruza tudo: as três visões, as contradições, bloqueios, veredito e decisão | 5.1e + 5.2 | Onde a decisão é registrada |

Por que o rating externo não entra na nota: ele só enxerga a fachada (site e DNS), não os controles internos que importam para o serviço; tem falso positivo (CDN, hospedagem compartilhada, domínio de marketing diferente do domínio do serviço); e o fornecedor não tem como contestar. Se um dia virar nota híbrida, o peso sugerido é de no máximo 20%, e só com o domínio técnico do serviço confirmado.

### 5.1g Controles obrigatórios da empresa (implementado na `main`, migração 031; demo após ok)

Marca em controles da biblioteca, aprovada por pessoa diferente de quem propôs (CISO ou comitê; admin técnico não aprova). A lista pode ser vazia, registrada como decisão. Filtros: tipo de solução, tier e "trata dado pessoal". As perguntas obrigatórias vão para o topo do questionário (pré-qualificação). A avaliação grava a lista vigente ao começar. "Atende" exige evidência validada em Tier 1 e 2; em Tier 3 vale a declaração formal. Efeitos: **eliminatório** (não aprova) ou **exige aceite** (risco no registro e aceite pela alçada, validade ≤ 12 meses). Lista nova não reprova quem já foi aprovado: gera lacuna com prazo. Tudo no `audit_log`.

### 5.2 Domínios, controles e pesos (risco residual)

> A partir da v1.2, os controles vêm de uma **biblioteca multi-framework** (ISO 27001/27002, ISO 27036, ISO 27701, NIST CSF 2.0, CIS v8.1, LGPD/ANPD, CMN 4.893, ANEEL 964, SOC 2; DORA/NIS2 opcionais), com crosswalk e controles customizados. A tabela abaixo é o agrupamento por domínio usado na avaliação do questionário. Detalhes no [`ROADMAP.md`](ROADMAP.md), incremento I2.

Pesos por domínio somam 100. A tabela do MVP tinha 8 domínios; **o banco usa 14 desde a migração 018** (`score_domains`, conferido em 16/12/2026). Hoje só mudam pelo SQL Editor (não há tela), e a mudança fica no `audit_log` sem autor (papel `postgres`). Cada controle da biblioteca tem ainda um **peso de criticidade de 1 a 5** (`controls.weight`).

| Domínio (`score_domains`) | Dimensão | Peso hoje (vira a versão M-2026-01) | Primeira revisão proposta (M-2026-02) |
|---|---|---|---|
| Acesso | segurança | 12 | 12 |
| Incidentes | segurança | 12 | 12 |
| Privacidade | privacidade | 12 | **14** |
| Governança | segurança | 8 | **5** |
| Continuidade | segurança | 8 | 8 |
| Terceiros | segurança | 8 | 8 |
| Dados | segurança | 7 | 7 |
| Criptografia | segurança | 7 | 7 |
| Vulnerabilidades | segurança | 6 | **10** |
| Pessoas | segurança | 4 | **3** |
| Operação | segurança | 4 | 4 |
| Desenvolvimento | segurança | 4 | 4 |
| Saída | segurança | 4 | **3** |
| IA | segurança | 4 | **3** |

**Planejado (aprovado em 16/12/2026, não implementado):** modelo do scorecard configurável e versionado na tela Configurações › Modelo do scorecard (CISO propõe, comitê aprova, hash da versão gravado em cada decisão) (o desconto para "Sim" sem evidência já entrou na migração 056 como parâmetro fixo), indicador "modelo sem revisão há mais de 12 meses" (os perfis de peso por tipo de fornecedor foram cancelados em 22/12/2026: o tipo já escolhe as perguntas e o domínio sem nota sai da conta; a ficha mostra o peso que valeu). Sem canal de contestação pelo fornecedor (DP-01) e sem indicadores de concordância com o modelo (DP-02). Detalhes em [`docs/propostas/decisao-explicavel-fornecedor.md`](docs/propostas/decisao-explicavel-fornecedor.md).

**Avaliação do questionário e perfil de risco (migrações 018 e 019), lado a lado:**

- **Quantitativa (o que o fornecedor diz):** nota da pergunta pela resposta: Sim = 100 (com parecer "só declara" ou "insuficiente", vale `org_settings.sim_sem_evidencia_score`, padrão 50; migração 056) · Parcial = 50 · Não = 0 · N/A aceito sai do cálculo e **N/A recusado vale Não** (migração 053); evidência marcada "contradiz" zera a pergunta. **Nota do domínio** = média das perguntas ponderada pelo peso do controle (1–5). **Nota final** = média dos domínios ponderada por `score_domains.weight` (domínio sem nota sai e os pesos são renormalizados). **Segurança** e **privacidade** separadas (`dimension`).
- **Qualitativa (qualidade da evidência):** na revisão, o analista dá o parecer de cada Sim/Parcial: comprova · só declara · insuficiente · contradiz (insuficiente e contradiz exigem justificativa); e de cada N/A: aceito · recusado (recusado exige justificativa). **Parecer obrigatório para concluir** (053): todo controle de bloqueio ou obrigatório, em qualquer tier, e toda resposta Sim, Parcial ou N/A no Tier 1 e 2 (tier do fornecedor). **Confiança baixa limita o veredito a condicional B** (punição dupla intencional com o desconto da C1.4: um pune a nota, o outro a certeza). % de evidência = comprova ÷ (Sim + Parcial). Abaixo de `org_settings.evidence_min_pct` (padrão 60%) a **confiança é baixa**; nota A/B com confiança baixa pede diligência adicional. Se o fornecedor mudar a resposta depois, o parecer é descartado.
- **De fora (rating externo, 5.1e):** a última análise aparece ao lado, e o sistema marca divergências (TP-CRI-01 "Sim" com HTTPS fraco; TP-VUL-01 "Sim" sem cabeçalhos básicos; conceito A/B por dentro e D/E por fora).
- **Conceito** A ≥ 90 · B ≥ 80 · C ≥ 60 · D ≥ 40 · E < 40 até a versão M-2026-02; desde a 069 (D1 2.4b, DP-03) a régua é única e a versão seguinte alinha a letra ao veredito: A ≥ 86 · B ≥ 71 · C ≥ 51 · D ≥ 31 · E abaixo. **Veredito por faixa:** aprovado ≥ 86 · condicional B ≥ 71 · condicional A ≥ 51 (plano de remediação obrigatório: todo achado aberto da avaliação com ação) · vetado até 50. Faixa e conceito comparam a **nota exata, sem arredondar** (85,9 não atinge 86); a nota exibida é truncada e a exata sai em `final_score_exact` (migração 056).
- **Piso por domínio crítico** (migração 056, `score_domains.critical`: Acesso, Incidentes, Criptografia e Privacidade): em fornecedor Tier 1, domínio crítico abaixo de 25 **veta**; abaixo de 50, em qualquer tier, o veredito fica **no máximo condicional A**. A média dos outros domínios não compensa.
- **Inconclusivo** (migração 056): sem resposta pontuável, com cobertura pontuável (peso das perguntas com nota ÷ peso total; N/A e sem resposta não pontuam) abaixo de `org_settings.coverage_min_pct` (padrão 70%), ou com domínio crítico sem nota em Tier 1. Não é faixa de nota: a decisão só aceita **vetado** até o fornecedor completar. Ordem da régua: bloqueio › piso que veta › inconclusivo › faixa › piso que limita › confiança. Os dois parâmetros não mudam pela API (só por migração, até a D1). Pesos dos domínios e faixas mudam pela versão nova do modelo (CISO propõe, comitê aprova, migração 067); desde a 068 (2.5) as tabelas do modelo recusam qualquer mudança direta, inclusive do dono do banco.
- **Bloqueio** (força "vetado"): falha de controle (`control_fails`, migração 053: Não, Parcial, insuficiente, contradiz ou N/A recusado) em TP-INC-02 (Tier 1), TP-CRI-02 (dado sensível) ou TP-PRI-03 (`score_blockers`). Bloqueio e obrigatório aplicáveis **não aceitam N/A**: o banco recusa gravar e o portal não mostra a opção; exceção legítima vai pela exceção ao veredito (CISO ou comitê). **Única saída (migração 061, decisão do Tanilo em 21/12/2026):** pergunta com **pergunta de entrada** (hoje só a TP-PRI-03: "Há transferência internacional de dados pessoais?"). Entrada "Não" grava N/A com justificativa automática; esse N/A só sai do bloqueio com parecer **N/A aceito** do analista; sem parecer a avaliação não conclui e **N/A recusado** veta e gera achado crítico. Esse N/A aceito é "não se aplica" confirmado (migração 062): sai do total da cobertura pontuável, e um domínio crítico que só tem ele não deixa a avaliação inconclusiva (ex.: Tier 1 on-premise cuja Privacidade é só a TP-PRI-03). N/A comum segue a regra da 056. Controles obrigatórios usam a mesma regra; o Tier 3 aceita "só declara" pelo tier do fornecedor.
- **Versão da regra** (migração 057): a avaliação grava `rule_version` ao ser concluída e a decisão grava a versão usada na foto. Decisão vigente tomada em outra versão, ou cujo veredito calculado hoje seria outro, aparece em `decisions_rule_drift()` (tela Modelo do scorecard e perfil de risco); o analista **confirma por escrito ou manda reavaliar** (`review_decision_rule`, uma revisão por decisão e versão, `decision_rule_reviews` append-only). A foto da decisão nunca é editada.
- **Versão do modelo** (migração 065, D1 2.2): cada decisão nova grava a versão vigente do modelo do scorecard (`model_version`, ex. M-2026-01), o SHA-256 do modelo realmente usado (`config_sha256`) e se ele confere com a versão registrada (`model_hash_ok`); a foto leva o modelo inteiro e todas as respostas, e basta sozinha para refazer a conta. O hash cobre a versão da regra, os parâmetros (mínimo de evidência, desconto do "Sim" sem evidência, cobertura mínima), os pesos e a marca de crítico dos domínios, as faixas de conceito, os vereditos e os bloqueios. Ficam fora o peso de cada controle da biblioteca (copiado para o questionário no envio; o peso usado vai na foto) e os controles obrigatórios (fluxo próprio desde a 031, também na foto). Decisão sem versão = anterior ao versionamento. Desde a 068 (2.5) mudança direta no modelo é recusada; se o dono do banco desligar a trava de propósito, a decisão sai marcada e a tela avisa. A decisão gravada não muda, nem pelo SQL Editor: só situação, aprovação e validade.
- **Ficha da decisão** (migração 066, D1 2.3): lida só da foto (`decision_sheet`), mostra o veredito, o calculado, a exceção, a justificativa, quem decidiu e quem aprovou com nome e papel da data, a validade, a base da nota (evidência, cobertura, bloqueios, pisos), os achados abertos na data, o modelo e as respostas. Avisa quando o modelo mudou depois (outra versão vigente ou hash de hoje diferente do usado) e mostra o cálculo de hoje à parte, como prévia, sem nunca trocar a foto.
- **Versão nova do modelo** (migração 067, D1 2.4): o CISO, com MFA, propõe na tela Modelo do scorecard os pesos dos domínios (0 a 50, soma 100, domínio crítico com peso maior que 0) e as notas mínimas de conceito (A > B > C > D, E em 0) e de veredito (aprovado > condicional B > condicional A, vetado em 0), com motivo de pelo menos 20 caracteres. Uma proposta pendente por vez. O comitê, com MFA, aprova ou recusa com parecer; quem propôs nunca decide e pode cancelar a própria proposta. Na aprovação o banco confere que o modelo não mudou desde a proposta, aplica os valores, confere o hash e grava a versão vigente seguinte (M-AAAA-NN, ano de Brasília); a anterior vira "anterior" com data de fim. Vale para as decisões seguintes; as já gravadas não mudam e a ficha avisa. Bloqueios não mudam por este fluxo. Desde a 071 (D1 2.7), a versão vigente precisa de revisão do comitê ao menos a cada 12 meses: aprovar versão nova ou registrar "revisado, sem mudança" com parecer (só o comitê, com MFA; registro append-only). Vencida, o indicador TPRM-11 fica vermelho. Desde a 070 (D1 2.6), a proposta também muda os **parâmetros**: valor do "Sim" sem evidência (0 a 75), mínimo de evidência e cobertura mínima (50 a 100 cada). Desde a 069 (D1 2.4b), a proposta também precisa da **régua única**: conceito A, B e C com a mesma nota mínima de aprovado, condicional B e condicional A; sem faixas por tier (DP-03).
- **Trava do modelo** (migração 068, D1 2.5): `score_domains`, `score_grades`, `score_verdicts`, `score_blockers` e os parâmetros do modelo em `org_settings` (`evidence_min_pct`, `sim_sem_evidencia_score`, `coverage_min_pct`) recusam insert, update, delete e truncate fora da marca de operação `app.model_change`, que só `decide_scorecard_model` liga e só na própria transação. Vale para todos os papéis, inclusive o dono do banco e a chave de serviço. Risco residual aceito: o dono do projeto pode desligar o gatilho; isso aparece no hash, na marca da decisão e na trilha. Migração que mude o modelo liga a marca e registra a versão nova junto.
- **Decisão:** só o analista, com MFA (o admin saiu na migração 051), avaliação concluída, justificativa. O banco calcula e **congela** o perfil de risco (foto com os pesos usados). Veredito mais brando que o calculado é **exceção**: fica pendente até outra pessoa aprovar com justificativa e **validade de até 12 meses** (migração 019): CISO ou comitê; para fornecedor crítico, só o comitê (o admin técnico não aprova decisão de negócio, como na alçada da 003); quem decidiu não aprova. Exceção vencida libera uma nova decisão. Uma decisão vigente por fornecedor (a anterior vira "substituída"). Tudo no `audit_log`.

**Nível de risco residual** (cruzando com o tier):

| Nota final | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| ≥ 80 | Médio | Baixo | Baixo |
| 60–79 | Alto | Médio | Baixo |
| 40–59 | Crítico | Alto | Médio |
| < 40 | Crítico | Crítico | Alto |

**Regras de bloqueio** (forçam "Crítico" independente da nota): Tier 1 sem plano de resposta a incidentes que notifique em prazo definido; dado sensível sem criptografia em repouso; transferência internacional sem mecanismo do art. 33.

### 5.3 Análise qualitativa por IA

Para cada resposta com evidência, a IA classifica:
- **comprova** — a evidência mostra o controle operando (ex.: print de configuração, relatório com data).
- **só declara** — a evidência é política ou afirmação sem prova de execução.
- **insuficiente** — evidência ilegível, genérica ou fora do tema.
- **contradiz** — a evidência mostra o oposto da resposta.

Saída em JSON validado (schema), com justificativa curta e confiança. **A IA nunca define a nota final**: só sugere; o humano decide e o sistema registra a divergência.

## 6. Controles de segurança do app

| # | Controle | Implementação |
|---|---|---|
| S1 | Autenticação forte | Supabase Auth + MFA TOTP obrigatório (AAL2) para rotas de escrita; token de acesso (JWT) de 1 h renovado pelo refresh token. **Sem expiração por inatividade nem limite de duração da sessão** (recursos do Supabase Pro): risco aceito RA-01, seção 7.1 |
| S2 | Autorização | RLS em todas as tabelas; políticas por `role`; demo só lê linhas com `is_demo = true` |
| S3 | Mínimo privilégio de chaves | Chave `anon` no navegador; `service_role` **nunca** no front e só em rotas de servidor que realmente precisam; chave Gemini só no servidor |
| S4 | Segredos | Só em variáveis de ambiente da Vercel (Production separado de Preview); `.env*` no `.gitignore`; GitHub push protection ativo |
| S5 | Trilha de auditoria | `audit_log` append-only: trigger no Postgres grava antes/depois; sem `UPDATE`/`DELETE` concedido a ninguém, nem `admin`. Desde a migração 075, `UPDATE` que não muda nada (fora `updated_at`) não vira linha, e o `updated_at` fica como estava; toda mudança real, todo `INSERT` e todo `DELETE` continuam gravados |
| S6 | Rate limit de IA | Por usuário: máx. N chamadas/minuto e M/dia (abaixo da cota gratuita do Gemini); contador no Postgres; IA desativada para anônimos |
| S7 | Prompt injection | Texto da evidência tratado como dado: delimitado, instrução fixa no system prompt, saída validada por JSON schema, verificação de padrões suspeitos ("ignore as instruções…") que marca `injection_flag` e exige revisão humana |
| S8 | Uploads | Bucket privado; tipo e tamanho validados no servidor; nome aleatório; URLs assinadas de curta duração; sem execução de conteúdo |
| S9 | Cabeçalhos HTTP | HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy (já no repo); CSP na v1 |
| S10 | Validação de entrada | Schema (zod) em todo formulário e rota de API |
| S11 | Dependências | Versões fixas, `npm audit` no CI, Dependabot |
| S13 | Cadastro fechado | Auth Hook "Before User Created" (migração 014): só cria conta para contato de fornecedor ativo ou e-mail liberado por admin (`signup_allowlist`, 7 dias, uso único); o resto recebe 403 |
| S14 | Evidências em arquivo | Bucket privado `evidencias` (PDF/PNG/JPG, 5 MB, até 5 por ação); fornecedor só envia para ações abertas dele; tipo real checado pelos primeiros bytes no servidor; SHA-256 gravado; arquivo imutável (sem update/delete); download só por link assinado de 60 s que força download |
| S16 | Mensagem de retorno sem texto da URL | Desde a UX-1b, a tela nunca mostra texto recebido pela URL (mensagem falsa por link, *content spoofing*, OWASP). Sucesso vem por código de uma lista fixa (`?ok=`); erro vai num cookie de 60 s gravado pela ação (`lib/flash.ts`) e é mostrado uma vez por `FlashError`, que apaga o cookie. Teste `tests/flash-sem-url.test.mjs` |
| S15 | Validação registrada | Validar ação exige checklist (evidência confere, arquivos legíveis, cobre o escopo) + parecer; achado encerra sozinho quando a última ação é validada (nota automática, fechado pelo validador) e o criador do risco ligado recebe aviso para revisar o residual |
| S12 | Trocabilidade do modelo | Interface `AiProvider` única; Gemini é a primeira implementação; modelo e versão do prompt gravados em `ai_reviews` |

## 7. Riscos e decisões registradas

| Risco | Decisão |
|---|---|
| Nível gratuito do Gemini pode usar entradas para melhorar produtos do Google | Aceitável **só** porque os dados são sintéticos. Nunca enviar dado real. Registrado no README |
| Cotas do Gemini gratuito são baixas e podem mudar | Rate limit próprio (S6) + análises da demo pré-processadas |
| Supabase Free sem backup e pausa após 7 dias sem uso | Script de seed recria tudo; export semanal manual do banco; demo não depende de banco ativo (dados estáticos de fallback) |
| Região Supabase `us-east-1` | Ok para dados sintéticos; para dado real seria `sa-east-1` e análise de transferência internacional (LGPD art. 33) |
| Sem proteção de branch no repositório privado (GitHub Free) | Trabalho em branch + PR; ativar ruleset quando o repositório ficar público |
| Credenciais administrativas (banco, recuperação de contas) | Só em gerenciador de senhas, nunca em arquivo, repositório ou nota sincronizada; troca periódica e sempre que houver suspeita. Documentação pública não descreve onde ficam segredos nem incidentes pessoais ([`docs/publicacao-segura.md`](docs/publicacao-segura.md)) |
| Vercel Hobby é para uso não comercial | Uso como portfólio pessoal, sem cobrança |
| Resposta do "enviar código" revela se o e-mail é contato cadastrado (403 x 200) | Risco residual aceito: impacto baixo, rate limit do Supabase; tentativas recusadas ficam no log do Auth |
| Arquivo enviado mas não registrado (ex.: tipo inválido) fica no bucket, inacessível pelo app | Risco aceito; limpeza manual pelo admin no Storage |
| Rotina de vencimento de aceite depende do pg_cron | Se a rotina falhar, a tela já marca o aceite com validade passada como vencido e o banco recusa assinatura fora da validade |
| Visitante da demo vê telas com botões de ação | Aceito: o banco recusa toda escrita de visitante (trigger por tabela) e a tela mostra o aviso "Modo visitante". Tabela nova precisa do mesmo trigger (lembrar em cada migração) |
| Código de login do visitante depende do SMTP configurado no Supabase Auth do projeto de demo | Sem SMTP próprio o Supabase só envia para membros da equipe; configurar o Gmail do projeto (senha de app) no Auth do projeto de demo |
| Caminho sem usuário (SQL Editor) passa por cima das regras de aceite | Usado só para carga de demonstração; tudo fica no `audit_log` com o papel do banco. Desde a migração 063 o caminho confiável é `private.trusted_backend()`: sem usuário **e** fora dos papéis da API (`anon`, `authenticated`); o papel anônimo nunca passa |
| Travas que dependem de uma função liberar a mudança (aceite, encerramento, revisão do risco, portal etc.) | Desde a migração 063 a liberação é uma marca em `private.op_flags`, gravada só pelo dono do banco (`private.op_set`, sem grant para a API) e válida só na transação. `set_config('app.…')` não libera mais nada. Toda trava nova usa `private.op_get`/`private.op_set`, nunca flag de sessão (revisão independente, achado M7) |
| Quem lê a trilha de auditoria | Admin e, desde a migração 064, o papel `auditor` (só leitura, com MFA, tela `/painel/trilha`). O auditor lê `before`/`after` completos, então vê nome e e-mail de contato que a trilha copia: aceitável só com dado sintético (RA-04). O log de acesso segue só do admin |
| No `audit_log`, ação feita pelo SQL Editor aparece como `postgres`, sem a pessoa; as cargas de demo assumem usuários sintéticos (`act_as`) e aparecem com o papel deles (ex.: `ciso`, `committee`) | **Risco aceito RA-03**, ficha na seção 7.3. SQL Editor só para o dono do projeto Supabase (com MFA na conta), usado para migração e carga sintética; nunca para decisão real. Na versão da empresa: migração por pipeline com identidade própria e proibição de DML manual em produção |
| Tentativa recusada pela trava (ex.: aprovar com controle obrigatório não atendido) não fica no `audit_log`, porque a transação é desfeita | **Risco aceito RA-03**, ficha na seção 7.3: a trilha mostra o que mudou, não o que foi tentado. Registro de tentativas negadas fica no roadmap |
| `audit_log` copia a linha inteira (inclusive nome e e-mail de contatos) e não tem prazo de retenção | **Risco aceito RA-04 só para dados sintéticos**, ficha na seção 7.4. **Bloqueia** qualquer uso com dado real até a correção |
| Sessão sem logout por inatividade (Supabase Free) | **Risco aceito RA-01**, ficha completa na seção 7.1 |
| Sem proteção de senha vazada no login com senha (Supabase Free) | **Risco aceito RA-02**, ficha completa na seção 7.2 |
| Não existe papel "membro da área, só leitura": quem só precisa ler os fornecedores de uma área recebe `risk_owner`, que também assina aceite e pode ser dono de risco | **Risco aceito RA-05**, ficha na seção 7.5 |

### 7.1 Ficha de risco aceito RA-01: sessão sem logout por inatividade

| Campo | Registro |
|---|---|
| ID | RA-01 |
| Descrição | No plano Free do Supabase a sessão não expira por inatividade nem tem duração máxima: dura até a pessoa sair ou o refresh token ser revogado. Inactivity timeout, time-box de sessão e sessão única por usuário são recursos do plano Pro ([documentação](https://supabase.com/docs/guides/auth/sessions)). Uma sessão deixada aberta num dispositivo desacompanhado continua válida, já com MFA (AAL2) |
| Ativos | Painel interno (homologação e demo) e portal do fornecedor |
| Ameaça | Pessoa com acesso físico ao dispositivo desbloqueado, ou refresh token roubado do navegador, usa a sessão aberta |
| Impacto | **Médio.** No painel, quem usar a sessão age como o usuário, inclusive escrita. Atenuado porque só há dados sintéticos e toda escrita vai para a trilha com o usuário. Na demo, o visitante só lê |
| Probabilidade | **Baixa.** Poucos usuários conhecidos, cadastro fechado, uso pessoal de portfólio |
| Risco residual | **Baixo**, dentro do apetite para um ambiente só com dados sintéticos |
| Justificativa | Custo: o plano Pro não se justifica para um portfólio sem dado real. Os controles abaixo reduzem o impacto e a chance de uso indevido |
| Controles compensatórios | MFA TOTP obrigatório para escrita (S1); RLS em todas as tabelas (S2); `audit_log` append-only com antes e depois (S5); só dados sintéticos; visitante da demo só leitura, com acesso de no máximo 30 dias e `access_log`; cadastro fechado por hook (S13); desativar um contato de fornecedor corta o acesso na próxima requisição; botão "Sair" no painel e no portal |
| Melhoria sem custo planejada | Logout por inatividade no próprio app (ROADMAP, "Melhorias de segurança sem custo") |
| Referência | ISO/IEC 27001:2022 Anexo A **A.8.5 Autenticação segura** (a ISO/IEC 27002:2022, 8.5, orienta encerrar sessões inativas após um período definido) |
| Dono do risco | Tanilo Barbosa |
| Data do aceite | 2026-12-08 |
| Gatilhos de revisão | (1) uso com dado real ou em ambiente corporativo; (2) mudança para o plano Pro do Supabase (ligar inactivity timeout e time-box); (3) incidente ligado a sessão; (4) revisão anual, até 2027-12-08 |
| Status | Aceito |

### 7.2 Ficha de risco aceito RA-02: sem proteção de senha vazada

| Campo | Registro |
|---|---|
| ID | RA-02 |
| Descrição | A checagem de senha vazada (Have I Been Pwned) do Supabase Auth é recurso do plano Pro ([documentação](https://supabase.com/docs/guides/auth/password-security)). No Free, uma senha que já apareceu em vazamento é aceita no cadastro e na troca de senha |
| Ativos | Login com senha do painel interno (admin e equipe), em homologação e demo. Visitante e fornecedor entram por código no e-mail, sem senha, e não são afetados |
| Ameaça | Credential stuffing ou spraying com senhas vazadas contra contas da equipe |
| Impacto | **Médio.** Com a senha, ainda falta o segundo fator; sem ele não há escrita. Só dados sintéticos |
| Probabilidade | **Baixa.** Poucas contas conhecidas, cadastro fechado, MFA obrigatório e rate limit |
| Risco residual | **Baixo**, dentro do apetite para um ambiente só com dados sintéticos |
| Justificativa | Custo: o plano Pro não se justifica para um portfólio sem dado real |
| Controles compensatórios | MFA TOTP obrigatório (AAL2) para escrita (S1); rate limit do Supabase Auth de **10 sign-ups/sign-ins e 10 verificações de token a cada 5 minutos por IP** nos dois projetos (ajustado em 08/12/2026, antes 30); cadastro fechado por hook (S13); senha da equipe única e gerada no gerenciador de senhas; tentativas ficam no log do Auth |
| Melhoria sem custo planejada | Captcha (Cloudflare Turnstile ou hCaptcha) no login e no pedido de código (ROADMAP, "Melhorias de segurança sem custo") |
| Referência | ISO/IEC 27001:2022 Anexo A **A.5.17 Informação de autenticação** e **A.8.5 Autenticação segura**; NIST SP 800-63B, 3.1.1.2 (checar senhas contra listas de senhas comprometidas) |
| Dono do risco | Tanilo Barbosa |
| Data do aceite | 2026-12-08 |
| Gatilhos de revisão | (1) uso com dado real ou em ambiente corporativo; (2) mudança para o plano Pro (ligar a checagem); (3) pico de tentativas de login no log do Auth; (4) revisão anual, até 2027-12-08 |
| Status | Aceito |

### 7.3 Ficha de risco aceito RA-03: limitações da trilha de auditoria

| Campo | Registro |
|---|---|
| ID | RA-03 |
| Descrição | (1) Ação feita pelo SQL Editor do Supabase aparece no `audit_log` como `postgres`, sem a pessoa; as cargas de demonstração assumem usuários sintéticos (`act_as`) e aparecem com o papel deles. (2) Tentativa recusada por uma trava (ex.: aprovar com controle obrigatório não atendido) não fica no `audit_log`, porque a transação é desfeita |
| Ativos | `audit_log` da homologação e da demo |
| Ameaça | Mudança feita fora do app sem autor identificável; tentativa repetida de passar por cima de uma regra sem deixar rastro |
| Impacto | **Médio.** Perde-se a atribuição individual de mudanças diretas no banco e o histórico de tentativas negadas. Atenuado porque o resultado de toda mudança continua na trilha, com antes e depois |
| Probabilidade | **Baixa.** Só o dono do projeto Supabase tem o SQL Editor (conta com MFA), usado para migração e carga sintética; as travas ficam no banco e não dependem do app |
| Risco residual | **Baixo**, dentro do apetite para um ambiente só com dados sintéticos |
| Justificativa | Portfólio com um único operador e só dados sintéticos; registrar tentativas negadas exige gravar fora da transação recusada, o que fica para uma melhoria |
| Controles compensatórios | `audit_log` append-only com antes e depois (S5); travas em funções `security definer` no banco; segregação de funções (quem propõe não aprova); SQL Editor nunca usado para decisão; cargas de demo versionadas no repositório |
| Melhoria planejada | Registrar tentativas negadas (ROADMAP, "Melhorias de segurança sem custo"); na versão da empresa, migração por pipeline com identidade própria e proibição de DML manual em produção |
| Referência | ISO/IEC 27001:2022 Anexo A **A.8.15 Registro de eventos (logging)** e **A.8.2 Direitos de acesso privilegiado** |
| Dono do risco | Tanilo Barbosa |
| Data do aceite | 2026-12-08 |
| Gatilhos de revisão | (1) uso com dado real ou em ambiente corporativo; (2) mais de uma pessoa com acesso ao SQL Editor; (3) entrega do registro de tentativas negadas |
| Status | Aceito |

### 7.4 Ficha de risco aceito RA-04: dado pessoal na trilha de auditoria sem minimização nem retenção

| Campo | Registro |
|---|---|
| ID | RA-04 |
| Descrição | O gatilho `audit_row_change` copia a linha inteira para `before`/`after`. Com isso, nome e e-mail de `vendor_contacts`, `contact_email` de `vendors` e `assessments`, e o e-mail de `visitor_invites` e `signup_allowlist` ficam na trilha. A trilha é append-only e não tem prazo de retenção nem expurgo. O `access_log` também não tem prazo. Inventário completo em [`docs/trilha-de-auditoria.md`](docs/trilha-de-auditoria.md) |
| Ativos | `audit_log` e `access_log` da homologação e da demo |
| Ameaça | Dado pessoal guardado além da finalidade (LGPD art. 6º III e art. 15–16); pedido de eliminação do titular (art. 18 VI) que a trilha não consegue atender; a trilha vira um repositório de e-mails para quem obtiver acesso de admin |
| Impacto | **Alto com dado real, desprezível hoje.** Todos os dados são sintéticos (`@example.com`). |
| Probabilidade | **Baixa.** Só o admin com MFA lê a trilha (RLS), e o cadastro é fechado |
| Risco residual | **Baixo** enquanto só houver dado sintético. **Fora do apetite** com dado real |
| Justificativa | A trilha imutável foi uma escolha consciente de integridade (S5). Minimizar o conteúdo e definir retenção exige uma migração própria, planejada para o I2b |
| Controles compensatórios | Só dados sintéticos (regra do projeto); RLS com leitura só pelo admin com MFA; cadastro fechado por hook (S13); a trilha não guarda IP (`ip_hash` vazio) |
| Condição do aceite | **Proibido usar a plataforma com dado pessoal real** enquanto o RA-04 estiver aberto. O guia de reprodução (I10) deve exigir a correção antes de qualquer uso corporativo |
| Correção planejada | ROADMAP, "Melhorias de segurança sem custo" → "Minimizar dado pessoal na trilha e definir retenção": hash com sal do e-mail no gatilho, prazo por tipo de registro e expurgo auditado só por migração. |
| Referência | LGPD art. 6º III, 15, 16 e 18 VI; NIST Privacy Framework 1.1 `CT.DM-P9`; ISO/IEC 27001:2022 Anexo A **A.8.15 Registro de eventos** e **A.5.34 Privacidade e proteção de dados pessoais** |
| Dono do risco | Tanilo Barbosa |
| Data do aceite | 2026-12-09 |
| Gatilhos de revisão | (1) qualquer plano de uso com dado real; (2) entrega da correção; (3) a trilha passar de 100 MB |
| Status | Aceito com condição (só dados sintéticos) |

### 7.5 Ficha de risco aceito RA-05: falta o papel "membro da área, só leitura"

| Campo | Registro |
|---|---|
| ID | RA-05 |
| Descrição | O RBAC define o que a pessoa faz; a área define onde ela atua. Hoje o único papel com visão por área é `risk_owner`, que também assina aceite de risco no nível dono e pode ser dono de fornecedor e de risco. Quem só precisa ler os fornecedores de uma área acaba recebendo um papel maior do que precisa |
| Ativos | Fornecedores, riscos, ROPA e triagens de RIPD visíveis por área (migrações 036, 037, 040 e 042) |
| Ameaça | Privilégio excessivo (fere o mínimo privilégio, ISO/IEC 27001:2022 A.5.15 e A.8.2): a pessoa pode ser escolhida como dona e assinar aceite sem ter essa função |
| Impacto | **Médio.** Assinar aceite exige ser dono **daquele** risco, escolhido por analista ou admin, e tudo fica na trilha |
| Probabilidade | **Baixa.** Hoje só há usuários sintéticos e os papéis são dados pelo SQL Editor, pelo dono do projeto |
| Risco residual | **Baixo** |
| Justificativa | O papel novo exige uma migração e o reteste das cerca de 15 políticas de leitura por fornecedor (040), do ROPA, do RIPD e de várias telas. Decisão de Tanilo em 09/12/2026: deixar no ROADMAP |
| Controles compensatórios | Papel dado só pelo SQL Editor; só analista ou admin escolhe o dono de um risco; revisão periódica de acessos (`docs/rbac.md`, seção 8) confere quem tem `risk_owner` sem ser dono de nada |
| Condição do aceite | Não dar `risk_owner` a quem só precisa ler; usar o próprio papel da função (CISO, comitê, Encarregado) quando ela existir |
| Correção planejada | ROADMAP, RBAC → "Papel membro da área, só leitura" |
| Referência | ISO/IEC 27001:2022 Anexo A **A.5.15 Controle de acesso**, **A.5.18 Direitos de acesso**, **A.8.2 Direitos de acesso privilegiado** |
| Dono do risco | Tanilo Barbosa |
| Data do aceite | 2026-12-09 |
| Gatilhos de revisão | (1) a primeira pessoa que precise só ler uma área; (2) uso com dado real; (3) entrega do papel |
| Status | Aceito |

## 8. Critérios de aceite do MVP

1. Fluxo completo para 3 fornecedores sintéticos (um de cada tier), do cadastro ao plano de ação.
2. Nenhuma rota de escrita acessível sem MFA; teste de RLS mostrando que `anon` não lê dados fora da demo.
3. Toda decisão (tier, parecer IA, revisão humana, nota, aprovação) aparece na trilha de auditoria com antes/depois.
4. Evidência sintética com tentativa de prompt injection é marcada e não altera o veredito sem revisão humana.
5. Demo pública funciona sem login e sem chamar a IA.
6. README com arquitetura, prints e decisões de segurança.

## 9. Decisões da V1 (revisar nas próximas iterações)

| # | Tema | Decisão V1 | Revisar quando |
|---|---|---|---|
| D1 | Escala de tiering e faixas de nota | Usar as tabelas das seções 5.1 e 5.2 como estão | Após avaliar os 3 fornecedores sintéticos |
| D2 | Google Forms | Fora da V1; questionário só dentro do app. Forms + Apps Script entram na v2 como canal de coleta | Quando o fluxo interno estiver estável |
| D3 | Domínios e controles | Manter os 8 domínios. "Uso de IA pelo fornecedor" fica como candidato a 9º domínio na v2 | Na revisão da v2 |
| D4 | Contestação da decisão pelo fornecedor (DP-01, 16/12/2026) | Sem canal de contestação. A decisão é humana (o banco só sugere), o fornecedor é pessoa jurídica e o art. 20 da LGPD vale para titular e decisão unicamente automatizada; não é prática de mercado; a explicação vem da ficha da decisão com o modelo versionado. Detalhes em [`docs/propostas/decisao-explicavel-fornecedor.md`](docs/propostas/decisao-explicavel-fornecedor.md), seção 4.2 | Se entrar fornecedor pessoa física, autônomo ou MEI; dados pessoais de sócios (PEP, mídia negativa, processos); ou IA definindo nota ou veredito |
| D5 | Indicadores de concordância com o veredito calculado (DP-02, 16/12/2026) | Não entram. O mercado mede o ciclo da avaliação, e a revisão humana acontece ao longo dela (parecer da evidência, devolução ao fornecedor, achados). Fica só "modelo do scorecard sem revisão há mais de 12 meses". Detalhes na mesma proposta, seção 4.3 | Se a IA passar a sugerir o parecer da evidência (I5) |
| D6 | Régua de conceito e faixas por tier (DP-03, 21/12/2026) | Régua única: conceito A, B e C começam na nota de aprovado, condicional B e condicional A (migração 069). Sem faixas de aprovação por tier; o tier muda questionário, prazo, piso e bloqueios | Se norma ou regulador exigir régua por tier |

## 10. Histórico de versões

| Versão | Data | Mudança |
|---|---|---|
| 1.0 | 2026-12-05 | Primeira versão aprovada por Tanilo |
| 1.90 | 2026-12-22 | UX-0a: marca Centerline (símbolo, nome, IBM Plex), cores de módulo e de nível de risco, selos com contraste de 5,3:1 ou mais, menu por módulo num arquivo só (`lib/nav/menu.ts`), sem "em breve", e título de cada tela igual ao menu |
| 1.91 | 2026-12-22 | UX-0b: componentes de aviso (atenção e sucesso), erro de campo com resumo, confirmação do que não tem volta e tela vazia; verificador de acessibilidade (axe, WCAG 2.2 A/AA) em todo PR, com Supabase local, usuários sintéticos com MFA e 62 telas por papel; 9 violações graves corrigidas; troca de endereço e nome do repositório para Centerline marcada para a promoção |
| 1.97 | 2026-12-22 | UX-3b (**migração 079**, achados da homologação da 078): abrir um aviso do sino marca só ele como lido (`mark_notification_read`, link lido do banco); o painel fecha ao clicar fora, com Esc ou ao escolher; aviso de aprovação vira lido sozinho quando o pedido é decidido (gatilho nas seis tabelas de pedido, inclusive os já decididos); título do apetite com o nome da categoria. Nada é apagado. Teste `r56` |
| 1.98 | 2026-12-22 | UX-4 (sem migração, itens 10 e 11): nada corta em 320 px (zoom de 400%, WCAG 1.4.10) em 26 telas, com o teste `scripts/a11y/reflow.mjs` no job `acessibilidade`; topo enxuto no celular; selo longo quebra a linha; tabelas rolam dentro da caixa. Tela sem termo de desenvolvimento (número de migração, SQL Editor, RLS, append-only): base `termo-tecnico` zerada, então qualquer volta falha o PR |
| 1.99 | 2026-12-22 | UX-4b (sem migração, achado da homologação da UX-4): o sino tem nome em texto para leitor de tela ("Notificações: N não lidas"), porque o VoiceOver do iPhone lia só "9+" |
| 2.00 | 2026-12-22 | UX-5 (sem migração; itens 24, 26, 27, 28, 30 e 31 do desenho): menu lateral e cabeçalho fixos; "Pular para o conteúdo"; página não encontrada em português, no painel com o menu (`app/painel/[...resto]`); tabela larga com sombra de rolagem e foco pelo Tab só quando rola; nível "Moderado" em todas as telas, plural certo (`lib/plural.ts`, teste `plural-com-parenteses`) e papel sem parênteses duplos na ficha da decisão |
| 2.01 | 2026-12-22 | UX-6 (sem migração; item 17, página 3 do desenho): Início por papel com "Suas tarefas" em ordem de prazo e botão da ação, "Situação por módulo" e "Aguardando outra pessoa" (`lib/inicio/`, lido com a sessão da pessoa; RLS decide). Papel só leitura vê só a situação. A 404 do painel não marca item do menu |
| 2.02 | 2026-12-22 | UX-7 (sem migração; itens 15 e 16, página 6 do desenho): ficha do fornecedor com cinco etapas, próximo passo (`lib/vendors/etapas.ts`, teste `ficha-etapas`) e abas acessíveis (`components/ui/abas.tsx`, padrão WAI-ARIA, `?aba=` no endereço, âncoras antigas abrem a aba certa); "Enviar questionário" leva `?fornecedor=`; sem "em breve" na ficha |
| 2.03 | 2026-12-22 | UX-7b (sem migração; item 22, páginas 9 e 15 do desenho): perfil de risco com a conclusão no topo (`lib/vendors/conclusao.ts`, teste `perfil-conclusao`) e confirmação antes de decidir com o veredito, a nota, o calculado, a validade (mesma conta da `decision_activate`: Tier 1 12 meses, Tier 2 24, Tier 3 36; `somarMeses` em `lib/datas.ts`) e a justificativa (`components/vendors/decision-confirm.tsx`); veredito que o `decide_vendor` recusaria vem barrado na tela e "vetado" vem sugerido; nível do risco residual com o rótulo da tela; link das lacunas de controle obrigatório sublinhado (axe `link-in-text-block`); lista de abas sem rolagem vertical |
| 2.15 | 2026-12-23 | UX-15 Minha conta (item 36, página 39; sem migração): `/painel/conta` com as abas Segurança e Meu papel. Trocar senha pede a senha atual e 8 caracteres no mínimo; "Trocar app" e "Adicionar" (app reserva) pedem antes um código de um app que já vale, e o app antigo só sai depois do novo verificado; "Sair dos outros aparelhos" encerra as outras sessões. O login (`/mfa`) oferece "Perdeu o celular? Usar o app reserva". O nome no topo leva à Minha conta (no celular, fim do menu). Visitante vê só em leitura. Supabase local: `require_current_password`, mínimo de senha 8 e avisos de segurança por e-mail em português (senha trocada, app adicionado, app removido). Teste `tests/conta.test.mjs` |
| 2.16 | 2026-12-23 | UX-15b Minha conta, abas Avisos por e-mail e Aparência (página 39; migração 084). `email_preferences` guarda, por pessoa, os tipos de aviso que não vão por e-mail (o sino continua com todos); grava só por `set_email_preferences` (MFA, membro da equipe, visitante e auditor recusados, tipo desconhecido recusado, trilha de auditoria); `claim_email_outbox` marca o desligado como "ignorado". Aparência: Claro, Escuro ou Igual ao sistema, por navegador (`localStorage` "tema"), aplicada no `<html>` (`data-tema`) antes de pintar a página; `dark:` do Tailwind segue a escolha. Teste r59, prova `084_prova_staging.sql` (5 linhas) |
| 2.17 | 2026-12-23 | UX-15c (itens 29 e 32; páginas 37, 46 e 47; migração 085). Login: "Entrar na equipe" com "Esqueci a senha" e "Sou fornecedor". `/login/esqueci`: código no e-mail (modelo Reset password, sem link) e, para quem tem MFA, código do app antes da senha nova (o Supabase exige AAL2); no fim, as outras sessões se encerram. `/mfa`: "Perdi o acesso ao app" oferece o app reserva e "Pedir ajuda" (`request_access_help`, sem MFA, avisa os administradores, um pedido aberto por vez). Áreas e pessoas: abas Pessoas e Áreas, tabela só leitura com último acesso, "Editar" abre painel com área, "Liberar novo app" (`reset_member_mfa`: admin com MFA, nunca para si, motivo, apaga os apps e as sessões da pessoa, registro só de inclusão em `mfa_resets` e na trilha, aviso `app_liberado` à pessoa) e desligamento com o que passa ao gestor. Teste r60, prova `085_prova_staging.sql` (5 linhas) |
| 2.18 | 2026-12-23 | UX-15d (páginas 46 e 49; sem migração). Página inicial com a identidade Centerline: "Terceiros, privacidade e riscos na mesma linha", risco no centro, módulos Terceiros, Privacidade, Riscos e Indicadores, seção Segurança; sem números (página pública) e sem o botão do tour até o vídeo existir. Telas de entrada: painel "GRC em uma linha" com a linha Centerline e três portas (equipe, fornecedor, visitante) no topo de cada uma (`components/auth/portas.tsx`) |
| 2.19 | 2026-12-23 | UX-16 (item 41; migração 086). Aviso `validade_proxima` antes de vencer: decisão vigente (60 e 15 dias; analistas e dono do negócio; exceção também CISO e comitê) e aceite de risco aprovado (30 e 7 dias; dono do risco e quem pediu). `private.notify_upcoming_expirations()` roda todo dia às 9h20 (pg_cron), um aviso por item, janela e pessoa; visitante e auditor não recebem. Minha conta ganha o grupo "Validades chegando". Teste r61, prova `086_prova_staging.sql` (5 linhas) |
| 2.14 | 2026-12-23 | UX-14d (**migração 083**, achados da homologação da UX-14c): `vendor_dashboard` traz, em cada questionário aberto, `returned` (devolvido pelo analista) e `complement_positions` (perguntas do complemento aberto). O Início do portal mostra "Complemento pedido em N perguntas" com o botão "Complementar", ou "Devolvido para correção" com "Corrigir", e o cartão "Devolvidas pelo analista" passa a contar esses questionários. No modo só leitura, depois do envio, as perguntas resumidas não mostram mais "Alterar resposta". Teste `r58` ampliado; prova `083_prova_staging.sql` |
| 2.13 | 2026-12-22 | UX-14c (**migração 082**, achado do teste de tela da 081): o pedido de complemento é feito na própria pergunta. Cada linha da tabela Respostas tem "Pedir complemento", que abre "O que falta na pergunta N" (10 a 500 caracteres); uma barra fixa no rodapé mostra quantas perguntas estão marcadas, o novo prazo já preenchido (o atual ou hoje + 7, com o limite de 60 dias escrito) e "Enviar pedido ao fornecedor" (`components/vendors/complement-picker.tsx`). `assessment_complements.position_notes` guarda a nota de cada pergunta e não muda depois do pedido; `request_complement(avaliação, notas, prazo)` substitui a versão com motivo único, e o motivo geral (`reason`, `return_reason` e o aviso) é montado das notas ("P2: ... · P5: ..."). O fornecedor vê "O analista pediu" dentro de cada pergunta pedida. Teste `r58` atualizado; prova `082_prova_staging.sql` |
| 2.12 | 2026-12-22 | UX-14b (**migração 081**, página 43): pedido de complemento por pergunta. `request_complement(avaliação, perguntas, motivo, prazo)` (só analista ou admin, com a avaliação respondida ou em revisão) grava o pedido em `assessment_complements` (só cresce, auditado, com a foto das respostas e o prazo antes e depois), reabre o questionário e avisa o fornecedor. Com pedido aberto, gatilhos recusam resposta e arquivo fora das perguntas pedidas, e `vendor_set_integration` fica travada; a pergunta pedida aceita 3 arquivos a mais (`answer_file_limit`). Enviar exige, em cada pergunta pedida, resposta alterada, arquivo novo ou mensagem de 10+ caracteres (`vendor_complement_note`, `complement_missing_positions`); o pedido fecha como respondido ou, se a avaliação for cancelada, como cancelado. Sino: `notifications.seen_at` e `mark_notifications_seen()`; abrir o painel zera o número, e `read_at` continua sendo o clique. Só leitura não mostra caixa de comentário vazia. Teste `r58` |
| 2.11 | 2026-12-22 | UX-14 (sem migração; páginas 41, 42 e 44): o questionário do fornecedor mostra uma seção por vez, com Voltar e Próxima, e as âncoras antigas (`#q-6`, `#s-dados`, `#revisar`) abrem o passo certo (`passos`, `passoDaAncora`, `vizinhos` e `resumoRespostas` em `lib/vendors/questionnaire-review.ts`). As perguntas prontas aparecem resumidas, e "Revisar e enviar" ganhou o "Completar" por pergunta e o quadro Resumo. As regras de envio continuam no banco (023, 053, 061) |
| 2.10 | 2026-12-22 | UX-13 (sem migração; páginas 32 e 33): a Biblioteca de controles ganhou abas (Controles, Obrigatórios da empresa, Prazos de correção, Setor da empresa), a lista de controles virou uma tabela com filtros por assunto, norma e situação, com 20 por página (`lib/biblioteca/lista.ts`), e cada controle ganhou uma ficha (`/painel/biblioteca/<código>`) com os requisitos ligados e onde ele é usado. O endereço antigo `?fw=` continua filtrando pela norma |
| 2.09 | 2026-12-22 | UX-12b (sem migração; achados da homologação da 080): o CSV da trilha busca em lotes de 1.000 (`trailAll`), porque a API do Supabase entrega no máximo 1.000 linhas por consulta e o arquivo parava ali sem avisar; o aviso de corte só aparece quando há linha depois do limite de 5 mil. Todas as 41 tabelas auditadas ganharam nome e assunto; quem fez vem de `trailActor` (equipe pelo nome, contato do fornecedor pelo nome com o papel "Fornecedor", rotina como "Sistema"; o papel técnico do banco não aparece); papel em português também no antes e depois |
| 2.08 | 2026-12-22 | UX-12 (**migração 080**; item 23, página 36 do desenho): trilha de auditoria com frases (`trailPhrase`, `trailRecord`, `readableChanges` em `lib/audit/trail.ts`), painel com o antes e depois e "dados técnicos", busca limpa (`cleanSearch`), assunto (`TRAIL_SUBJECT`), período (padrão 7 dias) e filtro por registro (`?registro=`). CSV em `/painel/trilha/csv` (`lib/audit/trail-load.ts`, mesmos filtros, até 5 mil linhas, admin e auditor com MFA): grava antes em `trail_exports` por `log_trail_export` (FORCE RLS, só inclusão, auditada pelo `audit_row_change`; `block_visitor_writes` da 064 com exceção só para o `audit_log` sob a marca `app.trail_export`). Teste `r57`. Ficha do risco avisa revisão vencida. Testes `r00` e `r31` passam a usar a data de Brasília (falhavam entre 21h e meia-noite) |
| 2.07 | 2026-12-22 | UX-11 (sem migração; item 39, página 27 do desenho): ficha do risco `app/painel/riscos/[id]/page.tsx` (`lib/riscos/ficha.ts`, teste `ficha-risco`), lida com as mesmas regras de leitura do registro (RLS de `vendor_risks`, aceites e pedidos de queda); matriz 5×5 com Antes, Hoje e Alvo; resposta explicada com prazo, limite aceito do apetite e situação; histórico de registro, revisões, quedas e aceites; ações levam à aba Riscos do fornecedor (só admin e analista, risco aberto). Novo e Editar fornecedor redirecionam quem não é admin ou analista para a lista com `?aviso=so-equipe`; o rascunho do cadastro guarda a etapa |
| 2.06 | 2026-12-22 | UX-10 (sem migração; itens 20 e 21, página 7 do desenho): Novo fornecedor em quatro etapas (`components/vendors/vendor-wizard.tsx`, `lib/vendors/cadastro.ts`, teste `cadastro`), um formulário só para o mesmo `createVendor`; prévia do tier espelho do `vendors_compute` (072, TIER-v2 com o piso da 052, que já mostra Tier 1 antes da última resposta); aviso de nome parecido (sem acento, caixa e sufixo societário; até 2 letras de diferença), só aviso; rascunho no `sessionStorage` da aba, apagado ao cadastrar ou ao descartar; etapa 4 "Conferir" com "Alterar" em cada linha. Edição segue com `VendorForm` |
| 2.05 | 2026-12-22 | UX-9 (sem migração; item 18, página 5 do desenho): tela Achados e planos (`app/painel/achados/`, `lib/vendors/achados.ts`, `lib/vendors/achados-carregar.ts`, teste `achados`): achados abertos no escopo da RLS com a situação de cada um (evidência para validar, ação com o fornecedor, ação interna ou sem plano) e o próximo passo de quem vê, espelho da segregação de 016 (quem enviou a evidência ou é dono da ação não valida); filtros por link (`?f=`); CSV `/painel/achados/csv` com MFA, escopo da RLS, registro de acesso de visitante e auditor e proteção contra fórmula; Novo achado reaproveita o `addFinding`. `vercel.json`: `git.deploymentEnabled` desliga deploy nos ramos `claude/*` |
| 2.04 | 2026-12-22 | UX-8 (sem migração; item 19, página 4 do desenho): tela Decisões (`app/painel/decisoes/`, `lib/vendors/decisoes.ts`, teste `decisoes`): pedidos de exceção para quem aprova (espelho do `approve_vendor_decision`: CISO ou comitê, comitê para fornecedor crítico, nunca quem pediu), vigentes, vencem em 60 dias (menor entre validade da decisão e da exceção) e histórico; aprovar exige validade entre amanhã e 12 meses e recusar exige motivo, as duas com confirmação; `ConfirmSubmit` barra campo obrigatório vazio antes de abrir a janela |
| 1.96 | 2026-12-22 | UX-3 (**migração 078**): aviso `aprovacao_pendente` para quem aprova (exceção ao veredito, aceite de risco por nível, queda grande do risco, controle obrigatório, apetite e modelo do scorecard), nunca para quem pediu; e-mail com a marca (`lib/email/template.ts`): assunto com o prazo, título, texto, um botão só e rodapé; `claim_email_outbox` devolve tipo e prazo; e-mail do código versionado em `supabase/templates/codigo.html`; textos de "link" do fornecedor viram "convite". Teste `r55` |
| 1.95 | 2026-12-22 | UX-2b (sem migração): a mensagem de erro ou de sucesso entra na vista depois de gravar (`FlashError` recebe o foco; `IntoView` no aviso de sucesso), e o erro "Pergunta N" vira link para a linha, como o resumo de erro do GOV.UK. O redirecionamento de erro dos pareceres não leva mais `#qN`. Homologação da 077 registrada |
| 1.94 | 2026-12-22 | UX-2 (**migração 077**): erro no envio devolve o que foi digitado (`ActionForm`, só na memória da página, 60 s); pareceres da avaliação gravados juntos por `review_answers` (tudo ou nada, diz a pergunta recusada); lista das perguntas sem parecer, a mesma que trava o "Concluir" (`assessment_pending_review_positions`); confirmação em iniciar revisão, concluir, cancelar, registrar decisão e aprovar ou recusar exceção; aviso quando o tier sobe ou desce na edição do fornecedor. Teste `r54` |
| 1.93 | 2026-12-22 | UX-1b (**migração 076**): devolver o questionário exige motivo (10 a 1000 caracteres), gravado na trilha, enviado aos contatos ativos do fornecedor (portal e e-mail) e mostrado no topo do questionário; `review_assessment(..., 'devolver')` passa a ser recusado. Mensagem de erro sai da URL (S16). Datas e horas no horário de Brasília em todas as telas (`lib/datas.ts`). Visitante e auditor não veem botão de gravar, provado por teste em todo PR. Carga da demo: aceites aprovados pela alçada no fluxo real, com carta assinada. Teste `r53` |
| 1.92 | 2026-12-22 | UX-1a (migração 075, decisão de Tanilo): a trilha de auditoria não grava salvamento sem mudança, e o `updated_at` não muda; a edição do fornecedor avisa "Nada mudou" |
| 1.89 | 2026-12-22 | Etapa 4 (perfis de peso) cancelada; a ficha da decisão mostra o peso que valeu de cada domínio, lido só da foto. Homologação da 074 registrada |
| 1.88 | 2026-12-22 | Etapa 3, PRIV-01 fase 2 (migração 074): `lia_ref` (referência ao teste de balanceamento) e `consent_evidence` (coleta e revogação) na operação do ROPA, só para a base correspondente; PRIV-01 v2 em percentual com meta 0 e recorte crítico. Homologação da 073 registrada |
| 1.87 | 2026-12-22 | Etapa 5.0a (aplicação, migração 073): a evidência só é registrada com recibo assinado pelo servidor (tipo real e SHA-256 conferidos; HMAC com chave só do servidor e do banco); rating externo confere o papel antes de sair para a internet; bloqueio de IPv6 em qualquer forma; link de notificação só interno. Homologação da 072 registrada. Nenhuma regra de negócio mudou |
| 1.86 | 2026-12-22 | Etapa 5.0a (banco, migração 072): correções da revisão externa e da retestagem. Queda grande de risco e de severidade medida contra a linha de base (fecha o "fatiamento"); N/A de pergunta de entrada pede parecer em todo tier; peso e ativo dos controles travados também para o dono do banco; papéis da API sem TRUNCATE; prazos na data de Brasília; trilha do modelo com a chave do registro. Nenhuma regra de negócio mudou; o hash do modelo também não |
| 1.85 | 2026-12-22 | Etapa 5.0 começa: briefing da revisão externa do código (escopo decisão, acesso e trilha; riscos aceitos; formato de saída com prova) e script que gera o pacote com o banco no estado final. Migração 071 homologada, D1 fechada. Nenhuma regra mudou |
| 1.84 | 2026-12-22 | Fatia D1 2.7 (**migração 071**), que fecha a D1: revisão periódica do modelo. O comitê, com MFA, registra "revisado, sem mudança" (`review_scorecard_model`, tabela append-only `scorecard_model_reviews`), e a aprovação de versão nova também conta. O indicador **TPRM-11** "Modelo do scorecard sem revisão há mais de 12 meses" tem meta 0. As funções de cálculo e de detalhe dos indicadores de TPRM e Riscos foram embrulhadas (as antigas viraram `*_base`), sem mudar as 20 fórmulas. Teste `r48`. Migração 070 homologada |
| 1.82 | 2026-12-22 | Padrão de telas aprovado: guia, inventário e teste em catraca (`docs/padrao-de-telas.md`, `tests/ux-padrao.test.mjs`); desenho de todas as telas, menu por módulo e fatias UX-0 a UX-4 em `docs/propostas/ux-telas-centerline.md`. Nenhuma tela mudou |
| 1.83 | 2026-12-22 | Fatia D1 2.6 (**migração 070**): os três parâmetros da nota entram no fluxo de proposta, com limites ("Sim" sem evidência 0 a 75; mínimo de evidência e cobertura 50 a 100). A aprovação do comitê aplica esses valores em `org_settings` dentro da trava. Na tela, campos "Parâmetros da nota"; a lista de problemas do formulário sobe para antes do motivo; e o aviso da régua única pendente fica mais brando. Teste `r47`. Migração 069 homologada, com a M-2026-03 aprovada |
| 1.81 | 2026-12-22 | Fatia D1 2.4b (**migração 069**): régua única de conceito e veredito (U9, decisão DP-03). `private.scorecard_model_check` recusa proposta com o conceito A, B ou C fora da nota mínima de aprovado, condicional B e condicional A; a tela mostra "régua única pendente" e um botão para alinhar no formulário. Sem faixas por tier. Teste `r46`. Migração 068 homologada |
| 1.80 | 2026-12-22 | Fatia D1 2.5 (**migração 068**): trava no banco. Gatilho `scorecard_model_lock` nas tabelas `score_*` e nos parâmetros do modelo em `org_settings` recusa mudança fora da aprovação do comitê (marca `app.model_change` ligada só dentro de `decide_scorecard_model`), também para o dono do banco. Tela Modelo do scorecard passa a mostrar as datas no horário de Brasília. Teste `r45`. Migração 067 homologada, com a M-2026-02 proposta pelo CISO e aprovada pelo comitê |
| 1.79 | 2026-12-22 | Fatia D1 2.4 (**migração 067**): versão nova do modelo pelo fluxo. `scorecard_model_proposals` guarda cada proposta (versão de partida, modelo proposto com hash, motivo, quem propôs e quem decidiu, com nome). `propose_scorecard_model` (CISO com MFA) confere pesos, faixas e que algo muda; `decide_scorecard_model` (comitê com MFA, nunca quem propôs) aplica e grava a versão vigente seguinte, ou recusa; `cancel_scorecard_model_proposal` (o CISO que propôs). Tela Modelo do scorecard ganha "Mudar o modelo" (formulário com soma ao vivo, proposta pendente com o que muda, aprovar, recusar, cancelar) e o histórico de versões. Teste `r44`. Migração 066 homologada, com teste de tela |
| 1.78 | 2026-12-22 | Fatia D1 2.3 (**migração 066**): ficha da decisão lida só da foto, em `/painel/fornecedores/[id]/decisoes/[decisão]` (link no perfil de risco e no histórico). A decisão congela o nome e o papel de quem decidiu (`decided_by_name`, `decided_by_role`) e o nome de quem aprovou (`approved_by_name`), e a foto ganha os achados abertos na data (`findings_open`, as condições da aprovação condicional). `decision_sheet()` devolve a ficha no escopo de quem pergunta, com aviso de modelo alterado e o cálculo de hoje só como prévia. Decisões anteriores mostram o nome atual, marcado. Teste `r43`. Migração 065 homologada (16 decisões anteriores ao versionamento) |
| 1.77 | 2026-12-22 | Fatia D1 2.2 (**migração 065**): versão e hash do modelo do scorecard em cada decisão. `scorecard_models` guarda cada versão congelada (JSON canônico e SHA-256 de versão da regra, parâmetros, pesos dos domínios, faixas, vereditos e bloqueios); nasce com M-2026-01. Toda decisão nova grava `model_version`, `config_sha256` e `model_hash_ok` pelo banco, e a foto ganha o modelo inteiro e todas as respostas. Decisões antigas ficam "anteriores ao versionamento". A decisão gravada passa a ser imutável também para o dono do banco (só mudam situação, aprovação e validade). Tela Modelo do scorecard mostra a versão e confere o hash; perfil de risco mostra o modelo de cada decisão. Teste `r42`. Migração 064 homologada |
| 1.76 | 2026-12-22 | Fatia U19 (**migração 064**): papel `auditor` (só leitura, independente do programa). Lê como o visitante e mais a trilha de auditoria (`audit_log`, antes só do admin) na tela `/painel/trilha`, com filtros; o gatilho de só leitura barra o auditor e passa a cobrir 6 tabelas que não tinham (fica de fora só `access_log`). Teste `r41`. Migração 063 homologada |
| 1.75 | 2026-12-22 | Fatia U16 (**migração 063**): travas sem flag de sessão. As 12 flags (`app.acceptance_ok`, `app.approval_flow`, `app.portal`, `tprm.vendor_integration`...) viram marcas de operação em `private.op_flags` (só o dono grava, valem na transação); "sem usuário" só é confiável fora dos papéis da API (`private.trusted_backend()`). 54 funções reescritas só nessas chamadas. Teste `r40` ampliado. Migração 062 e cargas da demo homologadas |
| 1.74 | 2026-12-21 | Fatia U2.1 (**migração 062**, correção da 061 achada pela carga da demo): N/A da pergunta de entrada com parecer aceito não conta contra a cobertura e não deixa domínio crítico "sem nota"; antes, Tier 1 com Privacidade só na TP-PRI-03 que não transfere dados só podia ser vetado. Perfil de risco mostra "não se aplica" no domínio. Teste `r34`. Migração 061 homologada |
| 1.73 | 2026-12-21 | Fatia U2 (**migração 061**): pergunta de entrada (`gate_question`) e detalhe em texto (`detail_label`) no controle, copiados para o item do questionário. TP-PRI-03 ganha a entrada "Há transferência internacional?" (Não = N/A automático, só sai do bloqueio com N/A aceito) e pede países e mecanismo; TP-DAD-02 reescrita para pedir países e regiões (armazenamento, backup e suporte). `vendor_assessment_save` com `p_gate` e `p_detail`; `assessment_submit_check` cobra entrada e detalhe; analista vê a entrada e o detalhe. Questionários já criados mantêm a versão antiga das perguntas. U1 homologada (teste de tela) |
| 1.72 | 2026-12-21 | Fatia U1 (sem migração): questionário do fornecedor redesenhado conforme os mockups aprovados em 20/12. Campo só quando a resposta pede (Sim/Parcial: o que o arquivo comprova e anexo; N/A: justificativa; Não: plano opcional), índice de seções com progresso que conta só o que está pronto para enviar, selo "Obrigatório", salvamento automático por pergunta (`vendorSaveAnswer`) e etapa "Revisar e enviar" com a lista de pendências (`lib/vendors/questionnaire-review.ts`, mesmas regras de `assessment_submit_check`) e declaração de quem envia. Migração 060 homologada |
| 1.71 | 2026-12-21 | Fatia C2.3 (achado U14 da revisão independente, **migração 060**): achado para toda falha de controle (insuficiente, contradiz e N/A recusado, além de Não e Parcial; regra de achado v2); achado de bloqueio nasce crítico e só CISO ou comitê o rebaixa ou descarta; rebaixar mais de um nível pede CISO ou comitê. Teste `r32` deixa de ser pendente: a suíte de regressão fica sem pendentes. Migração 059 homologada |
| 1.70 | 2026-12-21 | Fatia C2.2 (achados U7, U11 e U12 da revisão independente, **migração 059**): "Em contratação" e "Ativo" exigem decisão vigente, não vetada e dentro da validade; toda decisão vale até a próxima reavaliação e vence ("vencida", pg_cron diário); data da reavaliação só calculada pelo banco; desmarcar crítico só por CISO ou comitê; exceção sem o comitê volta ao comitê quando o fornecedor vira crítico. Tela do fornecedor mostra a validade e o aviso de ativo sem decisão válida. Teste `r31` deixa de ser pendente. Migração 058 homologada |
| 1.69 | 2026-12-20 | Fatia C2.1 (achado U6 da revisão independente, **migração 058**): residual, inerente, categoria e resposta do risco só mudam por `review_risk` (UPDATE direto só nas colunas de dono). Queda de dois níveis ou mais de 8 pontos vira pedido pendente (`risk_review_requests`) que só vale com CISO ou comitê; quem pediu não aprova. Revisão aceita inerente e categoria; não troca a resposta para aceitar. Tela do fornecedor mostra o pedido e o formulário de aprovação; Aceites de risco lista as quedas pendentes. Testes `r30` e `r40` deixam de ser pendentes. Migração 057 homologada |
| 1.68 | 2026-12-20 | Fatia C1.5 (regra de transição da auditoria, **migração 057**): versão da regra na avaliação concluída e na decisão; lista das decisões vigentes afetadas pela regra atual (Modelo do scorecard) e revisão por escrito pelo analista no perfil de risco (confirmada ou reavaliar). Texto dos bloqueios na tela de metodologia atualizado para a regra única de falha. Teste `r24`. Migração 056 homologada |
| 1.67 | 2026-12-20 | Fatia C1.4 (achados A1, A2 e arredondamento da revisão independente; **migração 056**, regra I3-v2.4): desconto para Sim sem evidência (padrão 50), piso por domínio crítico (Tier 1 abaixo de 25 veta; abaixo de 50, condicional A), cobertura pontuável mínima (70%) e estado "inconclusivo" (decisão só vetado), faixa comparada sem arredondar. Perfil de risco e Modelo do scorecard mostram as regras. Teste `r23` deixa de ser pendente. Migrações 054 e 055 homologadas (convite com login testado na tela) |
| 1.66 | 2026-12-20 | Fatia S1 (homologação da 053, **migração 055**): link do fornecedor vira convite com login por código no e-mail; anônimo perde as funções de abrir, responder e enviar (`portal_open`, `portal_save`, `portal_submit`, `portal_actions_open`, `portal_action_submit`); novas `portal_invite` e `portal_action_invite` devolvem só fornecedor, prazo e e-mail com máscara. Teste `r14`. Mensagens das migrações 051 a 054 na tela (PR 118) |
| 1.65 | 2026-12-20 | Fatia C1.3 (achado U2, **migração 054**, regra I3-v2.3): questionário amarrado ao tier do fornecedor (`create_questionnaire` e `assessments_guard`), bloqueios aplicáveis sempre incluídos, obrigatórios pelo tier do fornecedor, bloqueio ausente = não avaliado. Teste `r22` deixa de ser pendente. Migração 053 homologada |
| 1.64 | 2026-12-20 | Fatia C1.2 (achados U1 e U3, **migração 053**, regra I3-v2.2): `control_fails` única para bloqueio e obrigatório; parecer de N/A (aceito/recusado); bloqueio e obrigatório sem N/A (gatilho e portal); parecer obrigatório para concluir; confiança baixa limita a condicional B; `mandatory_status` pela mesma regra. Teste `r21` deixa de ser pendente; caso S15 (quase tudo N/A) passa para a C1.4 |
| 1.63 | 2026-12-20 | Fatia C1.1 (achado U15, **migração 052**, regra I3-v2.1): piso de Tier 1 (seção 5.1), avaliação desatualizada quando o tier sobe (aviso no perfil de risco, decisão só vetado), versão da regra em `scorecard_rule_version()` e no bloco `tiering` do scorecard; tier dos cadastrados recalculado. Teste `r20` deixa de ser pendente |
| 1.62 | 2026-12-20 | Fatia C0.3 (achados U5 e U13, **migração 051**): ninguém muda pela API pesos, faixas, bloqueios, mínimo de evidência nem SLA; peso e "ativo" de controle da biblioteca, de bloqueio ou de obrigatório também não mudam (`controls_guard`). `decide_vendor` só para o analista. Biblioteca mostra o SLA só para leitura; perfil de risco mostra a decisão só ao analista. Carga da demo decide como analista (`analista@example.com` em `demo_roles.sql`). Teste `r12` deixa de ser pendente |
| 1.61 | 2026-12-20 | Fatia C0.2 (achado U8, **migração 050**): `vendor_scorecard`, `mandatory_status`, `mandatory_gaps` e `questionnaire_coverage` passam a exigir `can_see_vendor()`; antes, por serem `security definer`, liam fora do escopo do dono de risco com só `is_member()`. Questionário de fornecedor (e seus itens) na tabela segue o mesmo escopo; questionário genérico continua para qualquer membro. Testes `r10` e `r11` deixam de ser pendentes |
| 1.60 | 2026-12-20 | Etapa 1b (correção da lógica de decisão) aprovada antes da D1: 21 achados e 11 fatias em `docs/propostas/correcao-logica-decisao.md`. Fatia C0.1: testes automáticos no GitHub Actions (Node e SQL em Postgres 16 com shim do Supabase), com os casos da revisão independente como afirmações em `supabase/tests/regressao/`; os achados abertos ficam marcados "pendente" e precisam falhar até a fatia que os corrige |
| 1.59 | 2026-12-19 | Tela **Configurações › Modelo do scorecard** (`/painel/modelo-scorecard`, etapa 2.1 do ROADMAP, decisão D1), só leitura: peso e participação de cada domínio, controles ativos com a criticidade, faixas de conceito e de veredito, bloqueios, mínimo de evidência e a conferência das regras do modelo (soma 100, faixas em ordem, domínio com controle e sem peso). Sem migração; lê as tabelas da 018 com o RLS de sempre (`is_member`). Lógica em `lib/vendors/scorecard-model.ts`, teste em `tests/scorecard-model.test.mjs` |
| 1.58 | 2026-12-19 | Leitura de arquivo de evidência com o escopo do dono de risco (**migração 049**, etapa 1.1 do ROADMAP): `can_read_evidence()` passa a exigir quem vê todos os fornecedores, quem vê o fornecedor (`can_see_vendor`) ou o dono interno da ação, como as tabelas desde a 040. Antes, qualquer membro lia o arquivo pelo caminho. Teste: `supabase/tests/049_evidencia_escopo_test.sql` |
| 1.57 | 2026-12-16 | Seção 5.2 corrigida: tabela de pesos com os 14 domínios reais da migração 018 (o texto ainda mostrava os 8 do MVP), observação de que os pesos só mudam pelo SQL Editor e pesos de fábrica propostos. Planejado: modelo do scorecard configurável e versionado, em fatias, com o indicador de revisão do modelo; contestação pelo fornecedor (DP-01) e indicadores de concordância (DP-02) descartados ([`docs/propostas/decisao-explicavel-fornecedor.md`](docs/propostas/decisao-explicavel-fornecedor.md)). Só documentação |
| 1.56 | 2026-12-16 | Foto diária por área (**migração 048**): tabela `indicator_area_snapshots`, função `_risk_area_id` e as funções de valores de Privacidade e de TPRM/Riscos com filtro opcional de área. O dono de risco volta a ter tendência na tela de indicadores, somando as fotos das áreas dele (numeradores e denominadores somados, nunca média de percentuais). Teste: `supabase/tests/048_indicadores_foto_por_area_test.sql` |
| 1.55 | 2026-12-16 | Redesenho da tela de indicadores ([`docs/propostas/indicadores-redesenho.md`](docs/propostas/indicadores-redesenho.md)): resumo no topo, lista "Atenção primeiro" por gravidade, tendência de 30 dias pela `indicator_snapshots`, card leve com o nome como link para o detalhe, verdes recolhidos e grade sem buracos. **Migração 047:** a leitura de `indicator_snapshots` passa a exigir membro que não seja dono de risco, porque a foto é da empresa inteira e o dono de risco vê só o próprio escopo. Teste: `supabase/tests/047_foto_indicadores_sem_dono_risco_test.sql` |
| 1.54 | 2026-12-16 | Tela de indicadores: a meta do recorte crítico aparece sempre como teto ("crítico fora ≤ 0"), inclusive nos indicadores de mínimo como TPRM-01 e RISK-01, e o rótulo passa a "Críticos fora da meta". Para CISO e comitê, uma faixa no grupo Privacidade explica que veem os totais reais e que a lista fica com o Encarregado. Só texto; o cálculo e a faixa não mudam |
| 1.53 | 2026-12-16 | Ajustes dos testes de 16/12 (migração 046): arquivo de evidência ao encerrar risco (bucket privado `evidencias`, PDF/PNG/JPG até 5 MB, tipo conferido pelos bytes, SHA-256, imutável, até 3 por risco, `risk_closure_files`); motivo de encerrar risco e de trocar gestor exige 10 caracteres e duas palavras diferentes (`reason_ok`); gestor novo assume fornecedores e riscos abertos sem dono da área, marcados para confirmação; riscos encerrados antes da 041 recebem "motivo não registrado"; lista de fornecedores com coluna e filtro de Área. Teste: `supabase/tests/046_encerramento_evidencia_test.sql` |
| 1.52 | 2026-12-09 | Indicadores de TPRM e do núcleo de Riscos (migração 045): TPRM-01 a TPRM-10 e RISK-01 a RISK-10 nas mesmas `indicator_targets` e `indicator_snapshots`, com `tprm_risk_indicators()` (números; dono de risco vê só os fornecedores e riscos que já vê) e `tprm_risk_indicator_detail()` (lista; todo membro lê, inclusive CISO e comitê, como na seção 6 da proposta). RISK-07 fica sem valor até existir o vínculo risco × controle; RISK-04 e RISK-08 são aproximações. A tela `/painel/indicadores` passa a mostrar os 30 em três grupos, e o CSV traz todos. Teste: `supabase/tests/045_indicadores_tprm_riscos_test.sql` |
| 1.51 | 2026-12-09 | Tela de indicadores de Privacidade: `/painel/indicadores` (10 indicadores em três blocos, faixa com ícone e texto, meta e recorte crítico), `/painel/indicadores/[code]` (lista de itens só para quem `privacy_indicator_detail()` libera; CISO e comitê veem só os números) e `/painel/indicadores/csv` (números do dia, com proteção contra injeção de fórmula). Sem migração nova. Princípios de UX da série ISO 9241 registrados em [`docs/ux-iso-9241.md`](docs/ux-iso-9241.md) |
| 1.50 | 2026-12-09 | Segurança (migração 044): pessoa desligada ou visitante vencido, com sessão MFA ainda válida, passava nas checagens de papel das funções (`app_role()` nulo fazia `if not (...)` não barrar). Provado com ex-comitê aprovando apetite e ex-admin chamando `purge_demo_data`. Corrigido na origem: `is_admin`, `is_staff`, `is_member` e as funções `can_*` devolvem false em vez de nulo, e as 9 funções com checagem direta usam `coalesce`. A RLS não era afetada. Teste: `supabase/tests/044_papel_nulo_nao_passa_test.sql` |
| 1.49 | 2026-12-09 | Indicadores de Privacidade (migração 043): PRIV-01 a PRIV-10 da proposta aprovada ([`docs/propostas/indicadores-privacidade.md`](docs/propostas/indicadores-privacidade.md)), com ficha e meta em `indicator_targets`, foto diária append-only em `indicator_snapshots`, `privacy_indicators()` (números; dono de risco vê só as próprias áreas) e `privacy_indicator_detail()` (lista; CISO e comitê não leem, decisão de 09/12/2026) |
| 1.48 | 2026-12-09 | Política de credenciais administrativas, CNPJ sintético do seed com dígito inválido e checklist de publicação segura em [`docs/publicacao-segura.md`](docs/publicacao-segura.md) |
| 1.47 | 2026-12-09 | Gestor com várias áreas (migração 042): o dono de risco vê a área em que está lotado e todas as que gere (fornecedores, ROPA e triagem de RIPD); a responsabilidade continua com um único dono por fornecedor e por risco; troca de gestor só pelo admin, com motivo na trilha; revisão periódica de acessos inclui o gestor de cada área (`docs/rbac.md`, seção 8); risco aceito RA-05 (falta papel só leitura por área, seção 7.5) |
| 1.46 | 2026-12-09 | Offboarding (migração 041): fornecedor só é encerrado sem risco aberto ou em tratamento, e ativo passa por "Em offboarding"; nova ação "Encerrar risco" (analista e admin) com motivo e, em offboarding, evidência, registrados no risco e na trilha |
| 1.45 | 2026-12-09 | Menu: grupo sem itens para o papel some com o título (CONFIGURAÇÃO vazio para o dono de risco) |
| 1.44 | 2026-12-09 | Necessidade de conhecer (migração 040): o dono de risco lê só os fornecedores da área dele, de que é dono do negócio ou dono de risco, e o que vem junto (avaliações, achados, riscos, aceites); os demais papéis não mudam |
| 1.43 | 2026-12-09 | Revisão de papéis: Biblioteca, Modelos de questionário e Áreas e pessoas saem do menu do dono de risco, com aviso de somente leitura para quem chega por link |
| 1.42 | 2026-12-09 | Regra de RBAC: coluna nova em `vendors` ou `assessments` exige decisão explícita de leitura, com checklist (`docs/rbac.md`, seção 7); modelo de PR no repositório |
| 1.41 | 2026-12-09 | RBAC, passo 5 (migração 039): contato da avaliação e e-mail de contato do cadastro saem da leitura direta (privilégio de coluna) e só são lidos por funções, por analista, admin e Encarregado |
| 1.40 | 2026-12-09 | RBAC, passo 5 (migração 038): contatos do portal do fornecedor lidos só por analista, admin e Encarregado; início de `lib/rbac.ts` com teste que compara a lista da tela com a função do banco |
| 1.39 | 2026-12-09 | Triagem de RIPD (migração 037): critérios da Resolução CD/ANPD nº 2/2022, resultado calculado pelo banco, parecer do Encarregado e risco de privacidade aberto automaticamente no registro quando há alto risco; retirar fornecedor de uma operação do ROPA passa a ser encerramento com motivo, sem apagar |
| 1.38 | 2026-12-09 | Lista do ROPA mostra os nomes dos fornecedores (com link), não só a quantidade; ficha do fornecedor mostra no topo a etiqueta "ROPA: N operações (códigos)" para quem lê o ROPA |
| 1.37 | 2026-12-09 | Ficha do fornecedor, card do papel no tratamento: lista as operações do ROPA em que o fornecedor participa, com link (só para quem lê o ROPA; dono de risco vê as da própria área) |
| 1.36 | 2026-12-09 | Menu lateral: a Visão geral passava o papel cru (ex.: "dpo") e o menu escondia itens filtrados por papel (Inventário ROPA, e Visitantes para o admin) nessa tela; agora a tela usa o rótulo e o menu aceita tanto o papel quanto o rótulo |
| 1.35 | 2026-12-09 | Revisão jurídica das bases legais do ROPA ([`docs/lgpd-bases-legais.md`](docs/lgpd-bases-legais.md)): rótulo do exercício regular de direitos corrigido (no art. 7º VI não inclui contrato; no art. 11 II d inclui), orientação na tela para cada base, aviso de criança e adolescente (art. 14; Enunciado CD/ANPD nº 1/2023), lista completa de sensíveis (art. 5º II, incluindo filiação sindical) e formulário que não perde o que foi digitado quando o banco recusa |
| 1.34 | 2026-12-09 | ROPA mínimo (migração 036): operações de tratamento com base legal, titulares, categorias, retenção, transferência e fornecedores ligados; acesso fechado por padrão conforme `docs/rbac.md`; telas em Privacidade > Inventário (ROPA); carga fictícia `supabase/seed/demo_ropa.sql` |
| 1.33 | 2026-12-09 | Card do papel no tratamento: recusa do banco aparece dentro do card (antes ficava no topo da página, fora da vista) e o motivo é obrigatório no formulário quando o papel já existe |
| 1.32 | 2026-12-09 | Ficha do fornecedor: etiqueta "LGPD: papel" no topo (ou "Papel LGPD não classificado" quando o tiering diz que há dado pessoal) e aba Privacidade levando ao card do papel no tratamento |
| 1.31 | 2026-12-09 | Papel do fornecedor no tratamento (migração 035): operador, suboperador (ligado ao operador), controlador independente ou conjunto, "não trata"; coerência com o tiering, motivo obrigatório ao mudar, Encarregado define pela função sem UPDATE na tabela |
| 1.30 | 2026-12-09 | Matriz de RBAC em rascunho (`docs/rbac.md`): estado atual por papel e ação, proposta de acesso fechado para ROPA e RIPD |
| 1.29 | 2026-12-09 | Encarregado (`dpo`) não vê mais links de ação de analista (questionário, contatos do portal); banco já recusava, agora com teste B4. Revisão de RBAC registrada como pendência |
| 1.28 | 2026-12-09 | Risco aceito RA-04 (dado pessoal na trilha sem minimização nem retenção), com ficha na seção 7.4 e condição: proibido uso com dado real até a correção |
| 1.27 | 2026-12-09 | Base do módulo de Privacidade (migração 034): papel `dpo` (Encarregado), ISO/IEC 27701 migrada para a edição 2025 (refs renomeados no lugar, mapeamento "não conferido"), NIST Privacy Framework 1.1 na biblioteca (18 Subcategorias ligadas a controles do questionário, IDs conferidos no PDF oficial); trilha de auditoria documentada em `docs/trilha-de-auditoria.md` com o risco de dado pessoal sem prazo de retenção |
| 1.26 | 2026-12-08 | Integração entre sistemas e controles obrigatórios (migrações 030 a 033) promovidos para a demo depois do teste na homologação; carga `demo_integracao_obrigatorios.sql` aplicada; teste como visitante (só leitura) aprovado; limitações da trilha formalizadas como risco aceito RA-03 (ficha na seção 7.3); referências a produtos de mercado retiradas dos textos públicos |
| 1.25 | 2026-12-08 | Teste na homologação: migrações 032 (UPDATE sem WHERE recusado pelo Supabase) e 033 (mensagem da trava em linguagem de usuário); veredito calculado mostra o bloqueio por controle obrigatório; limitações da trilha registradas na seção 7 (SQL Editor como `postgres`, cargas com `act_as`, tentativas recusadas não ficam na trilha) |
| 1.24 | 2026-12-08 | Implementado na `main` (migrações 030 e 031): integração entre sistemas com tier provisório e as decisões confirmadas por Tanilo (essencial + lógico ≥ Tier 2; em aberto conta como "dados"; Tier 3 aceita declaração), controles obrigatórios como marca na biblioteca com trava em `decide_vendor`, lacunas e decisão de lista vazia |
| 1.23 | 2026-12-08 | Planejado (I2d rev. 2): pergunta de integração no cadastro, respondida pelo analista ou pelo fornecedor, que sobe o tier e libera o bloco de arquitetura, sem travar a avaliação (5.1a) e controles obrigatórios da empresa como marca na biblioteca, eliminatórios ou com aceite formal (5.1g); tabelas novas marcadas como planejadas na seção 4 |
| 1.22 | 2026-12-08 | Risco aceito RA-02 (sem proteção de senha vazada no Supabase Free) com ficha na seção 7.2; rate limit do Auth em 10 a cada 5 min |
| 1.21 | 2026-12-08 | Risco aceito RA-01 (sessão sem logout por inatividade no Supabase Free) com ficha na seção 7.1; S1 corrigido: a sessão não expira em 8 h |
| 1.20 | 2026-12-06 | Núcleo de riscos com origem por módulo, aceite com validade real e invalidação, apetite por categoria aprovado pelo comitê, carta de aceite congelada, SoD aplicada no banco (seção 2 e 5.1c) |
| 1.18 | 2026-12-05 | Nomes claros: rating externo, avaliação do questionário, qualidade da evidência e perfil de risco do fornecedor (5.1f); rating externo sem peso no veredito |
| 1.19 | 2026-12-05 | Questionário respondido no portal logado; Sim/Parcial exigem arquivo de evidência (PDF/PNG/JPG, 5 MB, 3 por pergunta, hash e imutável); ficha do fornecedor mostra avaliação em andamento e aba Avaliações |
| 1.17 | 2026-12-05 | Scorecard do questionário: nota por resposta + qualidade da evidência, conceito, veredito por faixa, bloqueios, comparação com a nota externa e decisão com exceção aprovada por outra pessoa |
| 1.16 | 2026-12-05 | Nota externa por domínio (SPF/DMARC, TLS, cabeçalhos, subdomínios no crt.sh, DNSSEC), passiva, com proteção contra SSRF, histórico e rodada semanal |
| 1.15 | 2026-12-05 | Validação com checklist e parecer; encerramento automático do achado e aviso de revisão de risco |
| 1.14 | 2026-12-05 | Upload de evidência (arquivo + observação) no portal do fornecedor, com hash e imutabilidade |
| 1.13 | 2026-12-05 | Cadastro fechado: só contatos de fornecedor ativos ou e-mails liberados por admin criam conta |
| 1.12 | 2026-12-05 | E-mail das notificações pelo Gmail do projeto, com fila protegida por chave |
| 1.11 | 2026-12-05 | Notificações no portal e no painel (sino), com fila para e-mail |
| 1.10 | 2026-12-05 | Portal do fornecedor com login por código no e-mail, contatos e painel "O que fazer" |
| 1.9 | 2026-12-05 | Plano de ação no portal do fornecedor, com link próprio e envio de evidência |
| 1.8 | 2026-12-05 | Rating externo próprio com checagens passivas e gratuitas (e-mail, TLS, cabeçalhos, superfície exposta, DNSSEC), sem varredura ativa, atualização semanal, novos KRIs |
| 1.8 | 2026-12-05 | Plano de ação com validação por outra pessoa, achado descartado, risco alvo e revisão periódica do risco |
| 1.7 | 2026-12-05 | Revisão de arquitetura e fluxo de dados, cenários de integração (API, conector de mercado, SaaS, add-on, arquivo, VPN, agente) com perguntas próprias e regras automáticas, novos KRIs |
| 1.7 | 2026-12-05 | Achados gerados pelas respostas (regra v1), SLA por severidade, ligação achado ↔ risco |
| 1.6 | 2026-12-05 | Marca de fornecedor crítico separada do tier, plano de saída, registro de riscos de terceiros com probabilidade × impacto, aceite de risco com segregação de funções, matriz de calor, novos KRIs |
| 1.5 | 2026-12-05 | Convite por e-mail e formulário alternativo DOCX/PDF, questionário por tipo de solução, triangulação com telemetria externa e nota híbrida, vereditos por faixa, SLA de remediação, visão executiva, avaliação de fornecedores de IA |
| 1.4 | 2026-12-05 | ROPA ligado a fornecedores, triagem de RIPD (WP248), régua de incidentes, certificação e SoA do fornecedor, ISO 27701, SGSI e SoA da própria plataforma |
| 1.3 | 2026-12-05 | Acompanhamento de questionários com portal do fornecedor; módulo de privacidade (LGPD, EXIN PDPF/PDPP); scorecard quantitativo + qualitativo |
| 1.2 | 2026-12-05 | Biblioteca multi-framework com crosswalk, perfis por setor e controles customizados; regra de licenciamento |
| 1.1 | 2026-12-05 | Direção do produto: reproduzível em empresas, KPIs/KRIs e IA embarcada. Incrementos em [`ROADMAP.md`](ROADMAP.md) |
