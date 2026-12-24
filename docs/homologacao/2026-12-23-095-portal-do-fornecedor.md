# Homologação da migração 095 (portal do fornecedor, UX-17i1)

PR 207 (merge em 23/12/2026). Feito por Tanilo na homologação, em 23/12/2026 (horário de Brasília). Só dados sintéticos.

| Passo | Resultado |
|---|---|
| Rodar a migração 095 no SQL Editor | Ok, "Success. No rows returned" (23h36) |
| Prova `supabase/tests/095_prova_staging.sql` | Ok, 3 linhas `true` (23h36); 44 correções conferidas |
| Início do portal sem pedido aberto, como Contato Teste | Ok (23h38): "Nada com você agora" e três itens em "Já enviado" |
| Achado manual sem ação | Ok (23h41): não aparece para o fornecedor |
| Ação criada para o fornecedor | Ok (23h42): pedido no topo da Início, na lista e no sino |
| Página da correção | Ok (23h42): etapas, motivo, histórico com "Equipe de risco", sem nome de pessoa |
| Envio de PDF (21 KB) | Ok (23h43): etapa Análise, arquivo listado, histórico com o nome do contato |

Achado, corrigido em seguida: a ficha do fornecedor mostrava "1 abertos".

Não testado: devolução pelo analista e nova evidência.
