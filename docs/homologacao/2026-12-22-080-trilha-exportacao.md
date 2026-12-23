# Homologação da migração 080 e da UX-12, trilha legível e exportação (22/12/2026)

Ambiente: homologação (https://tprm-platform-eta.vercel.app e Supabase de homologação), dados sintéticos. Feito por Tanilo Barbosa entre 21h27 e 21h32 (horário de Brasília). Os prints e o CSV baixado ficam fora do repositório; abaixo, o que eles mostram.

| Passo | Resultado |
|---|---|
| Migração 080 no SQL Editor (21h27) | "Success. No rows returned". Ok |
| Prova `supabase/tests/080_prova_staging.sql` (21h28) | 4 linhas, todas `true` (RLS forçada, só inclusão, anônimo sem acesso à função, ninguém grava direto). Ok |
| Trilha como Analista de risco (21h29) | Só o aviso "visível apenas para administradores e auditores", sem dados e sem Exportar CSV; a trilha não aparece no menu. Ok (teste negativo) |
| Trilha como Administrador, clicar numa linha (21h31) | Painel com a frase, o registro, quem fez e o antes e depois ("Situação: Pendente para cancelada"). Ok |
| Exportar CSV (21h31) | Arquivo `trilha-2026-12-22.csv` baixado. A exportação aparece no topo da trilha: "Tanilo Barbosa, Administrador, Exportou a trilha (1000 linhas)". Ok |

## Achados (corrigidos na UX-12b)

1. **CSV cortado em 1.000 linhas sem aviso.** A tela mostrava 1.724 registros nos últimos 7 dias e o arquivo saiu com 1.000. A API do Supabase entrega no máximo 1.000 linhas por consulta. Para a trilha isso é grave: o auditor acharia que exportou tudo. Agora o CSV busca em lotes até 5 mil e só avisa o corte quando há mais linhas.
2. **Nome técnico de tabela** em algumas linhas ("scorecard_model_proposals", "evidence_receipt_keys"). Agora todas as 41 tabelas auditadas têm nome e assunto.
3. **Contato do fornecedor como "Pessoa fora da equipe / postgres".** Agora aparece o nome do contato, com o papel "Fornecedor"; o papel técnico do banco não aparece mais.
4. **Papel "Admin"** no painel da exportação. Agora "Administrador".

Conferido no CSV: a troca da chave do recibo de evidência (073) aparece na trilha só com a data da troca, sem a chave.

## Reteste da UX-12b (22/12/2026, 21h47 a 21h48)

Como Administrador, com "Últimos 7 dias": a tela mostrava 1.725 registros. A primeira exportação saiu com **1.725 linhas** e a segunda com 1.726, porque a primeira exportação também entrou na trilha. As duas aparecem no topo como "Tanilo Barbosa, Administrador, Exportou a trilha (N linhas)". O "Contato Teste" aparece com o papel "Fornecedor", sem o papel técnico do banco. Achados corrigidos.
