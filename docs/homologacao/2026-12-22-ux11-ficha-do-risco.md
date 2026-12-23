# Homologação da UX-11, ficha do risco (22/12/2026)

Ambiente: homologação (https://tprm-platform-eta.vercel.app), dados sintéticos. Teste de tela feito por Tanilo Barbosa às 20h59 (horário de Brasília), como Analista de risco. O print fica fora do repositório; abaixo, o que ele mostra.

| Passo | Resultado |
|---|---|
| Registro de riscos, clicar no título "Chave de API estática sem rotação" (Ni Assinaturas Ltda.) | Abriu a ficha do risco. Ok |
| Matriz "Onde o risco está" | Antes dos controles 20, Hoje 15 (Alto), "Sem alvo" (o risco não tem alvo gravado). Ok |
| Quadro da resposta | Tratar, com a explicação, prazo 03/01/2027, limite aceito 9, "Acima do limite". Botões Ver plano de ação e Mudar resposta. Ok |
| Histórico | "Risco registrado" em 24/01/2026, com "Ver tudo". Ok |

## Achado

**Revisão vencida sem aviso.** A ficha dizia "Revisar até 24/07/2026", data que já tinha passado, sem destacar que a revisão periódica estava vencida. Isso é ponto de auditoria (risco sem revisão no prazo). Corrigido na UX-12: a ficha mostra "Revisão vencida desde 24/07/2026" em destaque. Também na UX-12, o "Ver tudo" do histórico abre a trilha só daquele risco, para admin e auditor.
