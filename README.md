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
