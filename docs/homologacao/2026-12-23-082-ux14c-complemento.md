# Homologação da migração 082 e da UX-14c (pedido de complemento na própria pergunta)

Data: 22/12/2026, 23h56, a 23/12/2026, 00h09 (horário de Brasília). Ambiente: homologação (https://tprm-platform-eta.vercel.app). Só dados sintéticos.
Quem testou: Tanilo, como Administrador (janela normal) e como Contato Teste do Fornecedor Teste E2E (janela anônima, login com código no e-mail).

| Passo | Resultado |
|---|---|
| Rodar a migração 082 no SQL Editor do Supabase | Ok, "Success. No rows returned" (23h56) |
| Prova `supabase/tests/082_prova_staging.sql` | Ok, 5 linhas `true` (23h56) |
| Administrador: "Pedir complemento" na pergunta 3, nota "Envie o relatório SOC 2 mais recente (teste sintético).", prazo como veio | Ok (00h03). Barra fixa com "1 pergunta marcada" e prazo 30/12/2026 preenchido; mensagem verde; avaliação "Em andamento" |
| Fornecedor: abrir o questionário | Ok (00h06). "Complementar 1 resposta", só a pergunta 3, com o quadro "O analista pediu" e o texto do pedido; "As outras 32 respostas" travadas |
| Fornecedor: mensagem para o analista e "Enviar complemento" | Ok (00h07). "Questionário enviado. Obrigado!" |
| Fornecedor: abrir o sino e recarregar | Ok (00h09). O número sumiu; o questionário voltou a "Enviado, aguardando análise" |
| Administrador: quadro "Pedidos de complemento" | Ok (00h09). "Pergunta 3 · Respondido", fechado às 00h07, com o pedido e a mensagem do fornecedor |

**Achados (corrigidos na UX-14d, migração 083):**

1. No Início do portal, com o complemento aberto, o questionário aparecia como "Em preenchimento" e o cartão "Devolvidas pelo analista" mostrava 0.
2. No modo só leitura, depois do envio, as perguntas resumidas ainda mostravam "Alterar resposta".

Observação: o campo de data aparece como mm/dd/aaaa no navegador do Tanilo porque o navegador está em inglês; o formato do campo segue o idioma do navegador.
