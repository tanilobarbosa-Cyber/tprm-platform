# Homologação da migração 084 (UX-15b, Avisos por e-mail e Aparência)

Data: 23/12/2026, 09h52 a 09h57 (horário de Brasília). Ambiente: homologação (https://tprm-platform-eta.vercel.app). Só dados sintéticos.
Quem testou: Tanilo, como Administrador, no SQL Editor do Supabase e na tela.

| Passo | Resultado |
|---|---|
| Rodar a migração 084 no SQL Editor | Ok, "Success. No rows returned" (09h52) |
| Prova `supabase/tests/084_prova_staging.sql` | Ok, 5 linhas `true` (09h53) |
| Minha conta › Avisos por e-mail: desmarcar "Pedidos de aprovação" e salvar | Ok, mensagem verde "Avisos por e-mail salvos. O sino continua mostrando todos os avisos." e a caixa ficou desmarcada (09h57) |
| Minha conta › Aparência | Ok, tema "Claro" aplicado na hora, com a mensagem "Tema "Claro" aplicado." (09h57) |

Observação: os pedidos de aprovação do Administrador ficaram sem e-mail depois do teste (o sino continua). Para voltar, é só marcar e salvar.
