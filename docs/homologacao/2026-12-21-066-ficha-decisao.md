# Homologação: ficha da decisão lida da foto (migração 066, fatia D1 2.3)

- **Data:** 21/12/2026 (teste de tela às 22h38 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos) e app de homologação na Vercel
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 136](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/136)
- **Resultado:** aprovada.

## 1. Migração

`supabase/migrations/20261222000066_ficha_decisao.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/066_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| decisão guarda nome e papel de quem decidiu e de quem aprovou | approved_by_name, decided_by_name, decided_by_role | true |
| decisão nova grava quem decidiu e os achados abertos na foto | true | true |
| aprovação grava o nome de quem aprovou | true | true |
| nomes gravados não mudam (trava da decisão) | true | true |
| ficha da decisão disponível para a equipe, não para anônimo | true | true |
| decisões anteriores à 066 (a ficha mostra o nome atual, marcado) | 16 | true |

## 3. Teste de tela

Entrada como administrador (membro da equipe; vê todos os fornecedores, mas não decide nem aprova). Caminho: **Cadastro de fornecedores › Épsilon Analytics Ltda › Perfil de risco › Ver a ficha da decisão**.

| O que conferir | Resultado |
|---|---|
| A ficha abre em página própria, com trilha de navegação até o perfil de risco | ok |
| Aviso "decisão anterior ao versionamento do modelo (migração 065)" | ok: a decisão é de 21/12, antes da 065 |
| Aviso de nome atual: "decisão anterior à migração 066, então o nome mostrado é o de hoje" | ok |
| Quadro Decisão: veredito (Aprovação condicional A, vigente), quem decidiu com "· nome atual", aprovação "não se aplica (seguiu o calculado)", validade até 22/12/2028 e justificativa | ok |
| Base da decisão (foto): nota 79, conceito C, segurança e privacidade, evidência 100% (mínimo 60%), cobertura 100% (mínimo 70%), tier 2, regra I3-v2.4 | ok |
| Domínio crítico abaixo do piso explica o veredito: Identidade e acesso com 38 (abaixo de 50), no máximo condicional A | ok |

## Achados

- Nenhum bloqueante.
- Detalhe de texto para a revisão de UX: o nome de quem decidiu aparece com dois parênteses seguidos, "Analista de TPRM (fictício) (Analista de risco)", porque o nome sintético já traz "(fictício)". Fica na lista da revisão completa de UX, antes da etapa 5.
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; estas tabelas transcrevem o resultado.
