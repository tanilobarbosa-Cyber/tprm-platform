# Homologação: papel de auditor, só leitura, com a trilha (migração 064, fatia U19)

- **Data:** 21/12/2026 (22h11 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 134](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/134)
- **Resultado:** aprovada.

## 1. Migração

`supabase/migrations/20261222000064_papel_auditor.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/064_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| papel auditor aceito no cadastro de pessoas | true | true |
| trilha: leitura só de admin ou auditor (política nova, a antiga saiu) | audit_log_select_admin_auditor | true |
| auditor é membro (leitura) e segue exigindo MFA | true | true |
| trava de escrita barra o auditor | true | true |
| tabelas sem a trava de escrita (só access_log pode ficar de fora) | access_log | true |
| pessoas com papel auditor hoje | 0 | true |

## Achados

- Nenhum. Ainda não há usuário auditor na homologação. O teste de tela, com `auditor@example.com`, fica opcional, para quando for útil (liberar no cadastro, criar o usuário e rodar `demo_roles.sql`).
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
