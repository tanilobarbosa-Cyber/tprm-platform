# Homologação da UX-17e: Nota externa igual à página 16 (23/12/2026)

Sem migração (PR 186, merge em 23/12/2026). Teste de tela feito por Tanilo na homologação, como Administrador, entre 15h21 e 15h22 (horário de Brasília). Só dados sintéticos; o domínio usado foi `example.com`, reservado para exemplos (RFC 2606), que não pertence a nenhuma empresa.

| Passo | Resultado |
|---|---|
| Abrir a Nota externa da Épsilon Analytics, sem domínio | "Sem domínio cadastrado", "Nenhuma análise ainda" e "Analisar de novo" desligado |
| Cadastrar domínio `example.com` | "Domínio salvo e registrado na trilha de auditoria" |
| Analisar de novo | Nota 76, conceito C, "Primeira análise"; notas por categoria; 3 pontos em "O que pedir ao fornecedor", cada um com "Criar achado" |

Achados, corrigidos na UX-17f:
- O quadro "Cadastrar domínio" abria sozinho e cobria a mensagem da tela. Agora abre só com o clique.
- O botão não mostrava que a análise estava rodando, e o segundo clique caiu no limite de 10 minutos ("Aguarde 10 minutos entre duas análises do mesmo fornecedor"). O limite funcionou. Agora o botão mostra "Analisando..." e fica travado, e nenhum formulário do painel aceita envio duplo.
