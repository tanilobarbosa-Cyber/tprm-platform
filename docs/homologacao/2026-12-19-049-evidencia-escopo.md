# Homologação: escopo de leitura das evidências (migração 049, etapa 1.1)

- **Data:** 19/12/2026
- **Ambiente:** staging (projeto Supabase `tprm-platform`, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa
- **Mudança:** [PR 110](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/110), `can_read_evidence()` com `can_see_vendor()`
- **Resultado:** aprovado

## 1. Teste pela tela

Logado como `dono.rh` (dono de risco de RH e Marketing), a URL de um fornecedor de outra área (Delta Pagamentos) respondeu **404**.

## 2. Prova no banco

Consulta: [`supabase/tests/049_prova_staging.sql`](../../supabase/tests/049_prova_staging.sql), rodada no SQL Editor simulando o login do `dono.rh`.

| Fornecedor | Área | Arquivo | Pode ler | Esperado |
|---|---|---|---|---|
| Rô Marketing S.A. | RH | `r/d3b7e7b9-…/1b9d9bde-…` (encerramento de risco) | true | true |
| Fornecedor Teste E2E LTDA | Compras | `c2dce24a-…/.emptyFolderPlaceholder` | false | false |
| Fornecedor Teste E2E LTDA | Compras | `d48a36fe-…/.emptyFolderPlaceholder` | false | false |
| Teta Segurança Ltda | Financeiro | `r/1a3fa86f-…/4c72abcb-…` (encerramento de risco) | false | false |

## Observações

- A primeira versão da consulta testava os arquivos `r/` com `can_read_evidence()` e deu false para todos. Arquivo de encerramento de risco é lido por `can_read_risk_file()` (migração 046), como o app já faz. A consulta foi corrigida; a 049 não precisou de mudança.
- O staging não tem arquivo de ação nem de questionário. A parte que a 049 mudou (caminhos `<ação>/` e `q/`) fica provada pelo teste da tela e pelo teste SQL [`049_evidencia_escopo_test.sql`](../../supabase/tests/049_evidencia_escopo_test.sql), que cobre analista, dono de cada área, CISO, sessão sem MFA, contato do fornecedor e caminho inválido.
- `.emptyFolderPlaceholder` é o arquivo vazio que o painel do Supabase cria quando alguém cria uma pasta. Não é evidência.
- O print da execução fica fora do repositório porque mostra abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
