# Homologação da UX-0b (avisos, componentes e axe)

**Data:** 22/12/2026, 11h38 (Brasília). **Quem conferiu:** Tanilo, como analista de TPRM (fictício). **PR:** 150 (merge `e7e288c`). Sem migração.

| Passo | Resultado |
|---|---|
| Job `acessibilidade` no GitHub | Verde no primeiro run (cerca de 4 minutos); 62 telas, 0 violações graves |
| Fornecedor Aurora Facilities Ltda (sintético) > Editar > Salvar sem mudar nada | Mensagem "Alterações salvas e registradas na trilha de auditoria." em verde (tom de sucesso), com ícone e `role="status"` |

**Achado de trilha no teste:** salvar sem mudar nada gravava uma linha em `audit_log` em que só o `updated_at` mudava, e a tela dizia que a alteração foi registrada. Tanilo escolheu (cartão) não gravar, direto no banco: migração 075 (UX-1a).

Print com Tanilo; não entra no repositório.
