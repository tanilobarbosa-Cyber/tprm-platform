# Trilha de auditoria: o que guarda, por quanto tempo e com que minimização

Status: documentado em 09/12/2026 (NIST Privacy Framework 1.1 `CT.DM-P9`: registros de log definidos, documentados, implementados e revisados conforme a política, aplicando minimização). Este documento descreve a trilha **como ela é hoje** e aponta o que falta. Nada aqui muda o banco.

## 1. Os dois registros

| Registro | Criado em | O que guarda | Quem lê | Pode mudar? |
|---|---|---|---|---|
| `audit_log` | migração 001 | Uma linha por `INSERT`, `UPDATE` ou `DELETE` nas tabelas auditadas: quem (`actor_id`), papel (`actor_role`), ação, tabela, id do registro, **linha inteira antes e depois** (`before` e `after`, em JSON) e a hora | Só `admin` com MFA (RLS) | Não. Trigger recusa `UPDATE`, `DELETE` e `TRUNCATE`, até para o admin |
| `access_log` | migração 027 | Uma linha por sessão de **visitante** da demo (no máximo uma a cada 30 min): usuário, papel, hora | Só `admin` | Não. Trigger recusa `UPDATE` e `DELETE` |

A coluna `audit_log.ip_hash` existe desde a 001, mas **nenhuma rotina a preenche**: a trilha não guarda IP, nem em hash.

## 2. Tabelas auditadas (33 depois da migração 046; 29 conferidas no banco em 09/12/2026)

`acceptance_approvals`, `acceptance_opinions` (103, parecer do CISO; só por função, não muda), `action_disputes` (109, contestação do fornecedor e a resposta do analista; só por função), `action_proposals` (107, proposta do dono e a decisão do analista; só por função), `answer_evidence_files`, `assessments`, `business_areas`, `control_mappings`, `controls`, `decision_rule_reviews` (057, só INSERT pela função), `evidence_files`, `external_scans`, `finding_risks`, `vendor_veto_tasks` (101, tarefa do fornecedor vetado; só por função), `finding_events` e `finding_extension_requests` (098, reabertura com o encerramento anterior, exceção e pedido de prorrogação; só por função, e o histórico não muda), `findings` (060: exceção de CISO ou comitê em achado de bloqueio fica com autor e justificativa), `mandatory_controls`, `org_settings`, `processing_activities` (036), `processing_activity_vendors` (036), `profiles`, `ripd_screenings` (037), `questionnaires`, `risk_acceptance_letters`, `risk_acceptances`, `risk_appetite`, `risk_closure_files` (046, só INSERT; arquivo imutável), `risk_closure_requests` e `risk_closure_approvals` (097, pedido e assinaturas do encerramento; só por função, e a assinatura não muda), `risk_review_requests` (058, pedido de queda grande do risco; só pelas funções `review_risk` e `approve_risk_review`), `score_blockers`, `score_domains`, `score_grades`, `score_verdicts`, `signup_allowlist`, `vendor_action_links`, `vendor_contacts`, `vendor_decisions` (099: o motivo da assinatura, `approval_reasons`, e a recusa; 059: validade, papel de quem aprovou, volta ao comitê e vencimento também ficam na trilha), `vendor_requests`, `vendor_tier_requests` (100, pedido de queda de tier com o antes, o depois e a decisão do CISO; só por função), `vendor_risks`, `vendors`, `visitor_invites`.

`action_submissions` (108) não tem gatilho próprio: cada linha é cópia de uma mudança de `remediation_actions`, que já está na trilha, e só os gatilhos da ação gravam nela.

Fora dessa lista, `assessment_answers` tem gatilho próprio desde a 006 (`assessment_answers_audit`), que grava cada resposta do fornecedor com a identidade do portal. Desde a U1 (21/12/2026) o questionário salva sozinho, pergunta por pergunta: cada mudança de resposta e cada pausa de digitação de 1,2 s vira uma linha na trilha. O volume sobe, mas a trilha passa a mostrar a ordem real em que o fornecedor respondeu. Desde a U2 (migração 061) a linha guarda também a resposta da pergunta de entrada (`gate_answer`) e o detalhe em texto (`detail`): um N/A que nasceu de entrada "Não" fica distinguível de um N/A escolhido, e a justificativa automática diz qual pergunta o fechou.

**Migração 072 (22/12/2026):** a trilha de `scorecard_models` grava a versão e a de `indicator_targets` grava o código como `entity_id` (antes ficava vazio, porque essas tabelas não têm coluna `id`). `TRUNCATE` apaga linhas sem passar pelos gatilhos de linha, então nenhum papel da API tem esse privilégio, e as tabelas sensíveis (Privacidade, modelo do scorecard, parâmetros e `access_log`) recusam `TRUNCATE` até para o dono do banco, como já fazia a `audit_log`.

Consulta usada (rode no SQL Editor para conferir de novo):

```sql
select c.relname from pg_trigger t
join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid
where p.proname = 'audit_row_change' order by 1;
```

## 3. Dados pessoais que entram na trilha

Como a trilha copia a linha inteira, ela também copia os dados pessoais que estão nessas tabelas:

| Tabela | Dado pessoal copiado para `before`/`after` | Necessário para auditar? |
|---|---|---|
| `profiles` | nome de exibição, papel, área | Sim: quem tinha qual papel e quando |
| `vendor_contacts` | **nome e e-mail** do contato do fornecedor | Em parte: basta saber que o contato X foi ativado ou desativado |
| `vendors`, `assessments` | **e-mail de contato** (`contact_email`; na avaliação também o nome). Desde a 039 a tela só mostra a analista, admin e Encarregado; a trilha continua só para o admin | Em parte |
| `visitor_invites` | **e-mail** do convidado | Em parte |
| `processing_activities`, `processing_activity_vendors` (036) | Nenhum: descrevem a operação (categorias, finalidade), não o titular. Mas o conjunto é um mapa de onde estão os dados, então a trilha herda o sigilo do ROPA | Sim |
| `signup_allowlist` | **e-mail** liberado para cadastro | Em parte |
| `vendor_requests`, `vendor_risks`, `findings` etc. | nomes de donos só por id (`uuid`), textos livres escritos pelos usuários | Sim |

Hoje isso não é problema, porque **todos os dados são sintéticos** (`@example.com`). Com dado real, seria.

## 4. Retenção

- **Hoje não há prazo.** A trilha é append-only e nada a apaga, nem por rotina. No Supabase Free, o limite prático é o espaço do banco (500 MB).
- O `access_log` também não tem prazo.

## 5. O que falta (risco aceito RA-04, SPEC 7.4; correção no ROADMAP)

> **Enquanto o RA-04 estiver aberto, é proibido usar a plataforma com dado pessoal real.**

| Lacuna | Por que importa | Proposta |
|---|---|---|
| Sem prazo de retenção | A LGPD manda eliminar o dado pessoal quando acaba a finalidade (art. 15 e 16); o art. 16, I permite guardar para cumprir obrigação legal ou regulatória, mas o prazo precisa estar definido | Definir prazo por tipo de registro (ex.: 5 anos para decisões e aceites; 12 meses para `access_log`) e uma rotina de expurgo **auditada**, que só a migração pode rodar |
| E-mail de contato copiado inteiro | Minimização (art. 6º, III; `CT.DM-P9`) | No gatilho, gravar o e-mail como hash (SHA-256 com sal do projeto) nas tabelas `vendor_contacts`, `vendors`, `assessments`, `visitor_invites` e `signup_allowlist`; o id do registro já basta para rastrear |
| Trilha sem expurgo não atende pedido de eliminação | O titular pode pedir eliminação (art. 18, VI); a trilha append-only não deixa | Documentar a exceção do art. 16, I e, com o hash acima, a trilha deixa de guardar o dado em claro |
| `ip_hash` vazio | Sem IP não dá para investigar acesso indevido | Decidir se vale guardar (é dado pessoal); se sim, hash com sal e o mesmo prazo de retenção |

Limitações já aceitas e fora deste documento: ação pelo SQL Editor aparece como `postgres` e tentativa recusada não fica na trilha (risco aceito RA-03, `SPEC.md` seção 7.3).
