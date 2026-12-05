# TPRM Platform

Plataforma de gestão de risco de terceiros (Third-Party Risk Management), construída como projeto de portfólio de GRC.

> **Só dados sintéticos.** Nenhum fornecedor, documento ou dado real de empregador é usado neste repositório ou no app publicado.

## Status

v0.2: login com MFA obrigatório, design system e painel inicial (incremento I0). O escopo do MVP está no [`SPEC.md`](SPEC.md) e a ordem de entrega no [`ROADMAP.md`](ROADMAP.md).

## Telas

| Antes | Depois |
|---|---|
| ![Login antes](docs/screenshots/antes-login.png) | ![Login depois](docs/screenshots/depois-login.png) |

| Cadastro do MFA | Verificação (modo escuro) | Painel |
|---|---|---|
| ![MFA](docs/screenshots/depois-mfa-cadastro.png) | ![MFA escuro](docs/screenshots/depois-mfa-verificacao-escuro.png) | ![Painel](docs/screenshots/depois-painel.png) |

Prints gerados com dados sintéticos (QR code de demonstração, usuário "Admin Sintético").

### I1: fornecedores, tiering, críticos e registro de riscos

| Lista de fornecedores | Detalhe com matriz 5×5 |
|---|---|
| ![Fornecedores](docs/screenshots/i1-fornecedores.png) | ![Detalhe](docs/screenshots/i1-fornecedor-detalhe.png) |

- **Tier calculado no banco** (trigger), nunca no navegador; próxima reavaliação por tier.
- **Fornecedor crítico** separado do tier: o sistema sugere, uma pessoa confirma com justificativa (quem e quando ficam gravados).
- **Registro de riscos** com probabilidade × impacto inerente e residual (o residual nunca passa o inerente).
- **Aceite de risco com segregação de funções**: quem registrou o risco ou pediu o aceite não decide; validade de no máximo 12 meses; só o aceite aprovado muda o risco para "aceito". Regras no banco, testadas.
- **Dados de demonstração** em `supabase/seed/demo_seed.sql`: 25 fornecedores fictícios, e-mails só em `@example.com` (o banco recusa outro domínio em dados demo), botão de limpeza só para admin.

### Matriz de alçada para aceite de risco

| Fila do aprovador | Aceite com dois níveis |
|---|---|
| ![Aprovações](docs/screenshots/i1b-aprovacoes.png) | ![Alçada](docs/screenshots/i1b-aceite-alcada.png) |

| Risco residual | Quem aprova | Validade máxima |
|---|---|---|
| Baixo / moderado (1–9) | Dono do risco | 12 meses |
| Alto (10–16) | Dono do risco + CISO | 6 meses |
| Crítico (20–25) ou fornecedor crítico | Dono do risco + comitê/diretoria | 3 meses |

O banco calcula os níveis exigidos, confere o papel e a propriedade do risco, impede que quem registrou ou pediu assine, impede a mesma pessoa em dois níveis, e grava cada assinatura (que não pode ser editada nem apagada) na trilha de auditoria.

## Stack

- Next.js (App Router) na Vercel (plano Hobby)
- Tailwind CSS + componentes no padrão shadcn/ui, ícones Lucide, fonte Geist; modo claro e escuro pelo sistema; acessibilidade WCAG 2.2 AA (Lighthouse 100)
- Supabase (Postgres, Auth, Storage) no plano Free
- API do Gemini (nível gratuito), com código preparado para trocar de modelo

## Segurança desde o início

- Segredos só em variáveis de ambiente da Vercel; `.env*` fica fora do Git (ver `.gitignore`), e `.env.example` lista só os nomes.
- Cabeçalhos de segurança HTTP aplicados em todas as rotas (`next.config.ts`).
- Push protection do GitHub ativo para barrar commits com chaves.
- Integrações com mínimo privilégio (Claude GitHub App limitado a este repositório).

## Rodar localmente

```bash
npm install
npm run dev
```
