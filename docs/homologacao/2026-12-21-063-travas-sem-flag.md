# Homologação: travas sem flag de sessão (migração 063, fatia U16)

- **Data:** 21/12/2026 (21h52 a 21h53 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 133](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/133)
- **Resultado:** aprovada.

## 1. Migração

`supabase/migrations/20261222000063_travas_sem_flag_de_sessao.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/063_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| nenhuma função do app lê ou grava flag de sessão (app.* / tprm.*) | 0 | true |
| nenhuma trava libera por "sem usuário" (fora log_access, que nega) | 0 | true |
| API (anon e authenticated) não grava a marca de operação | false | true |
| flag antiga ligada por set_config não liga a marca | (desligada) | true |
| SQL Editor segue como caminho confiável | true | true |
| marcas que sobraram de transações terminadas | 0 | true |

## Achados

- Nenhum. O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
