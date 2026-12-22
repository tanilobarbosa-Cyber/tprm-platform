# Homologação: questionário do fornecedor redesenhado (fatia U1, sem migração)

- **Data:** 21/12/2026 (19h23 a 19h30 em Brasília)
- **Ambiente:** staging (https://tprm-platform-eta.vercel.app, só dados sintéticos)
- **Quem executou:** Tanilo Barbosa, com o login de teste do fornecedor (Contato Teste, Fornecedor Teste E2E LTDA)
- **Mudança:** [PR 129](https://github.com/tanilobarbosa-Cyber/tprm-platform/pull/129)
- **Resultado:** aprovada (teste de tela). O envio não foi feito, para a avaliação de teste continuar aberta.

## Roteiro e resultado

| Passo | Esperado | Resultado |
|---|---|---|
| Login do fornecedor por código no e-mail | cai no portal com a avaliação em andamento | ok |
| Abrir o questionário | índice de seções com progresso ao lado | ok |
| Responder a pergunta de integração | "Salvo automaticamente às 19:26" sem botão de salvar | ok |
| Conferir o índice | Integração passa a 1/1 | ok |
| Abrir "Revisar e enviar" | lista do que falta e declaração com o nome do contato | ok ("Contato Teste") |

## Observações

- A primeira tentativa usou o e-mail do visitante, que não é contato de fornecedor e por isso não recebe código do portal. Comportamento correto: o código só vai para contato cadastrado.
- Os prints ficam fora do repositório porque mostram abas e favoritos do navegador pessoal; esta tabela transcreve o resultado.
