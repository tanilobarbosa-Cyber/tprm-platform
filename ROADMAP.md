# Roadmap — Plataforma de TPRM

> Versão 1.1 · 2026-12-05 · Complementa o [`SPEC.md`](SPEC.md). **Só dados sintéticos.**

## Direção do produto

1. **Reproduzível em empresas reais.** Qualquer equipe de GRC deve conseguir subir a própria cópia (fork + Vercel + Supabase), trocar o catálogo de controles, os pesos e as cláusulas, e usar com os próprios dados **no próprio ambiente**. O repositório público só tem dados sintéticos.
2. **Ciclo de vida completo de TPRM.** Do planejamento ao encerramento do fornecedor, cada etapa com dono, evidência e trilha de auditoria.
3. **Scorecard do fornecedor como peça central.** Uma página por fornecedor com domínios ponderados, nota final, conceito (A a E) e tendência entre ciclos.
4. **Indicadores (KPI e KRI) desde o início.** Cada etapa grava eventos com data, para o painel mostrar tendência e não só a foto do momento.
5. **IA embarcada, com humano no controle.** A IA sugere; a pessoa decide; tudo fica na trilha de auditoria. O provedor é trocável (Gemini no plano gratuito agora; Claude, Azure OpenAI ou modelo local na empresa).
6. **Evolução em incrementos pequenos.** Cada incremento cabe em 1 a 3 PRs, termina com algo testável na tela e atualiza o README.

## Ciclo de vida de TPRM coberto

| # | Etapa do ciclo | O que a plataforma faz | Incrementos |
|---|---|---|---|
| 1 | Planejamento e inventário | Cadastro de fornecedores, categoria do serviço, dono interno, tiering (risco inerente) | I1 |
| 2 | Due diligence | Questionário por tier, evidências, análise por IA com revisão humana | I2, I5, I6 |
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

### I2 — Catálogo de controles e questionário · *Due diligence*
- **Entrega:** tabelas `controls`, `questions`, `assessments` e `answers`; seed com aproximadamente 30 perguntas (ISO 27001 Anexo A + LGPD); questionário filtrado pelo tier.
- **Reprodutibilidade:** o catálogo é importado de um **CSV modelo** (`templates/controles.csv`). A empresa troca o CSV, sem mexer no código.
- **Aceite:** importar o CSV de novo não duplica perguntas; o questionário de Tier 3 mostra só os domínios essenciais.

### I3 — Scorecard do fornecedor · *Avaliação e decisão*
- **Entrega:** página de scorecard por fornecedor com:
  - nota por domínio (0–100) com peso, barra e cor; nota final ponderada;
  - **conceito A a E** (A ≥ 90 · B 80–89 · C 60–79 · D 40–59 · E < 40), configurável;
  - risco inerente (tier) × risco residual (SPEC 5.2), com as regras de bloqueio em destaque;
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
| KPI | Concordância humano × IA | revisões que aceitaram o parecer da IA ÷ total | acompanhar |
| KRI | Distribuição de conceitos | quantidade e % de fornecedores por conceito A–E | tendência para A/B |
| KRI | Fornecedores críticos ou altos | quantidade e % por risco residual | tendência de queda |
| KRI | Críticos sem plano de ação | Tier 1 com risco crítico e sem achado aberto com dono | 0 |
| KRI | Achados vencidos | achados abertos com `due_date` < hoje, por severidade | 0 críticos |
| KRI | Dado sensível sem evidência forte | fornecedores com dado sensível cuja criptografia foi "só declara" ou pior | 0 |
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

`I0 → I1 → I2 → I3 (scorecard) → I4 (indicadores)` é o caminho mínimo para ter um produto apresentável. `I5` e `I6` podem começar depois de `I2`. `I7`, `I8` e `I9` completam o ciclo de vida. `I10` e `I11` fecham a versão 1.0 pública.

## Riscos do roadmap

| Risco | Tratamento |
|---|---|
| Cota gratuita do Gemini insuficiente para a demo | Demo com análises pré-processadas; IA ao vivo só para usuários logados |
| Uso com dado real em empresa sem análise jurídica | O guia I10 exige DPA com o provedor de IA, região adequada e RIPD antes de usar com dados reais |
| Escopo crescer e travar a entrega | Cada incremento só começa quando o anterior está juntado no main |
| Design consumir tempo demais | I0 limitado a layout base, login e MFA; telas novas já nascem com os componentes |
| Cláusulas contratuais parecerem aconselhamento jurídico | Checklist apresentado como modelo de referência, não como parecer jurídico |
