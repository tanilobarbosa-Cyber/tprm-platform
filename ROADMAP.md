# Roadmap — Plataforma de TPRM

> Versão 1.1 · 2026-12-05 · Complementa o [`SPEC.md`](SPEC.md). **Só dados sintéticos.**

## Direção do produto

1. **Reproduzível em empresas reais.** Qualquer equipe de GRC deve conseguir subir a própria cópia (fork + Vercel + Supabase), trocar o catálogo de controles e os pesos, e usar com os próprios dados **no próprio ambiente**. O repositório público só tem dados sintéticos.
2. **Indicadores (KPI e KRI) desde o início.** Cada incremento grava os eventos com data, para o painel mostrar tendência e não só a foto do momento.
3. **IA embarcada, com humano no controle.** A IA sugere; a pessoa decide; tudo fica na trilha de auditoria. O provedor é trocável (Gemini no plano gratuito agora; Claude, Azure OpenAI ou modelo local na empresa).
4. **Evolução em incrementos pequenos.** Cada incremento cabe em 1 a 3 PRs, termina com algo testável na tela e atualiza o README.

## Já entregue (v0.1)

| Item | PR |
|---|---|
| SPEC v1 | #1 |
| Tabelas base com RLS, MFA obrigatório nas escritas e auditoria append-only | #2 |
| Login com MFA (TOTP) e painel protegido | #3 |
| Bloqueio de build com chave secreta em variável pública (pós-incidente 2026-12-05-01) | #3 |

## Incrementos

Cada um tem: **entrega** (o que aparece na tela), **critério de aceite** e **evidência para o portfólio**.

### I0 — Design system e login caprichado (primeiro, porque é vitrine)
- **Entrega:** Tailwind CSS + componentes shadcn/ui; identidade visual sóbria de GRC (cores neutras, uma cor de destaque, tipografia legível, modo claro e escuro); layout base com menu lateral e cabeçalho; telas de login e MFA redesenhadas (cartão centralizado, campo de código em 6 caixas, mensagens de erro claras, estado de carregamento); página inicial com apresentação do projeto.
- **Acessibilidade:** contraste WCAG 2.2 AA, navegação por teclado, foco visível, `label` em todo campo, mensagens com `aria-live`; textos em português.
- **Aceite:** Lighthouse ≥ 90 em acessibilidade e boas práticas nas telas de login e MFA; nenhuma regressão de segurança (cabeçalhos, MFA, RLS).
- **Evidência:** prints antes e depois no README.

### I1 — Cadastro de fornecedores e tiering
- **Entrega:** lista, cadastro e edição de fornecedores sintéticos; formulário de tiering (SPEC 5.1) que calcula o tier e a data da próxima reavaliação; histórico de mudanças do fornecedor lido do `audit_log`.
- **Aceite:** o tier é calculado no banco (função SQL), não no navegador; mudar o tier gera linha de auditoria com antes e depois.
- **Evidência:** print do fornecedor com a linha do tempo de auditoria.

### I2 — Catálogo de controles e questionário
- **Entrega:** tabelas `controls`, `questions`, `assessments` e `answers`; seed com aproximadamente 30 perguntas (ISO 27001 Anexo A + LGPD); questionário filtrado pelo tier.
- **Reprodutibilidade:** o catálogo é importado de um **CSV modelo** (`templates/controles.csv`). A empresa troca o CSV, sem mexer no código.
- **Aceite:** importar o CSV de novo não duplica as perguntas; o questionário de Tier 3 mostra só os domínios essenciais.

### I3 — Nota de risco (quantitativo)
- **Entrega:** nota por domínio, nota final e nível de risco residual (SPEC 5.2), incluindo as regras de bloqueio; mapa de calor por domínio.
- **Aceite:** o cálculo fica em função SQL com testes; os pesos vêm da tabela `controls`, editável só por admin.
- **Evidência:** 3 fornecedores sintéticos, um de cada tier, com notas diferentes e justificadas.

### I4 — Painel de KPIs e KRIs
- **Entrega:** página `/painel/indicadores` com os indicadores abaixo, filtros por tier e período, e exportação em CSV.
- **Aceite:** cada indicador tem definição, fórmula e fonte documentadas no código e no README; os números batem com uma consulta SQL de conferência.

| Tipo | Indicador | Fórmula | Meta de exemplo |
|---|---|---|---|
| KPI | Cobertura de avaliação | fornecedores Tier 1 e 2 com avaliação válida ÷ total Tier 1 e 2 | ≥ 95% |
| KPI | Reavaliações em dia | fornecedores com `next_review_at` ≥ hoje ÷ total | ≥ 90% |
| KPI | Tempo médio de avaliação | média de (`approved_at` − `started_at`) | ≤ 15 dias |
| KPI | Planos de ação no prazo | achados fechados até `due_date` ÷ achados fechados | ≥ 85% |
| KPI | Concordância humano × IA | revisões humanas que aceitaram o parecer da IA ÷ total | acompanhar (sem meta) |
| KRI | Fornecedores críticos ou altos | quantidade e % por nível de risco residual | tendência de queda |
| KRI | Críticos sem plano de ação | Tier 1 com risco crítico e sem achado aberto com dono | 0 |
| KRI | Achados vencidos | achados abertos com `due_date` < hoje, por severidade | 0 críticos |
| KRI | Dado sensível sem evidência forte | fornecedores com dado sensível cuja criptografia foi "só declara" ou pior | 0 |
| KRI | Transferência internacional sem base | fornecedores com transferência e sem mecanismo do art. 33 da LGPD | 0 |

### I5 — Evidências e IA embarcada (qualitativo)
- **Entrega:** upload de evidência sintética (bucket privado); botão "Analisar com IA" que classifica a evidência (comprova / só declara / insuficiente / contradiz) com justificativa; tela de revisão humana obrigatória.
- **Segurança:** chave do Gemini só no servidor; limite de chamadas por usuário (SPEC S6); defesa contra prompt injection (S7) com uma evidência sintética "maliciosa" no seed para demonstrar; o modelo e a versão do prompt ficam gravados em `ai_reviews`.
- **Aceite:** a IA nunca altera a nota sozinha; a divergência entre humano e IA alimenta o KPI de concordância.

### I6 — IA de apoio ao analista
- **Entrega:** (a) resumo executivo do fornecedor gerado por IA a partir das respostas e notas; (b) sugestão de plano de ação (achado, severidade, prazo) para cada controle fraco, que o analista edita antes de salvar.
- **Aceite:** todo texto gerado é marcado como "sugerido por IA" até ser aprovado por uma pessoa; aparece na trilha de auditoria.

### I7 — Plano de ação e reavaliação periódica
- **Entrega:** achados com dono, prazo e status; alerta no painel para reavaliações que vencem em 30 dias; novo ciclo de avaliação que copia as respostas anteriores para revisão.
- **Aceite:** os KRIs de achados vencidos e de reavaliações em dia mudam quando os dados mudam.

### I8 — Guia de reprodução ("use na sua empresa")
- **Entrega:** `docs/REPRODUZIR.md` com o passo a passo de fork → Supabase → Vercel → migrações → primeiro admin; modelos (`templates/`) de catálogo de controles, pesos e perguntas de tiering; checklist de segurança para produção (região `sa-east-1`, backups, plano pago, SSO, revisão jurídica da IA com dados reais, DPA com o provedor de IA).
- **Aceite:** uma pessoa sem o meu acompanhamento sobe uma cópia limpa seguindo só o guia (teste com uma conta nova).

### I9 — Demo pública e publicação
- **Entrega:** `/demo` só leitura com dados pré-processados (sem chamar a IA); README final com arquitetura, prints, decisões de segurança e o incidente 2026-12-05-01 como estudo de caso; repositório público com ruleset na branch main.
- **Aceite:** varredura de segredos no histórico antes de tornar o repositório público; demo funciona sem login.

## Ordem e dependências

`I0 → I1 → I2 → I3 → I4` é o caminho mínimo para ter indicadores de verdade. `I5` e `I6` podem começar depois de `I2`. `I8` e `I9` fecham a versão 1.0 pública.

## Riscos do roadmap

| Risco | Tratamento |
|---|---|
| Cota gratuita do Gemini insuficiente para a demo | Demo com análises pré-processadas; IA ao vivo só para usuários logados |
| Uso com dado real em empresa sem análise jurídica | O guia I8 exige DPA com o provedor de IA, região adequada e avaliação de impacto (RIPD) antes de usar com dados reais |
| Escopo crescer e travar a entrega | Cada incremento só começa quando o anterior está juntado no main |
| Design consumir tempo demais | I0 limitado a layout base, login e MFA; telas novas já nascem com os componentes |
