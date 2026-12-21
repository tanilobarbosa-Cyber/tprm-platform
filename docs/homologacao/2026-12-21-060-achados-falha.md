# Homologação: achado para toda falha de controle (migração 060, etapa 1b C2.3)

- **Data:** 21/12/2026 (19h06 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 127](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/127)
- **Resultado:** aprovada. Com ela a Fase 2 (C2.1, C2.2 e C2.3) fica homologada.

## 1. Migração

`supabase/migrations/20261221000060_achados_falha_controle.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/060_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| achado guarda parecer de origem e marca de bloqueio (colunas) | 2 | true |
| marca e parecer de origem sem UPDATE pela API | false | true |
| limite de rebaixar e descartar (gatilho) e exceção pela função | 1 | true |
| regra de achado v2 (insuficiente, contradiz e N/A recusado) | true / true | true |
| achados de regra marcados como bloqueio | 0 | true (contagem) |
| avaliações concluídas com falha de controle sem achado (anteriores à 060) | 0 | true (contagem) |

## Achados

- **Nenhum achado de regra marcado como bloqueio** na homologação: nenhum achado aberto vinha de controle de bloqueio ativo. A marca passa a valer nos próximos achados gerados.
- **Nenhuma avaliação concluída ficou com falha sem achado**, então não há reavaliação a pedir por causa da regra v2.
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
