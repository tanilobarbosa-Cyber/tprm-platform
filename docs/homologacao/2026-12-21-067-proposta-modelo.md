# Homologação: versão nova do modelo pelo fluxo (migração 067, fatia D1 2.4)

- **Data:** 21/12/2026 (22h55 a 23h02 em Brasília)
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos) e app de homologação na Vercel
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 137](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/137)
- **Resultado:** aprovada.

## 1. Migração

`supabase/migrations/20261223000067_proposta_versao_modelo.sql` rodada no SQL Editor: **Success. No rows returned.**

## 2. Prova (`supabase/tests/067_prova_staging.sql`)

| Item | Valor | ok |
|---|---|---|
| tabela de propostas com RLS forçado e só leitura pela API | true | true |
| proposta não muda nem some, vai para a trilha e visitante não grava | scorecard_model_proposals_audit, scorecard_model_proposals_guard, zz_block_visitor_writes | true |
| só uma proposta pendente por vez; quem propôs não decide | 1 | true |
| propor só pelo CISO e decidir só pelo comitê, com MFA | true | true |
| funções liberadas para a equipe, não para anônimo | true | true |
| o modelo em uso confere com a versão vigente (pronto para propor) | M-2026-01 | true |
| propostas gravadas até agora | 0 | true |

## 3. Teste de tela: proposta da M-2026-02

| Passo | Resultado |
|---|---|
| CISO (`ciso@example.com`) propõe Vulnerabilidades 10, Privacidade 14, Governança 5, Saída 3, IA 3 e Pessoas 3, com o motivo da análise de 16/12 | ok: aviso "Proposta de versão nova enviada ao comitê"; quadro "Proposta aguardando o comitê" com os 6 valores (hoje → proposto) e só o botão de cancelar para o CISO |
| Hash do modelo proposto | `978087ffc1dd…`, igual ao calculado no banco local com as mesmas mudanças sobre a M-2026-01 |
| Comitê (`comite@example.com`) aprova com parecer | ok: aviso "Versão nova aprovada e já em uso"; "Nenhuma proposta pendente"; conferência do modelo toda ✓; pesos em uso Privacidade 14, Vulnerabilidades 10, Governança 5 (Segurança 86, Privacidade 14) |

## Achados

- **Hora em UTC na tela do modelo:** a proposta das 23h00 aparecia como 02:00, porque a página é montada no servidor (UTC) sem fuso. Corrigido no PR da 2.5 (`timeZone: America/Sao_Paulo` nas datas da tela Modelo do scorecard). As outras telas com a mesma falta estão no item "datas sem fuso" da revisão de UX.
- A partir de agora a versão vigente na homologação é a M-2026-02; as 16 decisões antigas seguem "anteriores ao versionamento", e a decisão nova sai com a M-2026-02.
- O print fica fora do repositório porque mostra abas e favoritos do navegador pessoal; estas tabelas transcrevem o resultado.
