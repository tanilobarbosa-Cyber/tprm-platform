# Roteiro de teste: integração entre sistemas e controles obrigatórios

Para as migrações 030 a 033 e o seed `demo_integracao_obrigatorios.sql`. Só dados sintéticos. Primeiro na **homologação**. Na **demo**, só depois do ok do Tanilo e do PR de `main` para `release`.

Tempo estimado: 20 minutos.

## Quem faz o quê

| Passo | Quem | Onde |
|---|---|---|
| 1 a 3 | Tanilo (dono do projeto Supabase) | Supabase da homologação › SQL Editor |
| 4 a 9 | Tanilo, entrando com cada usuário sintético | Site de homologação (Vercel `tprm-platform`) |
| 10 | Tanilo | Supabase da homologação › SQL Editor |
| 11 | Tanilo, depois do lançamento e com o PR `main` → `release` | Supabase da **demo**, mesmos passos 1 a 3 |

## Passo 1: migrações (homologação)

1. Abra o Supabase, escolha o projeto de **homologação** e clique em **SQL Editor** › **New query**.
2. No GitHub, abra `supabase/migrations/20261208000030_system_integration.sql`, clique em **Raw**, copie tudo, cole no editor e clique em **Run**. O esperado é *Success. No rows returned*.
3. Repita com `supabase/migrations/20261208000031_mandatory_controls.sql`.
4. Repita com `supabase/migrations/20261208000032_fix_org_settings_where.sql` e depois com `supabase/migrations/20261208000033_mandatory_message.sql` (mensagem da trava em linguagem de usuário) (correção: sem ela, aprovar um controle obrigatório pela tela dá "Não foi possível salvar.", porque o Supabase recusa UPDATE sem WHERE em chamadas pela API).

Se der erro, pare e me mande o texto do erro. As duas migrações são aditivas: o código antigo continua funcionando.

## Passo 2: conferir que nenhum tier mudou

Rode no SQL Editor:

```sql
select count(*) filter (where tier_provisional) as provisorios,
       count(*) filter (where integration_effective = 'nao_sei') as em_aberto,
       count(*) as total
from public.vendors;
```

O esperado é `provisorios = 0`, se todos os fornecedores já tinham "nível de acesso". Fornecedor sem tiering continua sem tier.

## Passo 3: carga da demo

1. Confirme que já rodaram antes: `supabase/library/biblioteca.sql`, `seed/demo_seed.sql`, `seed/demo_roles.sql` e `seed/demo_areas.sql`.
   - `demo_roles.sql` precisa dos usuários sintéticos `ciso@example.com`, `comite@example.com`, `dono.rh@example.com` e `dono.compras@example.com`, criados antes em **Authentication** › **Users** › **Add user** › **Create new user**, com **Auto Confirm User** marcado. Sem eles, a carga para logo no início com a mensagem "Faltam usuários sintéticos com papel: ...", e nada é gravado.
2. Rode `supabase/seed/demo_integracao_obrigatorios.sql` inteiro.
3. O esperado são duas mensagens (*NOTICE*): "Trava funcionando: Controle obrigatório não atendido: EMP-IAM-01..." e "Carga aplicada: ...".

Rodar de novo é recusado de propósito.

## Passo 4: biblioteca (entre como CISO, `ciso@example.com`)

1. Menu **Biblioteca** › seção **Controles obrigatórios da empresa**.
2. O esperado: 4 aprovados (EMP-IAM-01 SSO, TP-IAM-01 MFA administrativo, TP-DAD-02 local dos dados, TP-IAM-02 MFA para usuários) e 1 **proposto** (TP-IAM-04).
3. Na proposta TP-IAM-04 **não** aparece o botão Aprovar, porque foi o próprio CISO quem propôs (segregação de funções).
4. A caixa amarela **Lacunas** mostra a Eta Telecom com TP-IAM-02 "entra na próxima reavaliação" e a data dela (a Eta não é crítica; para fornecedor crítico o prazo é de até 90 dias).
5. Quem não é CISO nem comitê (admin, analista) não vê os botões Aprovar/Recusar.

## Passo 5: aprovar a proposta pendente (entre como comitê, `comite@example.com`)

1. **Biblioteca** › **Controles obrigatórios** › na linha TP-IAM-04, escreva uma justificativa e clique em **Aprovar**.
2. O esperado: a mensagem verde e TP-IAM-04 como "aprovado".

## Passo 6: integração entre sistemas (entre como admin ou analista)

Abra **Fornecedores** e confira os selos no topo da ficha:

| Fornecedor | Selo esperado |
|---|---|
| Iota CRM | "Integra com sistemas internos (essencial)" |
| Sigma Call Center | "Integração entre sistemas em aberto" e tier "· provisório" |
| Pi Benefícios | "Integração divergente: analista × fornecedor" |
| Tau Transportes | nenhum selo de integração |

Depois, em **Pi Benefícios** › **Editar**: aparece a caixa amarela pedindo o motivo para manter o "não". Escreva um motivo e salve. O esperado é o selo de divergência continuar (o registro fica), mas o tier passar a usar o "não".

## Passo 7: avaliação aprovada com aceite (Eta Telecom)

1. **Fornecedores** › **Eta Telecom** › aba **Avaliações** › abra a avaliação ISO 27001.
2. O cartão **Controles obrigatórios da empresa** mostra EMP-IAM-01 como **Aceito formalmente** e TP-IAM-01 como **Atende**.
3. **Perfil de risco** mostra a decisão vigente. O registro de riscos tem o risco "Controle obrigatório não atendido: EMP-IAM-01" com aceite aprovado (dono do risco e comitê).

## Passo 8: eliminatório (Rô Marketing)

1. **Fornecedores** › **Rô Marketing** › **Avaliações** › avaliação ISO 27001.
2. O esperado: TP-IAM-01 como **Não atende** e o texto "Só aprova com correção pelo fornecedor (ou veredito vetado)".
3. Em **Perfil de risco**, o veredito calculado (Aprovado, pela nota) aparece riscado, ao lado de **"Bloqueado: controle obrigatório"** e de uma caixa vermelha com o TP-IAM-01. A nota alta não esconde o controle que falta.
4. Ainda no **Perfil de risco**, escolha **Aprovado**, escreva uma justificativa e registre. O esperado é ser **recusado**, com a mensagem "Controle obrigatório não atendido: MFA para acesso administrativo (TP-IAM-01) não atendido. Por ser eliminatório, só aprova depois da correção pelo fornecedor...".

## Passo 9: concluir com integração em aberto (opcional)

1. Crie uma avaliação para o **Sigma Call Center**, envie, e, como fornecedor de teste, responda (ou use uma avaliação já respondida).
2. Em **Revisão**, não aparece o botão "Concluir". Aparece a caixa "Concluir mesmo assim" pedindo o motivo.
3. Sem motivo, o envio não passa. Com motivo, a avaliação conclui.

## Passo 10: trilha de auditoria

```sql
select actor_role, action, entity, count(*) as qtd, max(at) as ultima
from public.audit_log
where entity in ('mandatory_controls','org_settings','vendors','vendor_risks','risk_acceptances','acceptance_approvals','vendor_decisions')
  and at > now() - interval '6 hours'
group by actor_role, action, entity
order by ultima desc;
```

O esperado: `ciso` com INSERT em `mandatory_controls` (propostas), `committee` com UPDATE em `mandatory_controls` (aprovações, inclusive a sua do TP-IAM-04), aceite e decisão da Eta, e `postgres` para o que foi rodado no SQL Editor. Ação pelo SQL Editor aparece como `postgres`, sem a pessoa; a carga da demo assume os usuários sintéticos. A tentativa recusada pela trava não aparece (a transação é desfeita). Limitações registradas no SPEC, seção 7.

## Passo 11: demo (só com ok)

Depois do lançamento e do ok do Tanilo: merge do PR `main` → `release`, e então os passos 1 a 3 no Supabase **da demo**. Confira o passo 2 antes do 3. Visitantes só leem: nenhuma escrita deles chega ao banco.

## Se algo der errado

- **Erro na migração:** nada foi aplicado pela metade, porque cada arquivo roda numa transação. Me mande a mensagem.
- **Erro no seed:** o bloco inteiro é desfeito. Me mande a mensagem.
- **Desfazer a carga da demo:** **Fornecedores** › "Limpar dados de demo" (admin). Os controles obrigatórios saem pela Biblioteca (CISO ou comitê › **Retirar**). O controle EMP-IAM-01 fica na biblioteca, mas pode ser desativado.
