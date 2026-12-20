# Homologação: regra única de falha, N/A e parecer obrigatório (migração 053, etapa 1b C1.2)

- **Data:** 20/12/2026 (23h40 a 23h58 de 19/12 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 116](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/116)
- **Resultado:** regra aprovada; mensagem de erro da tela corrigida no PR desta homologação (veja Achados)

## 1. Migração

`supabase/migrations/20261220000053_regra_unica_falha.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Teste de tela

Avaliação de teste: Fornecedor Teste E2E LTDA (Tier 2), questionário de 33 perguntas, status enviado.

| # | Passo | Esperado | Obtido | ok |
|---|---|---|---|---|
| 1 | Admin gera novo link (4º link) | Link aparece uma vez; anterior para de valer | Como esperado | ok |
| 2 | Fornecedor abre o link (janela anônima) | Controle obrigatório sem a opção N/A, com a nota "não aceita N/A" | Pergunta 32 (transferência internacional) sem N/A e com a nota; as outras 32 com N/A | ok |
| 3 | Fornecedor responde 31 Não e 2 N/A (29 e 33) e envia | Envio aceito, status respondido | 33/33, "Questionário enviado" | ok |
| 4 | Admin inicia a revisão e clica em Concluir sem pareceres | Concluir recusado por faltar 2 pareceres (Tier 2: todo N/A precisa de parecer) | Recusado, mas a tela mostrou só "Não foi possível salvar." | parcial |

## Achados

- **Mensagem genérica (corrigido):** as mensagens novas das migrações 051 a 054 não estavam na lista de `friendlyDbError`, então a tela escondia o motivo ("Faltam 2 parecer(es)…"). Corrigido, com o teste `tests/db-messages.test.mjs`, que falha se uma migração nova levantar mensagem fora da lista.
- **Texto desatualizado (corrigido):** o quadro Revisão dizia que só Sim/Parcial recebem parecer e contava "0 de 0". Agora conta Sim, Parcial e N/A e explica quando o parecer é obrigatório.
- **Pergunta condicional em controle obrigatório (aberto):** a 32 começa com "Se houver transferência…". Sem N/A, quem não transfere dados não tem resposta certa. Proposta: reescrever a pergunta (fatia própria, com aprovação).
- **Link sem login (decisão pendente):** pelo link o fornecedor responde sem identidade verificada; a trilha registra "o link", não a pessoa. Recomendação: o link leva ao login por código no e-mail (padrão de mercado). Aguarda decisão do Tanilo.
- Passo 4 será repetido depois do deploy desta correção, junto com os pareceres "N/A aceito" e "N/A recusado".
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
