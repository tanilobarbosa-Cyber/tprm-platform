# RBAC: papéis e matriz papel × ação

**Status:** rascunho para aprovação (09/12/2026). É o passo 1 da sequência do módulo de Privacidade (ROADMAP, I2b): a matriz vem antes do ROPA e do RIPD, para que eles já nasçam com acesso fechado por padrão.

**Como foi feito:** o "hoje" foi lido das políticas RLS (`pg_policies`), das funções `security definer` e das telas (`app/painel`), numa base local com as migrações 001 a 034. Nada aqui foi inventado a partir da interface: quando tela e banco divergem, vale o banco.

## 1. Princípios

1. **O banco é a fonte da verdade.** Toda permissão é aplicada por RLS ou por uma função `security definer` que confere o papel. A interface só esconde o que o banco recusaria; esconder não é controle. Desde a UX-1b, o teste de papel na tela (`scripts/a11y/papeis.mjs`, job `acessibilidade`) prova em todo PR que visitante e auditor não veem botão de gravar.
2. **Mínimo privilégio e negado por padrão.** Tabela nova nasce sem política de leitura ampla. Abrir é uma decisão registrada nesta matriz.
3. **MFA em tudo.** `is_member()`, `is_staff()` e `is_admin()` exigem sessão `aal2`.
4. **Segregação de funções.** Quem registra um risco ou pede o aceite não assina o aceite. O admin é papel **técnico**: configura a plataforma, mas não propõe apetite nem decide risco de negócio.
5. **Tudo o que grava deixa trilha** (`audit_log`, append-only).
6. **Coluna nova é decisão de acesso.** Em tabela com leitura coluna a coluna (hoje `vendors` e `assessments`, desde a 039), coluna nova nasce **sem leitura** e só abre com decisão registrada. Regra e checklist na seção 7.

## 2. Papéis

| Papel | Nome na tela | Para quê |
|---|---|---|
| `admin` | Administrador | Configuração técnica: pessoas, áreas, setor, controles próprios, visitantes. Não muda a régua da nota nem decide risco (migração 051) |
| `analyst` | Analista de GRC | Opera o TPRM: cadastro, tiering, questionários, revisão, achados, riscos |
| `risk_owner` | Dono do risco | Gestor de negócio dono do fornecedor; assina o aceite dos riscos dele |
| `ciso` | CISO | Assina aceites no nível CISO, propõe apetite, decide controles obrigatórios, propõe versão nova do modelo do scorecard (067) |
| `committee` | Comitê / diretoria | Último nível de aceite, aprova o apetite, decisões de fornecedor e a versão nova do modelo do scorecard (067) |
| `dpo` | Encarregado (DPO) | Define o papel do fornecedor no tratamento (035) e cria e edita o ROPA com o analista (036). Vai ser o dono do RIPD (seção 4) |
| `visitante` | Visitante | Só na demo, por convite com validade: lê tudo, não grava nada |
| `auditor` | Auditor (só leitura) | Auditoria interna ou externa, independente do programa (migração 064): lê o mesmo que o visitante, mais a trilha de auditoria, sempre com MFA; não grava, não decide, não aprova |
| contato do fornecedor | (portal) | Fora do painel: vê e responde só o que é da própria empresa, por código no e-mail |

## 3. Matriz de hoje

Legenda: **✅** permitido · **—** negado · **👤** só o que é seu · **D** só na demo (dado sintético).
Coluna "Onde" diz o que aplica a regra no banco.

### 3.1 Leitura

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor | Onde |
|---|---|---|---|---|---|---|---|---|---|
| Fornecedores e o que vem com eles: avaliações, respostas, evidências, nota externa, achados, ações, decisões | ✅ | ✅ | 👤 área | ✅ | ✅ | ✅ | D | 👤 | RLS `can_see_vendor()` (migração 040); portal por funções `vendor_*` |
| Riscos, aceites, assinaturas e cartas de aceite | ✅ | ✅ | 👤 dono ou área | ✅ | ✅ | ✅ | D | — | RLS `can_see_risk()` e `can_see_acceptance()` (migração 040) |
| Biblioteca, questionários genéricos, apetite, áreas | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | D | — | RLS `is_member()` |
| Questionário de um fornecedor (itens e cobertura), nota calculada, controles obrigatórios e lacunas | ✅ | ✅ | 👤 área | ✅ | ✅ | ✅ | D | — | RLS e funções `vendor_scorecard`, `mandatory_status`, `mandatory_gaps`, `questionnaire_coverage` com `can_see_vendor()` (migração 050) |
| Modelo do scorecard (pesos, faixas, bloqueios) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | D | — | RLS `is_member()` (018); tela só de leitura em Configurações › Modelo do scorecard, no menu de `CONFIG_MENU_ROLES` |
| Contatos do portal do fornecedor (nome e e-mail) | ✅ | ✅ | — | — | — | ✅ | — | — | RLS `can_read_vendor_contacts()` (migração 038; antes era `is_member()`) |
| Contato da avaliação e e-mail de contato do cadastro | ✅ | ✅ | — | — | — | ✅ | — | — | Privilégio de coluna + `assessment_contacts()` e `vendor_contact_email()` (migração 039) |
| Solicitações de contratação | ✅ | ✅ | 👤 | 👤 | 👤 | 👤 | D | — | RLS: equipe vê todas; os demais, só as próprias |
| Evidências (arquivos) | ✅ | ✅ | 👤 área | ✅ | ✅ | ✅ | D | 👤 | `can_read_evidence()` com `can_see_vendor()` (migração 049) |
| Lista de pessoas | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | 👤 | — | `list_members()`; visitantes só o admin vê |
| Trilha de auditoria | ✅ | — | — | — | — | — | — | — | RLS: admin ou auditor, com MFA (migração 064) |
| Log de acesso | ✅ | — | — | — | — | — | — | — | RLS `is_admin()` |
| Visitantes e lista de cadastro liberado | ✅ | — | — | — | — | — | — | — | RLS `is_admin()` |
| Liberar app autenticador novo (quem perdeu o celular) | ✅ | — | — | — | — | — | — | — | `reset_member_mfa()`: admin com MFA, nunca para si, motivo; `mfa_resets` + trilha (migração 085). Admin e auditor leem as liberações |
| Pedir ajuda no acesso | 👤 | 👤 | 👤 | 👤 | 👤 | 👤 | — | — | `request_access_help()`: só a própria pessoa, sem MFA, só avisa os administradores (migração 085) |

### 3.2 Escrita

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor | Onde |
|---|---|---|---|---|---|---|---|---|---|
| Pedir contratação | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — | — | RLS `is_member()`; visitante barrado por gatilho |
| Triar solicitação | — | ✅ | — | — | — | — | — | — | `start_vendor_assessment` e gatilho `vendor_requests_guard` (102): só analista com MFA, nunca quem fez o pedido |
| Saber se já existe fornecedor com o mesmo nome | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — | — | `vendor_name_exists` (102): responde só sim ou não, com MFA |
| Cadastrar, editar e classificar fornecedor | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` |
| Pedir queda de tier (as respostas novas só valem se aprovadas) | ✅ | ✅ | — | — | — | — | — | — | `request_tier_drop` (100), com motivo; quem pediu pode cancelar (`cancel_tier_drop`) |
| Aprovar ou recusar queda de tier | — | — | — | ✅ | — | — | — | — | `decide_tier_drop` (100): MFA, nunca quem pediu, recusa com motivo |
| Tirar a marca de fornecedor crítico | — | — | — | — | ✅ | — | — | — | `uncheck_vendor_critical` (059; só o comitê desde a 100): MFA e justificativa |
| Registrar o que foi feito com o fornecedor vetado | se dono de negócio | se dono de negócio, ou sem dono ativo | se dono de negócio | se dono de negócio | se dono de negócio | se dono de negócio | — | — | `close_veto_task` (101): MFA, descrição de 20 caracteres; a tarefa nasce e é cancelada só pelo banco |
| Excluir fornecedor | ✅ | — | — | — | — | — | — | — | RLS `is_admin()` |
| Definir o papel do fornecedor no tratamento | ✅ | ✅ | — | — | — | ✅ | — | — | `set_vendor_privacy_role` (migração 035); o Encarregado não ganha UPDATE em `vendors` |
| Dar acesso ao portal (contatos) | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` |
| Montar questionário e enviar avaliação | ✅ | ✅ | — | — | — | — | — | — | `create_questionnaire`, `send_assessment` |
| Responder questionário e enviar evidência | — | — | — | — | — | — | — | 👤 | `vendor_assessment_*`, `can_upload_evidence()` |
| Revisar respostas, abrir achado, risco e plano de ação | ✅ | ✅ | — | — | — | — | — | — | `review_*`, RLS `is_staff()` |
| Criar ação em risco sem fornecedor (106) | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` e `remediation_actions_guard`: só ação interna, com dono; o portal nunca vê. Leitura por `can_see_risk()` |
| Propor ação para o risco (107) | se dono | se dono | 👤 | se dono | se dono | se dono | — | — | `propose_action`: só o dono **deste** risco, com MFA, prazo e motivo |
| Propor outro prazo para a ação (107) | se responsável | se responsável | 👤 | se responsável | se responsável | se responsável | — | — | `propose_action_due`: só o responsável pela ação; condição de aceite ou parecer não muda de prazo |
| Decidir proposta de ação ou de prazo (107) | — | ✅ | — | — | — | — | — | — | `decide_action_proposal`: MFA, nunca a própria proposta, recusa com motivo |
| Anexar arquivo em ação interna (107) | ✅ | ✅ | 👤 | 👤 | 👤 | 👤 | — | — | `can_upload_evidence()`: equipe ou responsável, ação aberta e fora do portal |
| Validar só a parte entregue (107) | ✅ | ✅ | — | — | — | — | — | — | `validate_action_partial`: checklist e parecer; nunca quem enviou nem o responsável |
| Validar correção sem arquivo (108) | ✅ | ✅ | — | — | — | — | — | — | `remediation_actions_validation_check`: só com o motivo escrito; nunca quem enviou nem o responsável |
| Ver as entregas anteriores da correção (108) | igual à ação | igual à ação | igual à ação | igual à ação | igual à ação | igual à ação | igual à ação | igual à ação | `action_submissions`: quem vê a ação vê as entregas; ninguém grava direto; o contato vê as da empresa dele pelo portal |
| Contestar uma correção (109) | — | — | — | — | — | — | — | ✅ | `vendor_action_dispute`: contato ativo da empresa, com motivo, só antes do envio; uma por vez |
| Responder à contestação (109) | — | ✅ | — | — | — | — | — | — | `decide_action_dispute`: MFA e resposta escrita; aceitar cancela a ação e deixa o achado aberto |
| Retirar um envio ainda não analisado (109) | — | — | — | — | — | — | — | ✅ | `vendor_action_withdraw`: contato ativo da empresa; o envio continua no histórico |
| Ver o resultado da avaliação no portal (109) | — | — | — | — | — | — | — | ✅ | `vendor_assessment_open` e `vendor_dashboard`: resultado e validade, sem nota, parecer nem exceção |
| Ver a data do último login do dono do risco (107) | ✅ | ✅ | — | ✅ | ✅ | ✅ | — | — | `risk_owner_access`: só a data, sem hora nem endereço |
| Reabrir achado, prorrogar pela primeira vez, registrar por que um achado grave não tem risco | ✅ | ✅ | — | — | — | — | — | — | `reopen_finding`, `extend_finding`, `waive_finding_risk` (098), com motivo |
| Decidir prorrogação do achado a partir da segunda | — | — | — | ✅ | — | — | — | — | `decide_finding_extension` (098): MFA, nunca quem pediu, recusa com motivo |
| Atualizar ação de correção | ✅ | ✅ | 👤 | 👤 | 👤 | 👤 | — | 👤 | RLS: equipe ou dono da ação; fornecedor pelo portal |
| Pedir aceite de risco | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` |
| Pedir encerramento de risco (motivo e prova: arquivo ou referência) | ✅ | ✅ | — | — | — | — | — | — | `close_vendor_risk` (041, arquivo na 046, pedido desde a 097); `UPDATE` direto para "encerrado" é recusado; arquivo só em `r/<risco>/` pela política `evidencias_insert_risk`, lido por quem vê o risco |
| Assinar encerramento de risco (mesma alçada do aceite) | — | — | 👤 | ✅ | ✅ | — | — | — | `decide_risk_closure` (097): dono **deste** risco, CISO no alto, comitê no crítico, fornecedor crítico ou acima do apetite; nunca quem registrou ou pediu |
| Encerrar fornecedor | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` + gatilho 041: ativo passa por "Em offboarding" e não pode haver risco aberto ou em tratamento |
| Assinar aceite, nível dono | — | — | 👤 | — | — | — | — | — | gatilho: só o dono **deste** risco |
| Assinar aceite, nível CISO / comitê | — | — | — | ✅ | ✅ | — | — | — | gatilho: papel do nível; quem pediu ou registrou não assina |
| Dar parecer no aceite de segurança acima do limite | — | — | — | ✅ | — | — | — | — | `give_acceptance_opinion` (103): MFA, uma vez, nunca quem pediu ou registrou; sem ele o comitê não aprova |
| Ver os outros riscos do fornecedor e o parecer do Encarregado ao decidir um aceite | ✅ | ✅ | 👤 | ✅ | ✅ | ✅ | D | — | `acceptance_context` (103): só quem vê o aceite; o parecer do Encarregado, só quem lê as triagens ou o dono **deste** risco |
| Registrar decisão do fornecedor | — | ✅ | — | — | — | — | — | — | `decide_vendor` (só analista desde a migração 051) |
| Assinar decisão do fornecedor (Tier 1, crítico, risco acima do limite ou veredito mais brando) | — | — | — | ✅ | ✅ | — | — | — | `approve_vendor_decision` (099): fornecedor crítico, hoje ou quando pediram (100), só o comitê; nunca quem decidiu; exceção com validade de até 12 meses |
| Ver o quadro da decisão (riscos, achados, contradições, recusas) | ✅ | ✅ | 👤 área | ✅ | ✅ | ✅ | D | — | `decision_context` (099): membro da equipe, com o escopo de fornecedor de quem lê; `anon` e contato de fornecedor não |
| Propor apetite de risco | — | — | — | ✅ | — | — | — | — | `propose_risk_appetite` |
| Aprovar apetite de risco | — | — | — | — | ✅ | — | — | — | `decide_risk_appetite` |
| Propor controle obrigatório | — | ✅ | — | ✅ | — | — | — | — | `propose_mandatory_control` |
| Decidir ou desativar controle obrigatório | — | — | — | ✅ | ✅ | — | — | — | `decide_mandatory_control` |
| Setor da empresa e controle próprio (que não seja bloqueio nem obrigatório) | ✅ | — | — | — | — | — | — | — | RLS `is_admin()`; `controls_guard` |
| Propor versão nova do modelo do scorecard (pesos dos domínios e faixas) | — | — | — | ✅ | — | — | — | — | `propose_scorecard_model` (migração 067), com MFA e motivo; cancelar só a própria proposta |
| Aprovar ou recusar versão nova do modelo do scorecard | — | — | — | — | ✅ | — | — | — | `decide_scorecard_model` (067), com MFA e parecer, nunca quem propôs |
| Registrar revisão do modelo do scorecard sem mudança | — | — | — | — | ✅ | — | — | — | `review_scorecard_model` (071), com MFA e parecer; só com o modelo em uso conferindo com a versão vigente e sem proposta pendente. Registro append-only em `scorecard_model_reviews` |
| Pesos, faixas, bloqueios, mínimo de evidência, SLA; peso e "ativo" de controle da biblioteca, de bloqueio ou de obrigatório | — | — | — | — | — | — | — | — | Ninguém direto pela API desde a migração 051; pesos dos domínios e faixas só pela versão nova do modelo (linhas acima, 067); desde a 070, também o valor do "Sim" sem evidência, o mínimo de evidência e a cobertura mínima; bloqueios e SLA ainda só por migração revisada em PR. Desde a migração 068 nem o dono do banco grava direto nas tabelas do modelo (gatilho `scorecard_model_lock`) |
| Áreas e pessoas, desligar pessoa | ✅ | — | — | — | — | — | — | — | `set_member_area`, `deactivate_member` |
| Trocar o gestor de uma área (dá visão da área) | ✅ | — | — | — | — | — | — | — | `set_area_manager` (migração 042), com motivo obrigatório; `UPDATE` direto é recusado e o RLS já era só admin |
| Convidar e renovar visitante | ✅ | — | — | — | — | — | — | — | `invite_visitor`, `extend_visitor` |
| Mudar o papel de alguém | SQL | — | — | — | — | — | — | — | Só pelo SQL Editor |

## 4. Matriz de Privacidade (ROPA e RIPD)

As bases legais aceitas e o porquê de cada regra estão em [`lgpd-bases-legais.md`](lgpd-bases-legais.md).

**Aplicado:** as linhas do ROPA valem no banco desde a migração 036 (RLS de `processing_activities` e `processing_activity_vendors`, funções `can_edit_ropa()` e `can_read_ropa_all()`), com o teste `supabase/tests/036_ropa_minimo_test.sql`. A 074 acrescenta `lia_ref` e `consent_evidence` à mesma linha: quem edita o ROPA edita as duas e quem lê o ROPA lê as duas (sem permissão nova). As linhas da triagem de RIPD valem no banco desde a migração 037 (RLS de `ripd_screenings`, funções `can_fill_ripd()`, `can_read_ripd_all()` e `conclude_ripd_screening()`), com o teste `supabase/tests/037_ripd_triagem_test.sql`, que prova a recusa para admin, CISO, comitê e dono de risco de outra área. A triagem guarda código, nome e área da operação, então CISO e comitê leem a triagem sem ler o ROPA.

O ROPA é um mapa de onde estão os dados pessoais e sensíveis. Por isso nasce **fechado**: só quem cuida da privacidade lê o inventário completo.

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor |
|---|---|---|---|---|---|---|---|---|
| Ver o ROPA completo | ✅ leitura | ✅ | — | — | — | ✅ | D | — |
| Ver as operações da própria área | ✅ | ✅ | 👤 | — | — | ✅ | D | — |
| Criar e editar operação de tratamento | — | ✅ | — | — | — | ✅ | — | — |
| Ligar operação a fornecedor (papel: operador, suboperador, controlador) | — | ✅ | — | — | — | ✅ | — | — |
| Retirar fornecedor da operação (encerramento com motivo, sem apagar; 037) | — | ✅ | — | — | — | ✅ | — | — |
| Revisar a operação, escrevendo o que foi conferido (105) | — | ✅ | — | — | — | ✅ | — | — |
| Encerrar a operação (motivo e destino dos dados) e reabrir (105) | — | ✅ | — | — | — | ✅ | — | — |
| Ver quantos riscos abertos a operação tem (`ropa_open_risks()`, 105) | ✅ | ✅ | 👤 | — | — | ✅ | D | — |
| Ver no fornecedor o risco das operações dele (`vendor_privacy_risks()`, 106): código da operação, nota e prazo, sem o nome | ✅ | ✅ | 👤 área | ✅ | ✅ | ✅ | D | — |
| Preencher a triagem de RIPD | — | ✅ | 👤 | — | — | ✅ | — | — |
| Concluir a triagem (parecer do Encarregado) | — | — | — | — | — | ✅ | — | — |
| Devolver a triagem com perguntas (104) | — | — | — | — | — | ✅ | — | — |
| Responder às perguntas do Encarregado (104) | — | ✅ | 👤 | — | — | ✅ (nunca as próprias) | — | — |
| Abrir risco de privacidade no registro de riscos | — | ✅ | — | — | — | ✅ (automático ao concluir triagem de alto risco) | — | — |
| Ver o RIPD | ✅ leitura | ✅ | 👤 | ✅ | ✅ | ✅ | D | — |
| Aceitar risco de privacidade | mesma alçada dos riscos de hoje (dono → CISO → comitê); o Encarregado dá parecer, não assina | | | | | | | |

**Indicadores de TPRM e do núcleo de Riscos (migração 045, seção 6 da proposta):**

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor |
|---|---|---|---|---|---|---|---|---|
| Ver os números (`tprm_risk_indicators()`) | ✅ | ✅ | 👤 | ✅ | ✅ | ✅ | D | — |
| Ver a lista de itens (`tprm_risk_indicator_detail()`) | ✅ | ✅ | 👤 | ✅ | ✅ | ✅ | D | — |
| Mudar meta (`set_indicator_target()`, com motivo) | ✅ | — | — | — | — | — | — | — |

Diferente da Privacidade, CISO e comitê leem a lista, porque já leem fornecedores e riscos. O dono de risco vê só os fornecedores e riscos que já vê (`can_see_vendor`, `can_see_risk`) e as áreas que gere (`in_my_areas`, no RISK-10). A lista mostra nome de fornecedor, título de risco e área; o dono aparece só como "sem dono" ou "inativo", nunca pelo nome. Teste: `supabase/tests/045_indicadores_tprm_riscos_test.sql`.

**Foto diária (`indicator_snapshots`, migração 047):** todos os membros leem, menos o dono de risco. A foto é da empresa inteira, e o dono de risco vê só o próprio escopo. Antes da 047, ele lia os totais da empresa direto pela API. Para a tendência dele existe a foto por área (048, abaixo). Teste: `supabase/tests/047_foto_indicadores_sem_dono_risco_test.sql`.

**Foto diária por área (`indicator_area_snapshots`, migração 048):**

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor |
|---|---|---|---|---|---|---|---|---|
| Ler a foto por área | ✅ | ✅ | 👤 (só as áreas dele) | ✅ | ✅ | ✅ | D | — |
| Gravar a foto por área | só pela rotina diária (110) ou pelas funções de indicadores, na primeira leitura do dia (visitante não grava) | | | | | | | — |
| Alterar ou apagar | — | — | — | — | — | — | — | — |

A tela soma as áreas do dono de risco dia a dia para montar a tendência dele. Perfil inativo ou sem MFA lê 0 linhas; `_risk_area_id` não é executável por ninguém da API. Teste: `supabase/tests/048_indicadores_foto_por_area_test.sql`.

**Indicadores de Privacidade (migração 043, decisão de Tanilo em 09/12/2026):**

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor |
|---|---|---|---|---|---|---|---|---|
| Ver os números (`privacy_indicators()`) | ✅ | ✅ | 👤 | ✅ | ✅ | ✅ | D | — |
| Ver a lista de itens (`privacy_indicator_detail()`) | ✅ | ✅ | 👤 | — | — | ✅ | D | — |
| Mudar meta (`set_indicator_target()`, com motivo) | ✅ | — | — | — | — | — | — | — |

CISO e comitê veem só números agregados: a lista revela onde estão os dados sensíveis, e eles não leem o ROPA. Regra reconfirmada por Tanilo em 16/12/2026; a tela mostra a eles uma faixa no grupo Privacidade explicando isso, em vez de esconder o grupo (o total serve para o reporte à diretoria). O dono de risco vê números e lista só das áreas que vê (`in_my_areas`, `can_see_vendor`, `can_see_risk`). Teste: `supabase/tests/043_indicadores_privacidade_test.sql`.

Na tela (`/painel/indicadores`), o link "Ver itens" e a lista em `/painel/indicadores/[code]` só aparecem para os papéis de `INDICATOR_DETAIL_READERS` (`lib/indicators/catalog.ts`); o teste `tests/rbac.test.mjs` compara essa lista com a da função SQL. A tela só esconde: quem barra é o banco. O CSV (`/painel/indicadores/csv`) exporta só os números, nunca a lista, e exige sessão com MFA.

Decisões de Tanilo (09/12/2026):
- **admin lê o ROPA completo, só leitura**, para dar suporte. Não cria nem edita operação de tratamento.
- **CISO não lê o ROPA completo:** vê o RIPD e os riscos de privacidade, que é o que ele decide.
- **Visitante na demo:** lê tudo, porque o dado é sintético. Na homologação o papel não tem uso.

**Auditor (migração 064, decisão de Tanilo em 21/12/2026, fatia U19):** nas tabelas desta matriz, a coluna do auditor é igual à do visitante (leitura ✅, escrita —), com duas diferenças: o auditor também lê a **trilha de auditoria**, na tela própria (`/painel/trilha`, filtros por o quê, ação, quem e período), e o papel vale fora da demo. O mesmo gatilho do visitante (`block_visitor_writes`) recusa toda escrita dele, inclusive nas 6 tabelas que ainda não tinham o gatilho (fotos e metas de indicadores, revisões de regra, arquivos de encerramento e pedidos de revisão de risco); só `access_log` fica de fora, porque registra a entrada de quem lê. Nenhuma função de ação aceita o papel. O log de acesso segue só do admin. Criação do auditor: pelo SQL Editor, como os outros papéis (`supabase/seed/demo_roles.sql`). Teste: `supabase/tests/regressao/r41_u19_auditor.sql`; a tela usa `lib/rbac.ts` (`AUDIT_LOG_READERS`), conferido em `tests/audit-trail.test.mjs`.

## 5. Pontos a corrigir

**Corrigido no passo 5:**
- **Contatos do portal (migração 038, 09/12/2026):** antes qualquer membro lia nome e e-mail. Agora só analista e admin (dão acesso ao portal) e Encarregado (canal com o operador em incidente e pedido de titular). O visitante fica de fora também na demo, porque um contato do portal pode ser o e-mail real de quem testa o login. Teste: `supabase/tests/038_rbac_contatos_test.sql`; a tela usa `lib/rbac.ts`, e `tests/rbac.test.mjs` falha se a lista da tela divergir da função do banco.
- **Contato da avaliação e e-mail do cadastro (migração 039, 09/12/2026):** `assessments.contact_name`, `assessments.contact_email` e `vendors.contact_email` eram lidos por qualquer membro. RLS filtra linha, não coluna, então a correção usa **privilégio de coluna**: `authenticated` lê `vendors` e `assessments` coluna a coluna, sem essas colunas (nem `assessments.token_hash`, que a tela não usa). Quem pode ler contato usa `assessment_contacts()` e `vendor_contact_email()`, que seguem `can_read_vendor_contacts()`. Efeito colateral a lembrar: `select("*")` nessas tabelas passa a falhar, e **coluna nova nasce sem leitura** até ganhar `grant select` (a lista da tela fica em `lib/vendors/columns.ts`). Teste: `supabase/tests/039_rbac_contato_avaliacao_test.sql`.

As diferenças entre esta matriz e o comportamento atual estão numa lista interna de pendências, fora do repositório, até serem corrigidas no passo 5 do I2b. Cada correção entra aqui como mudança na matriz, com o teste correspondente.

**Revisão de papéis, menu (09/12/2026):** no teste como dono de risco, o menu mostrava Biblioteca de controles, Modelos de questionário e Áreas e pessoas. O banco já recusava gravar (só admin ou analista), mas essas telas não fazem parte do trabalho dele. Agora saem do menu do dono de risco (`CONFIG_MENU_ROLES` em `lib/rbac.ts`); quem chega por link vê o aviso "Somente leitura". Um grupo do menu que fica sem itens para o papel some junto com o título (antes o dono de risco via o título CONFIGURAÇÃO vazio). CISO e comitê continuam com a Biblioteca, porque decidem controles obrigatórios. ROPA e Triagem de RIPD já mostram ao dono de risco só a própria área (036 e 037).

**Necessidade de conhecer do dono de risco (migração 040, decisão de Tanilo em 09/12/2026):** antes ele lia a carteira inteira (`is_member()` em 15 tabelas). Agora lê só os fornecedores da área dele (`vendors.area_id = my_area()`), aqueles de que é dono do negócio e aqueles em que é dono de algum risco, mais o que vem junto (avaliações, respostas, revisões, evidências, nota externa, achados, ações, decisões). Riscos: os que ele é dono e os dos fornecedores que ele vê; aceites, assinaturas e cartas seguem o risco. Os outros papéis não mudam: admin, analista, CISO, comitê e Encarregado decidem sobre a carteira inteira, e o visitante lê tudo na demo. O Registro de riscos (view `security_invoker`) segue sozinho. Mudar a pessoa de área muda o que ela vê na hora. Teste: `supabase/tests/040_escopo_dono_risco_test.sql`.

**Offboarding com risco aberto (migração 041, decisão de Tanilo em 09/12/2026, "bloquear até tratar"):** no teste da 040 um fornecedor estava encerrado com risco 16 em tratamento e vencido. Agora o banco recusa "Encerrado" enquanto houver risco aberto ou em tratamento; risco aceito com assinatura não bloqueia. Fornecedor ativo passa antes por "Em offboarding". Encerrar risco é ação nova, só de analista e admin, por função, com motivo e, em offboarding, a evidência (por exemplo, certificado de destruição dos dados); quem, quando, motivo e evidência ficam no risco e na trilha. Base: NIST CSF 2.0 GV.SC-10, ISO/IEC 27001:2022 A.5.19 a A.5.22, ISO/IEC 27036, LGPD art. 16. Teste: `supabase/tests/041_offboarding_bloqueio_test.sql`. **Migração 046 (testes de 16/12/2026):** a evidência pode ser o próprio arquivo (PDF, PNG ou JPG até 5 MB, com SHA-256, imutável, até 3 por risco), lido só por quem vê o risco; o motivo precisa de duas palavras diferentes ("TESTE TESTE" é recusado); e o gestor novo de uma área assume os fornecedores e riscos abertos sem dono dela, com o alerta "confirme ou troque". Teste: `supabase/tests/046_encerramento_evidencia_test.sql`.

**Arquivo de evidência com o escopo do dono de risco (migração 049, 19/12/2026, achado do PR 102):** a 040 restringiu as tabelas, mas o arquivo no bucket `evidencias` seguia `can_read_evidence()`, que liberava qualquer membro. Um dono de risco de outra área conseguia baixar a evidência de ação ou de questionário de um fornecedor que não vê, se soubesse o caminho (uuid aleatório: baixa probabilidade, mas falha de controle de acesso). Agora o arquivo segue o mesmo escopo da tabela: quem vê todos os fornecedores, quem vê o fornecedor (`can_see_vendor`) ou o dono interno da ação. O contato do fornecedor continua lendo só o próprio fornecedor e só ação visível a ele. Teste: `supabase/tests/049_evidencia_escopo_test.sql` (rodado até a 048, mostra o problema; com a 049, a recusa).

**Funções de leitura com o escopo do dono de risco (migração 050, 20/12/2026, achado U8 da revisão independente):** funções `security definer` leem as tabelas sem passar pelo RLS. Quatro delas só conferiam `is_member()`, então o dono de risco lia pela API a nota, os controles obrigatórios, as lacunas e a cobertura do questionário de um fornecedor fora das áreas dele, se soubesse o id. Agora todas exigem `can_see_vendor()`; fora do escopo, o scorecard responde nulo (como "não encontrado") e as listas vêm vazias. As tabelas `questionnaires` e `questionnaire_items` seguem a mesma regra para questionário de fornecedor; o genérico continua para qualquer membro. **Regra daqui para frente:** função `security definer` que recebe id de fornecedor, avaliação, questionário ou risco confere o escopo (`can_see_*`, `sees_all_vendors`) ou exige equipe/admin; o teste de catálogo `supabase/tests/regressao/r11_c02_catalogo_funcoes.sql` reprova no CI a função nova que esquecer. Teste do caso: `r10_c02_escopo_funcoes.sql`.

**Admin fora da régua de risco (migração 051, 20/12/2026, achados U5 e U13 da revisão independente):** o admin mudava sozinho, pela API, faixas de veredito e de conceito, pesos de domínio, bloqueios, mínimo de evidência e SLA, e desativava ou mudava o peso de controles da biblioteca. Desativar o TP-INC-02 tirava o bloqueio de todo questionário novo (caso K01). Também decidia o veredito do fornecedor. A trilha registrava, mas não impedia: quem administra o sistema não deve definir nem aplicar a régua (segregação de funções, ISO 27001 A.5.3). Agora ninguém muda o modelo pela API; até a D1 trazer o modelo versionado com aprovação, mudança só por migração revisada em PR. Controle próprio segue editável pelo admin, menos peso e "ativo" quando ele é bloqueio ou obrigatório. `decide_vendor` aceita só o analista; a tela de perfil de risco mostra o formulário só para ele e a Biblioteca mostra o SLA só para leitura. Teste: `supabase/tests/regressao/r12_c03_contencao_admin.sql`.

**Gestor com várias áreas (migração 042, decisão de Tanilo em 09/12/2026):** a visão do dono de risco é por área (grupo): vê a área em que está lotado e todas as áreas que gere (`business_areas.manager_id`), com ROPA e triagem de RIPD no mesmo escopo, e preenche triagem de RIPD nessas áreas. Dois gestores da mesma área: os dois ficam lotados nela e os dois veem. A responsabilidade continua única (Accountable, no RACI): um dono do negócio por fornecedor e um dono por risco; visão não muda quem assina aceite. Trocar o gestor muda o acesso na hora; quem continua dono do negócio de um fornecedor continua vendo esse fornecedor. Como o gestor passa a dar acesso, a troca ficou mais controlada: só admin, só pela função `set_area_manager`, com motivo obrigatório, guardado na área (`manager_change_reason`, `manager_changed_at`) e na trilha; desligar o gestor limpa a área com motivo automático. Delegação temporária com prazo fica no ROADMAP. Teste: `supabase/tests/042_gestor_multiarea_test.sql`.

**Pessoa desligada passava nas checagens de papel (migração 044, achado de 09/12/2026):** `app_role()` é nulo para quem está desligado, para visitante com acesso vencido e para quem não tem perfil. Em PL/pgSQL, `if not (has_mfa() and app_role() = 'x') then raise` com papel nulo vira `if not NULL`, e o IF não barra; o mesmo com `if not is_admin()`, `is_staff()` e `is_member()`, que também devolviam nulo. Uma pessoa desligada com a sessão MFA ainda válida chamava funções de escrita (prova: ex-comitê aprovou apetite; ex-admin chamou `purge_demo_data`). A RLS não era afetada, porque nulo nega. Correção: as funções auxiliares de papel devolvem false em vez de nulo, e as 9 funções que testam o papel direto no IF usam `coalesce(..., false)`. **Regra daqui para frente:** checagem de papel em PL/pgSQL usa `coalesce(..., false)` ou uma função auxiliar; nunca `if not (... app_role() ...)` cru. Teste: `supabase/tests/044_papel_nulo_nao_passa_test.sql`, que também prova que o comitê ativo continua aprovando.

**Revisão externa do código (migração 072, 22/12/2026):** mínimo privilégio nos papéis da API: `anon` e `authenticated` perdem `TRUNCATE`, `REFERENCES` e `TRIGGER` em todas as tabelas, também nas que forem criadas depois (privilégio padrão); as 3 tabelas de Privacidade passam a ter RLS forçado; `appetite_for` e `is_eligible_owner` saem do alcance da API; `decide_vendor` confere MFA e papel na entrada. Segregação de funções: baixar residual, inerente ou severidade em vários degraus pequenos não escapa mais do CISO ou comitê, porque a queda é medida contra a linha de base; e o peso e o "ativo" dos controles da biblioteca, de bloqueio e obrigatórios só mudam pela aprovação do comitê, também para o dono do banco. Teste: `supabase/tests/regressao/r49_50a_revisao_externa.sql`.

**Recibo da evidência (migração 073, 22/12/2026):** o registro de arquivo de evidência (portal do fornecedor, questionário e encerramento de risco) exige um recibo HMAC que só o servidor do app sabe gerar, com a chave em variável de ambiente (`EVIDENCE_RECEIPT_KEY`) e no esquema `private` do banco, fora da API. As versões antigas, sem recibo, saíram da API. A chave só é gerada pelo SQL Editor do projeto, e a troca fica na trilha sem o valor. Teste: `supabase/tests/regressao/r50_50a_recibo_evidencia.sql`.

## 6. Como vai ser testado

Um script SQL roda, para cada papel, cada ação da seção 3.2. Ação permitida tem de passar. Ação negada tem de falhar sem deixar resíduo nem linha na trilha. O teste B4 de `supabase/tests/034_privacy_pf11_dpo_test.sql` já faz isso para o Encarregado e serve de modelo.

## 7. Regra: coluna nova em tabela com leitura por coluna

**Tabelas sob a regra:** `vendors` e `assessments` (migração 039). Nelas o papel `authenticated` não tem `SELECT` da tabela inteira, só de uma lista de colunas. Toda tabela que entrar nesse modelo é acrescentada aqui.

**Por quê:** RLS filtra linha, não coluna. Para esconder dado pessoal de contato de quem não precisa dele, a 039 tirou essas colunas da leitura direta. A consequência é que uma coluna nova também fica fora da leitura até alguém decidir. Isso é bom (negado por padrão), desde que a decisão seja feita de propósito e não descoberta pelo erro "permission denied" na tela.

**A decisão, para cada coluna nova:**

| A coluna tem… | Decisão | Como aplicar na migração |
|---|---|---|
| Dado de negócio sem dado pessoal (status, data, nota, flag) | Leitura para todo membro | `grant select (coluna) on public.<tabela> to authenticated;` e incluir a coluna em `lib/vendors/columns.ts` quando for de `vendors` |
| Dado pessoal ou sigiloso (nome, e-mail, telefone, documento, token, segredo) | Fora da leitura direta | Sem `grant select`; ler por função `security definer` que confere o papel (modelo: `assessment_contacts()`, `vendor_contact_email()`), e registrar a linha na matriz da seção 3 |
| Só uso interno do banco (hash, controle de gatilho) | Fora da leitura | Sem `grant select` e sem função |

**Checklist do PR que cria coluna em `vendors` ou `assessments`:**
- [ ] A migração diz, em comentário, qual das três decisões acima vale para cada coluna nova, e por quê.
- [ ] Coluna liberada: tem `grant select (coluna) to authenticated` na mesma migração.
- [ ] Coluna de `vendors` liberada: está em `VENDOR_COLUMNS` (`lib/vendors/columns.ts`). O teste `tests/rbac.test.mjs` não confere isso sozinho: conferir na base local com `information_schema.columns`.
- [ ] Coluna protegida: está fora do `grant`, a leitura passa por função que segue o papel certo, e o teste SQL da migração prova a recusa para um papel sem acesso.
- [ ] A matriz da seção 3 (e a seção 4, se for privacidade) foi atualizada quando a coluna muda quem vê o quê.
- [ ] `docs/trilha-de-auditoria.md` foi atualizado se a coluna tem dado pessoal (a trilha copia a linha inteira).

## 8. Revisão periódica de acessos

**Frequência:** trimestral, e também a cada reorganização de áreas. **Quem faz:** o admin levanta a lista; cada gestor de área confirma as pessoas da área dele; o CISO aprova o resultado. A revisão e as correções ficam registradas (as mudanças já caem na trilha de auditoria). Base: ISO/IEC 27001:2022 A.5.18 (direitos de acesso) e A.5.15 (controle de acesso).

**O que se revisa:**
1. Pessoas ativas e o papel de cada uma (`profiles.role`, `is_active`).
2. **Gestor de cada área** (`business_areas.manager_id`), com o motivo e a data da última troca. Gestor dá visão de todos os fornecedores, do ROPA e das triagens de RIPD da área (migração 042).
3. **Quem está lotado em cada área** (`profiles.area_id`), porque a lotação também dá visão da área.
4. Donos do negócio e donos de risco transferidos e ainda não confirmados (`owner_transferred_at`).
5. Visitantes da demo e a validade de cada um (`access_expires_at`).
6. Contatos do portal ativos por fornecedor (`vendor_contacts.active`), em especial de fornecedor em offboarding ou encerrado.

**Consulta de apoio (SQL Editor, só leitura), item 2 e 3:**

```sql
select a.name as area,
       pm.display_name as gestor, a.manager_changed_at as gestor_desde, a.manager_change_reason as motivo,
       (select string_agg(p.display_name || ' (' || p.role || ')', ', ' order by p.display_name)
          from public.profiles p where p.area_id = a.id and p.is_active) as lotados
  from public.business_areas a
  left join public.profiles pm on pm.user_id = a.manager_id
 order by a.name;
```

Uma tela de recertificação, com o "confirmo" de cada gestor registrado, está no ROADMAP.

