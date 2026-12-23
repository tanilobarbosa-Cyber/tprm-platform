# Homologação da migração 088: Solicitações (UX-17b, 23/12/2026)

PR 183 (merge em 23/12/2026). Passos feitos por Tanilo na homologação, como Administrador (horário de Brasília). Só dados sintéticos.

| Hora | Passo | Resultado |
|---|---|---|
| 13h58 | Migração 088 no SQL Editor | Success |
| 13h59 | Prova `088_prova_staging.sql` | 4 linhas `true` |
| 14h00 | Solicitações, aba Para triar | Psi Cotações e Ômega Treinamentos; pedido aberto ao lado com Quem pediu e Dono de negócio (Gerente de RH, fictício) |
| 14h02 | Recusar a Ômega Treinamentos com motivo "Teste da 088: já temos contrato parecido" | Mensagem verde, aba Recusadas com o motivo |
| 14h02 | Consulta só leitura em `notifications` | 1 aviso `solicitacao_recusada` para Gerente de RH (fictício), título "Sua solicitação de Ômega Treinamentos Ltda foi recusada", corpo com o motivo, link para a aba Recusadas |

Psi Cotações continua em Para triar para o próximo teste. Durante o teste, Tanilo perguntou onde aparece quem pediu: no quadro da direita. A coluna na lista ficou oferecida, sem resposta ainda.
