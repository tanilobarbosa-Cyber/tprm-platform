# Roadmap — Plataforma de TPRM

> Versão 1.3 · 2026-12-05 · Complementa o [`SPEC.md`](SPEC.md). **Só dados sintéticos.**

## Direção do produto

1. **Multi-framework e customizável.** Biblioteca única de controles mapeada para normas, regulações e boas práticas; a empresa combina os frameworks que precisa e adiciona controles próprios.
2. **Reproduzível em empresas reais.** Qualquer equipe de GRC deve conseguir subir a própria cópia (fork + Vercel + Supabase), trocar o catálogo de controles, os pesos e as cláusulas, e usar com os próprios dados **no próprio ambiente**. O repositório público só tem dados sintéticos.
3. **Ciclo de vida completo de TPRM.** Do planejamento ao encerramento do fornecedor, cada etapa com dono, evidência e trilha de auditoria.
4. **Scorecard do fornecedor como peça central.** Uma página por fornecedor com domínios ponderados, nota final, conceito (A a E) e tendência entre ciclos.
5. **Indicadores (KPI e KRI) desde o início.** Cada etapa grava eventos com data, para o painel mostrar tendência e não só a foto do momento.
6. **IA embarcada, com humano no controle.** A IA sugere; a pessoa decide; tudo fica na trilha de auditoria. O provedor é trocável (Gemini no plano gratuito agora; Claude, Azure OpenAI ou modelo local na empresa).
7. **Evolução em incrementos pequenos.** Cada incremento cabe em 1 a 3 PRs, termina com algo testável na tela e atualiza o README.

## Ciclo de vida de TPRM coberto

| # | Etapa do ciclo | O que a plataforma faz | Incrementos |
|---|---|---|---|
| 1 | Planejamento e inventário | Cadastro de fornecedores, categoria do serviço, dono interno, tiering (risco inerente) | I1 |
| 2 | Due diligence | Envio e acompanhamento dos questionários com portal do fornecedor e lembretes; módulo de privacidade (LGPD); Biblioteca multi-framework (ISO, NIST, CIS, LGPD, BACEN, ANEEL, SOC 2), questionário por tier e por framework, evidências, análise por IA com revisão humana | I2, I2a, I2b, I5, I6 |
| 3 | Avaliação e decisão | Scorecard, risco residual, aprovação ou recusa com justificativa | I3, I6 |
| 4 | Contratação | Checklist de cláusulas de segurança e privacidade (DPA, direito de auditoria, notificação de incidente, suboperadores, transferência internacional, devolução e eliminação de dados) | I7 |
| 5 | Onboarding | Liberação condicionada: só ativa o fornecedor com scorecard aprovado e cláusulas mínimas | I7 |
| 6 | Monitoramento contínuo | Reavaliação periódica por tier, alertas de vencimento, eventos (incidente no fornecedor, mudança de escopo) que disparam reavaliação | I8 |
| 7 | Tratamento de achados | Plano de ação com dono, prazo, status, aceite formal de risco | I8 |
| 8 | Offboarding | Checklist de encerramento: revogação de acessos, devolução ou eliminação de dados com evidência, encerramento do contrato | I9 |
| — | Gestão e reporte | Painel de KPIs e KRIs, exportação, relatório por fornecedor | I4, I10 |

## Já entregue (v0.1)

| Item | PR |
|---|---|
| SPEC v1 | #1 |
| Tabelas base com RLS, MFA obrigatório nas escritas e auditoria append-only | #2 |
| Login com MFA (TOTP) e painel protegido | #3 |
| Bloqueio de build com chave secreta em variável pública (pós-incidente 2026-12-05-01) | #3 |

## Incrementos

Cada um tem: **entrega** (o que aparece na tela), **critério de aceite** e, quando útil, **evidência para o portfólio**.

### I0 — Design system e login caprichado (primeiro, porque é vitrine)
- **Entrega:** Tailwind CSS + componentes shadcn/ui; identidade visual sóbria de GRC (cores neutras, uma cor de destaque, tipografia legível, modo claro e escuro); layout base com menu lateral e cabeçalho; telas de login e MFA redesenhadas (cartão centralizado, campo de código em 6 caixas, mensagens de erro claras, estado de carregamento); página inicial com apresentação do projeto.
- **Acessibilidade:** contraste WCAG 2.2 AA, navegação por teclado, foco visível, `label` em todo campo, mensagens com `aria-live`; textos em português.
- **Aceite:** Lighthouse ≥ 90 em acessibilidade e boas práticas nas telas de login e MFA; nenhuma regressão de segurança (cabeçalhos, MFA, RLS).
- **Evidência:** prints antes e depois no README.

### I1 — Inventário de fornecedores e tiering · *Planejamento e inventário*
- **Entrega:** lista, cadastro e edição de fornecedores sintéticos, com dono interno e categoria do serviço; formulário de tiering (SPEC 5.1) que calcula o tier e a data da próxima reavaliação; status do ciclo de vida (`planejado`, `em_due_diligence`, `em_contratacao`, `ativo`, `em_offboarding`, `encerrado`); histórico de mudanças lido do `audit_log`.
- **Aceite:** o tier é calculado no banco (função SQL), não no navegador; mudar o tier ou o status gera linha de auditoria com antes e depois.

### I2 — Biblioteca unificada de controles (multi-framework) e questionário · *Due diligence*
- **Ideia central:** um **controle interno** (texto próprio, por exemplo "O fornecedor exige MFA para acesso administrativo") é mapeado para **vários frameworks ao mesmo tempo** (crosswalk). Uma resposta do fornecedor vale para todos os frameworks mapeados.
- **Modelo de dados:** `frameworks` (nome, versão, tipo: norma, regulação ou boa prática, jurisdição, setor) → `framework_requirements` (só o **ID de referência** e um título curto próprio) → `control_mappings` (N:N entre controle interno e requisitos) → `controls` (texto próprio, domínio, peso, origem: `biblioteca` ou `customizado`).
- **Frameworks iniciais (V1 da biblioteca):**

| Framework | Tipo | Por que entra |
|---|---|---|
| ISO/IEC 27001:2022 Anexo A e 27002:2022 | Norma | Base de SGSI mais pedida em TPRM |
| ISO/IEC 27036 (segurança em relação com fornecedores) | Norma | Específica de terceiros |
| NIST CSF 2.0 (incluindo GV.SC, gestão de risco da cadeia de suprimentos) | Boa prática | Referência global, linguagem de governança |
| CIS Controls v8.1 (Controle 15, provedores de serviço) | Boa prática | Controles práticos e priorizados |
| LGPD (Lei 13.709/2018) + guias e regulamentos da ANPD (incidentes, transferência internacional, agentes de tratamento) | Regulação (BR) | Obrigatória para dados pessoais |
| Resolução CMN 4.893/2021 (BACEN) | Regulação (BR, financeiro) | Contratação de processamento, dados e nuvem |
| Resolução Normativa ANEEL 964/2021 e rotina ONS de segurança cibernética | Regulação (BR, energia) | Setor elétrico |
| SOC 2 (Trust Services Criteria, AICPA) | Boa prática / atestação | Muito usado por fornecedores SaaS |
| DORA (UE 2022/2554) e NIS2 (UE 2022/2555) | Regulação (UE) | **Opcional**, para empresas com operação na Europa |

- **Montar o questionário:** o analista escolhe **um ou vários frameworks** (por exemplo "ISO 27001 + LGPD + CMN 4.893") ou um **perfil pronto** (Financeiro, Energia, SaaS, Dados pessoais). O sistema junta os controles internos mapeados, **sem perguntas duplicadas**, e filtra pelo tier.
- **Customização:** admin cria **controles próprios** (políticas internas da empresa), ajusta pesos, desativa controles e cria perfis. Tudo pela tela e por **CSV modelo** (`templates/controles.csv`, `templates/mapeamentos.csv`), sem mexer no código.
- **Cobertura por framework:** cada avaliação mostra a % de requisitos de cada framework selecionado que foram cobertos e atendidos. Isso alimenta o scorecard (I3) e os indicadores (I4).
- **Licenciamento (importante):** ISO, SOC 2 (AICPA) e outros textos são protegidos por direitos autorais. O repositório guarda **só o texto próprio dos controles e os IDs de referência** (por exemplo `ISO27001:2022 A.5.19`, `NIST CSF 2.0 GV.SC-05`), **nunca** o texto das normas. Regulações públicas (LGPD, CMN, ANEEL, DORA, NIS2) podem ser citadas com fonte.
- **Aceite:** um controle aparece uma vez só no questionário mesmo que esteja em 3 frameworks; importar o CSV de novo não duplica nada; a cobertura por framework bate com uma consulta SQL de conferência; um teste automatizado falha se algum arquivo do repositório tiver um trecho longo copiado de norma protegida (verificação por lista de frases-chave).

### I2a — Envio e acompanhamento dos questionários (follow-up) · *Due diligence*
- **Entrega:** tela **"Acompanhamento"** com cada questionário enviado: fornecedor, contato, data de envio, **prazo**, % respondido, status (`não enviado`, `enviado`, `aberto`, `em andamento`, `respondido`, `vencido`, `em revisão`) e dias de atraso; filtros por status e tier; ações **reenviar convite**, **prorrogar prazo** (com justificativa) e **cancelar**.
- **Portal do fornecedor:** o fornecedor responde por um **link mágico** só daquele questionário, sem criar conta. O token é aleatório, guardado só como hash, expira no prazo e pode ser revogado; tentativas têm limite.
- **Lembretes:** automáticos em D-7, D-3, D-1 e no vencimento, por e-mail (serviço com plano gratuito, por exemplo Resend), com cópia ao dono interno. Tudo registrado na trilha de auditoria (enviado, aberto, lembrado, reenviado, prorrogado).
- **Aceite:** um link vencido ou revogado não abre o questionário; cada reenvio gera um token novo e invalida o anterior; os e-mails de demonstração vão só para endereços sintéticos (`@exemplo.com`) ou para a caixa de teste do serviço.
- **Custo e risco:** o plano gratuito de e-mail tem limite mensal; e-mail para endereço real só na versão da empresa (guia I10).

### I2b — Módulo de privacidade (LGPD) · *Due diligence e contratação*
Aproveita o conteúdo das certificações **EXIN PDPF e PDPP** e da LGPD para dar à privacidade o mesmo peso da segurança.
- **Papel do fornecedor:** operador, suboperador ou controlador conjunto (arts. 5º, 37, 39 e 42); define quais perguntas aparecem.
- **Mapa de dados do serviço:** categorias de dados e de titulares, finalidade, **base legal** (arts. 7º e 11), retenção e eliminação (arts. 15 e 16), compartilhamentos e **transferência internacional** (art. 33 e regulamento da ANPD), ligado ao **ROPA** da empresa (art. 37).
- **Gatilho de RIPD:** dado sensível, dado de criança ou adolescente, grande volume, monitoramento sistemático ou uso de IA com dado pessoal marcam o fornecedor como **"exige RIPD"** (art. 38), com prazo e responsável.
- **Controles de privacidade by design e by default:** minimização, pseudonimização, atendimento aos **direitos do titular** (art. 18) com SLA, **notificação de incidente** à empresa em prazo que permita cumprir o regulamento da ANPD, encarregado (art. 41), treinamento, suboperadores aprovados.
- **Nota de privacidade separada da nota de segurança** no scorecard (I3).
- **Aceite:** um fornecedor com dado sensível sem RIPD aparece no KRI correspondente; a base legal é obrigatória para fechar a avaliação.

### I3 — Scorecard do fornecedor · *Avaliação e decisão*
- **Entrega:** página de scorecard por fornecedor com:
  - **duas dimensões, lado a lado:**
    - **quantitativa:** nota por domínio (0–100) com peso, nota final ponderada e conceito;
    - **qualitativa:** **qualidade da evidência** (quanto das respostas foi *comprovado* por evidência e quanto foi só *declarado*), a partir do parecer da IA revisado por humano (I5);
    - as duas juntas formam uma matriz: nota alta com evidência fraca = **"confiança baixa"**, que pede diligência adicional;
  - **nota de segurança** e **nota de privacidade** separadas (I2b);
  - **conceito A a E** (A ≥ 90 · B 80–89 · C 60–79 · D 40–59 · E < 40), configurável;
  - risco inerente (tier) × risco residual (SPEC 5.2), com as regras de bloqueio em destaque;
  - **cobertura por framework** selecionado (ex.: ISO 27001 82%, LGPD 90%, CMN 4.893 75%);
  - principais lacunas (os 5 controles com pior nota) e achados abertos;
  - **tendência entre ciclos** (nota do ciclo anterior × atual);
  - decisão registrada: aprovar, aprovar com ressalvas (gera achados) ou recusar, com justificativa;
  - exportação do scorecard em PDF para anexar ao processo de compras.
- **Aceite:** o cálculo fica em função SQL com testes; pesos e faixas de conceito vêm de tabelas editáveis só por admin; a decisão exige MFA e aparece na auditoria.
- **Evidência:** 3 fornecedores sintéticos, um de cada tier, com conceitos diferentes e justificados.

### I4 — Painel de KPIs e KRIs · *Gestão e reporte*
- **Entrega:** página `/painel/indicadores` com os indicadores abaixo, filtros por tier, conceito e período, e exportação em CSV.
- **Aceite:** cada indicador tem definição, fórmula e fonte documentadas no código e no README; os números batem com uma consulta SQL de conferência.

| Tipo | Indicador | Fórmula | Meta de exemplo |
|---|---|---|---|
| KPI | Cobertura de avaliação | fornecedores Tier 1 e 2 com avaliação válida ÷ total Tier 1 e 2 | ≥ 95% |
| KPI | Reavaliações em dia | fornecedores ativos com `next_review_at` ≥ hoje ÷ ativos | ≥ 90% |
| KPI | Tempo médio de due diligence | média de (`approved_at` − `started_at`) | ≤ 15 dias |
| KPI | Planos de ação no prazo | achados fechados até `due_date` ÷ achados fechados | ≥ 85% |
| KPI | Contratos com cláusulas mínimas | fornecedores ativos com checklist de cláusulas completo ÷ ativos | 100% Tier 1 |
| KPI | Offboarding concluído no prazo | encerramentos com checklist completo em até 30 dias ÷ encerramentos | ≥ 95% |
| KPI | Cobertura por framework | requisitos atendidos ÷ requisitos aplicáveis, por framework selecionado | acompanhar por framework |
| KPI | Questionários respondidos no prazo | respondidos até o prazo ÷ enviados | ≥ 85% |
| KPI | Tempo médio de resposta do fornecedor | média de (respondido − enviado) | ≤ 10 dias |
| KPI | Qualidade da evidência | respostas "comprova" ÷ respostas com evidência | tendência de alta |
| KPI | Concordância humano × IA | revisões que aceitaram o parecer da IA ÷ total | acompanhar |
| KRI | Distribuição de conceitos | quantidade e % de fornecedores por conceito A–E | tendência para A/B |
| KRI | Fornecedores críticos ou altos | quantidade e % por risco residual | tendência de queda |
| KRI | Críticos sem plano de ação | Tier 1 com risco crítico e sem achado aberto com dono | 0 |
| KRI | Achados vencidos | achados abertos com `due_date` < hoje, por severidade | 0 críticos |
| KRI | Dado sensível sem evidência forte | fornecedores com dado sensível cuja criptografia foi "só declara" ou pior | 0 |
| KRI | Questionários vencidos | enviados sem resposta após o prazo, por tier | 0 Tier 1 |
| KRI | Dado sensível sem RIPD | fornecedores marcados "exige RIPD" sem RIPD concluído | 0 |
| KRI | Nota alta com evidência fraca | fornecedores com conceito A/B e qualidade de evidência < 50% | acompanhar |
| KRI | Transferência internacional sem base | fornecedores com transferência e sem mecanismo do art. 33 da LGPD | 0 |
| KRI | Ativo sem avaliação | fornecedores com status `ativo` sem scorecard aprovado | 0 |
| KRI | Acesso não revogado após encerramento | fornecedores `encerrado` sem revogação de acesso comprovada | 0 |

### I5 — Evidências e IA embarcada (qualitativo) · *Due diligence*
- **Entrega:** upload de evidência sintética (bucket privado); botão "Analisar com IA" que classifica a evidência (comprova / só declara / insuficiente / contradiz) com justificativa; revisão humana obrigatória; o veredito revisado alimenta o scorecard.
- **Segurança:** chave do Gemini só no servidor; limite de chamadas por usuário (SPEC S6); defesa contra prompt injection (S7), com uma evidência sintética "maliciosa" no seed para demonstrar; modelo e versão do prompt gravados em `ai_reviews`.
- **Aceite:** a IA nunca altera a nota sozinha; a divergência entre humano e IA alimenta o KPI de concordância.

### I6 — IA de apoio ao analista · *Due diligence e decisão*
- **Entrega:** (a) resumo executivo do scorecard gerado por IA; (b) sugestão de achados e plano de ação (severidade e prazo) para cada controle fraco, que o analista edita antes de salvar.
- **Aceite:** todo texto gerado fica marcado como "sugerido por IA" até ser aprovado por uma pessoa e aparece na trilha de auditoria.

### I7 — Contratação e onboarding · *Contratação e onboarding*
- **Entrega:** checklist de cláusulas por tier (DPA ou cláusulas de tratamento de dados da LGPD, direito de auditoria, notificação de incidente com prazo, confidencialidade, suboperadores, transferência internacional, SLA de segurança, devolução e eliminação de dados no fim do contrato); campo de evidência por cláusula (trecho do contrato sintético); bloqueio: o status `ativo` só é liberado com scorecard aprovado e cláusulas mínimas do tier marcadas.
- **Reprodutibilidade:** cláusulas em `templates/clausulas.csv`, editáveis pela empresa.
- **Aceite:** tentar ativar sem os requisitos falha no banco (não só na tela) e aparece na auditoria.

### I8 — Monitoramento contínuo, achados e reavaliação · *Monitoramento e tratamento de achados*
- **Entrega:** achados com dono, prazo, status e **aceite formal de risco** (quem aceitou, até quando, justificativa); alertas no painel para reavaliações que vencem em 30 dias e achados vencidos; registro de **eventos de gatilho** (incidente no fornecedor, mudança de escopo, notícia relevante) que abre reavaliação antecipada; novo ciclo de avaliação que copia as respostas anteriores para revisão.
- **Aceite:** KRIs de achados vencidos e reavaliações em dia mudam quando os dados mudam; aceite de risco vencido volta a ser achado aberto.

### I9 — Offboarding · *Offboarding*
- **Entrega:** checklist de encerramento: revogação de acessos lógicos e físicos, devolução ou eliminação de dados com certificado (evidência), encerramento de integrações e credenciais, retenção mínima de registros, data de encerramento do contrato; status `encerrado` só após o checklist completo.
- **Aceite:** fornecedor encerrado sai dos KPIs de ativos e entra no KRI de acesso não revogado até a evidência ser anexada.

### I10 — Guia de reprodução ("use na sua empresa")
- **Entrega:** `docs/REPRODUZIR.md` com o passo a passo de fork → Supabase → Vercel → migrações → primeiro admin; modelos (`templates/`) de controles, pesos, faixas de conceito, perguntas de tiering e cláusulas; checklist de segurança para produção (região `sa-east-1`, backups, plano pago, SSO, revisão jurídica do uso de IA com dados reais, DPA com o provedor de IA, RIPD).
- **Aceite:** uma pessoa sem acompanhamento sobe uma cópia limpa seguindo só o guia (teste com uma conta nova).

### I11 — Demo pública e publicação
- **Entrega:** `/demo` só leitura com dados pré-processados (sem chamar a IA), incluindo scorecards e painel; README final com arquitetura, prints, decisões de segurança e o incidente 2026-12-05-01 como estudo de caso; repositório público com ruleset na branch main.
- **Aceite:** varredura de segredos no histórico antes de tornar o repositório público; demo funciona sem login.

## Ordem e dependências

`I0 → I1 → I2 → I2a → I3 (scorecard) → I4 (indicadores)` é o caminho mínimo para ter um produto apresentável. `I2b`, `I5` e `I6` podem começar depois de `I2`. `I7`, `I8` e `I9` completam o ciclo de vida. `I10` e `I11` fecham a versão 1.0 pública.

## Riscos do roadmap

| Risco | Tratamento |
|---|---|
| Cota gratuita do Gemini insuficiente para a demo | Demo com análises pré-processadas; IA ao vivo só para usuários logados |
| Uso com dado real em empresa sem análise jurídica | O guia I10 exige DPA com o provedor de IA, região adequada e RIPD antes de usar com dados reais |
| Escopo crescer e travar a entrega | Cada incremento só começa quando o anterior está juntado no main |
| Design consumir tempo demais | I0 limitado a layout base, login e MFA; telas novas já nascem com os componentes |
| Portal externo aumenta a superfície de ataque | Link mágico com token em hash, expiração, revogação, limite de tentativas, só o questionário daquele fornecedor; upload com as mesmas regras do SPEC S8 |
| Direitos autorais de normas (ISO, AICPA) | Só texto próprio + IDs de referência; teste automatizado contra cópia de texto protegido |
| Mapeamentos entre frameworks imprecisos | Cada mapeamento tem fonte (crosswalk oficial quando existir, como NIST ↔ ISO) ou marca "mapeamento próprio"; revisão por admin |
| Cláusulas contratuais parecerem aconselhamento jurídico | Checklist apresentado como modelo de referência, não como parecer jurídico |
