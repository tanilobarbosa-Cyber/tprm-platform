# Homologação da UX-10, cadastro de fornecedor em etapas (22/12/2026)

Ambiente: homologação (https://tprm-platform-eta.vercel.app), dados sintéticos. Teste de tela feito por Tanilo Barbosa entre 20h14 e 20h15 (horário de Brasília), entrando como Comitê de risco e abrindo o Novo fornecedor pelo endereço. Os prints ficam fora do repositório; abaixo, o que eles mostram.

| Passo | Resultado |
|---|---|
| Etapa 1, nome parecido com um cadastro existente | Aviso "Já existe um parecido" com o link para o cadastro. Ok |
| Etapa 2, acesso lógico | A classificação ao lado mostrou Tier 1 com o motivo, antes da última resposta (piso da 052). Ok |
| F5 no meio do cadastro | O rascunho voltou com o que foi preenchido. Voltou na etapa 1 |

## Achados

1. **Novo e Editar fornecedor abriam para qualquer papel pelo endereço.** O botão só aparece para admin e analista, e o banco recusa gravar para os demais papéis (RLS de `vendors`), então nada foi gravado. Mesmo assim, a tela não deve abrir para quem não pode usá-la (mínimo privilégio). Corrigido na UX-11: quem não é admin ou analista volta para a lista de fornecedores (ou para a ficha, no Editar) com o aviso "Cadastrar e editar fornecedor é da equipe de TPRM".
2. **O rascunho voltava na etapa 1.** Corrigido na UX-11: o rascunho guarda a etapa e volta nela (a etapa Conferir volta para a 3, para a pessoa passar pelas respostas antes de conferir).

Conferido localmente na UX-11: o Comitê, ao abrir `/painel/fornecedores/novo`, cai na lista com o aviso.
