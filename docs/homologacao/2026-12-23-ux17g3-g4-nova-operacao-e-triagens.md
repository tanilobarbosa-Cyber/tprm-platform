# Teste de tela da UX-17g3 e da UX-17g4: Nova operação e Triagens de RIPD (23/12/2026)

PRs 194 e 195 (merge em 23/12/2026, sem migração). Feito por Tanilo na homologação, como Encarregado (DPO), entre 19h35 e 19h37 (horário de Brasília). Só dados sintéticos.

| Conferido | Resultado |
|---|---|
| 1º teste (19h18, antes do PR 195) | Etapa 2 quebrada no Edge: as caixas de "Que dados são usados?" ficavam espremidas à direita. Corrigido no PR 195 |
| Etapa 2 (19h35) | Caixas embaixo do título, em duas colunas; com Colaboradores e Saúde, o quadro mostra "Tem dado sensível" e "Pode pedir RIPD"; rascunho salvo às 19h35 |
| Etapa 3 | Com dado sensível, a lista tem 8 bases: sem legítimo interesse, execução de contrato e proteção do crédito; com prevenção à fraude (art. 11 II g) |
| Etapa 4 | Só os 5 fornecedores com papel no tratamento classificado; "Os dados saem do Brasil" e medidas de segurança |
| Registro (19h38) | ROPA-008 "Plano odontológico (fictício)": mensagem verde, selo Dado sensível, próximo passo "Fazer a triagem de RIPD", Pi Benefícios Ltda em Terceiros (Operador, Tier 1), medidas de segurança gravadas |
| Triagens de RIPD | Para concluir (5), Alto risco (1), Todas (6); operações sem triagem com "Fazer triagem" e "Você" em Com quem |

Às 19h39, depois do registro, a lista mostrou Para concluir (6) e Todas (7), com a ROPA-008 em "Triagem não iniciada".

Achado: a ficha de uma operação recém-criada mostra "Próxima revisão: Agora" e "Nunca revisada". Conferir a regra da revisão anual (PRIV-07) antes de mudar.

Também em 23/12, como Administrador: a Nova operação mostrou o aviso de papel (só o Analista e o Encarregado registram); o texto ganhou papel e link de volta no PR 195.

Resultado: aprovado.

## Teste de tela da UX-17g5: Triagem de RIPD (PR 196, 23/12/2026)

Feito por Tanilo na homologação, como Encarregado (DPO), entre 19h47 e 19h49 (horário de Brasília).

| Conferido | Resultado |
|---|---|
| Nova triagem na ficha da ROPA-008 | "Dado sensível, ou de criança, adolescente ou idoso" já vem marcado (a operação tem saúde); sem justificativa, o navegador avisa "Preencha este campo." em português (ValidacaoPt da UX-17e) |
| Abrir triagem | RIPD-002 aberta como rascunho; título = nome da operação; link "Abrir a operação ROPA-008" |
| Prévia na hora | Com Larga escala: "Alto risco" e "Um risco de privacidade é aberto no registro"; sem Larga escala: "Não é alto risco", "Falta um critério geral" e "Nenhum risco é aberto"; volta para "Alto risco" ao marcar de novo, sem salvar |
| Salvar rascunho | "Triagem salva e registrada na trilha."; resultado segue "Alto risco" |

A RIPD-002 ficou em rascunho (não concluída), para não abrir risco na homologação sem parecer.

Resultado: aprovado.
