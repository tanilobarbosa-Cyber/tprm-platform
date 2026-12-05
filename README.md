# TPRM Platform

Plataforma de gestão de risco de terceiros (Third-Party Risk Management), construída como projeto de portfólio de GRC.

> **Só dados sintéticos.** Nenhum fornecedor, documento ou dado real de empregador é usado neste repositório ou no app publicado.

## Status

Esqueleto inicial (hello world) para validar o deploy GitHub → Vercel. O escopo do MVP está no [`SPEC.md`](SPEC.md) e a ordem de entrega no [`ROADMAP.md`](ROADMAP.md).

## Stack

- Next.js (App Router) na Vercel (plano Hobby)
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
