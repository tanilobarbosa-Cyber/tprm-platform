# Homologação: pergunta de entrada e detalhe em texto (migração 061, fatia U2)

- **Data:** 21/12/2026 (21h03 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 130](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/130)
- **Resultado:** aprovada.

## 1. Migração

`supabase/migrations/20261221000061_pergunta_condicional.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/061_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| colunas de pergunta de entrada e detalhe (controle, item e resposta) | 6 | true |
| TP-PRI-03 com pergunta de entrada; TP-DAD-02 pede países | 2 | true |
| salvar do fornecedor com 8 parâmetros (a versão antiga saiu) | true | true |
| N/A só vale em bloqueio com entrada "Não" (gatilho na resposta e na entrada) | true | true |
| N/A da entrada só sai do bloqueio com parecer aceito (função fechada à API) | false | true |
| questionários já criados seguem com a versão antiga da 11 e da 32 | 1 | true (contagem) |

## Achados

- **1 questionário antigo** ainda tem a TP-PRI-03 sem pergunta de entrada. Esperado: a foto do questionário não muda; só os novos ganham a entrada.
- Depois desta homologação, a carga da demo achou uma falha da 061 (Tier 1 com Privacidade só na TP-PRI-03 caía em inconclusivo com entrada "Não"). Corrigida na 062.
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
