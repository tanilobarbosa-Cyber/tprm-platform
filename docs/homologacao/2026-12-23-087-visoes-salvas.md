# Homologação da migração 087 (UX-16b, visões salvas e ações em lote)

Data: 23/12/2026, 12h42 a 12h49 (horário de Brasília). Ambiente: homologação (https://tprm-platform-eta.vercel.app). Só dados sintéticos.
Quem testou: Tanilo, como Administrador, no SQL Editor e na tela.

| Passo | Resultado |
|---|---|
| Rodar a migração 087 no SQL Editor | Ok, "Success. No rows returned" (12h42) |
| Prova `supabase/tests/087_prova_staging.sql` | Ok, 5 linhas `true` (12h42): RLS forçada; a equipe só lê; salvar e apagar fechadas para anônimo; trilha e trava de visitante; nenhuma visão com filtro desconhecido |
| Filtro sem botão | Ok (12h43): escolher "Tier 1" filtrou na hora (`?tier=1`, 9 fornecedores, 4 críticos), com o foco no campo |
| Salvar esta visão | Ok (12h44): "Tier 1 de TI" salva, aba marcada, mensagem verde e "Apagar a visão" ao lado |
| Exportar da barra com 2 marcados | Ok (12h49): Aurora e Beta marcados; o CSV veio com o cabeçalho e as 2 linhas |

Achado (corrigido na UX-17a): no primeiro teste, Tanilo usou o "Exportar CSV" do topo, que exporta a lista inteira (26 linhas), achando que era o da barra. O botão da barra passou a dizer "Exportar os N marcados".

Não testado: "Enviar questionário" para vários fornecedores, porque os fornecedores da homologação estão sem contato ativo no portal. O caminho é o mesmo do envio para um fornecedor só (insert da avaliação e `send_assessment`). Testar quando houver um contato ativo.
