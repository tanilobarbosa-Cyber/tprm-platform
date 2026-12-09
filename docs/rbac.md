# RBAC: papéis e matriz papel × ação

**Status:** rascunho para aprovação (09/12/2026). É o passo 1 da sequência do módulo de Privacidade (ROADMAP, I2b): a matriz vem antes do ROPA e do RIPD, para que eles já nasçam com acesso fechado por padrão.

**Como foi feito:** o "hoje" foi lido das políticas RLS (`pg_policies`), das funções `security definer` e das telas (`app/painel`), numa base local com as migrações 001 a 034. Nada aqui foi inventado a partir da interface: quando tela e banco divergem, vale o banco e a divergência está na seção 5.

## 1. Princípios

1. **O banco é a fonte da verdade.** Toda permissão é aplicada por RLS ou por uma função `security definer` que confere o papel. A interface só esconde o que o banco recusaria; esconder não é controle.
2. **Mínimo privilégio e negado por padrão.** Tabela nova nasce sem política de leitura ampla. Abrir é uma decisão registrada nesta matriz.
3. **MFA em tudo.** `is_member()`, `is_staff()` e `is_admin()` exigem sessão `aal2`.
4. **Segregação de funções.** Quem registra um risco ou pede o aceite não assina o aceite. O admin é papel **técnico**: configura a plataforma, mas não propõe apetite nem decide risco de negócio.
5. **Tudo o que grava deixa trilha** (`audit_log`, append-only).

## 2. Papéis

| Papel | Nome na tela | Para quê |
|---|---|---|
| `admin` | Administrador | Configuração técnica: pessoas, áreas, biblioteca, pesos, visitantes. Não decide risco |
| `analyst` | Analista de GRC | Opera o TPRM: cadastro, tiering, questionários, revisão, achados, riscos |
| `risk_owner` | Dono do risco | Gestor de negócio dono do fornecedor; assina o aceite dos riscos dele |
| `ciso` | CISO | Assina aceites no nível CISO, propõe apetite, decide controles obrigatórios |
| `committee` | Comitê / diretoria | Último nível de aceite, aprova o apetite e decisões de fornecedor |
| `dpo` | Encarregado (DPO) | Hoje só leitura. Vai ser o dono do ROPA e do RIPD (seção 4) |
| `visitante` | Visitante | Só na demo, por convite com validade: lê tudo, não grava nada |
| contato do fornecedor | (portal) | Fora do painel: vê e responde só o que é da própria empresa, por código no e-mail |

## 3. Matriz de hoje

Legenda: **✅** permitido · **—** negado · **👤** só o que é seu · **D** só na demo (dado sintético).
Coluna "Onde" diz o que aplica a regra no banco.

### 3.1 Leitura

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor | Onde |
|---|---|---|---|---|---|---|---|---|---|
| Fornecedores, avaliações, achados, riscos, aceites, decisões, biblioteca, questionários | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | D | 👤 | RLS `is_member()`; portal por funções `vendor_*` |
| Contatos do fornecedor (nome e e-mail) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | D | — | RLS `is_member()` (ver lacuna L2) |
| Solicitações de contratação | ✅ | ✅ | 👤 | 👤 | 👤 | 👤 | D | — | RLS: equipe vê todas; os demais, só as próprias |
| Evidências (arquivos) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | D | 👤 | `can_read_evidence()` |
| Lista de pessoas | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | 👤 | — | `list_members()`; visitantes só o admin vê |
| Trilha de auditoria e log de acesso | ✅ | — | — | — | — | — | — | — | RLS `is_admin()` |
| Visitantes e lista de cadastro liberado | ✅ | — | — | — | — | — | — | — | RLS `is_admin()` |

### 3.2 Escrita

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor | Onde |
|---|---|---|---|---|---|---|---|---|---|
| Pedir contratação | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | — | — | RLS `is_member()`; visitante barrado por gatilho |
| Triar solicitação | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` |
| Cadastrar, editar e classificar fornecedor | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` |
| Excluir fornecedor | ✅ | — | — | — | — | — | — | — | RLS `is_admin()` |
| Dar acesso ao portal (contatos) | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` |
| Montar questionário e enviar avaliação | ✅ | ✅ | — | — | — | — | — | — | `create_questionnaire`, `send_assessment` |
| Responder questionário e enviar evidência | — | — | — | — | — | — | — | 👤 | `vendor_assessment_*`, `can_upload_evidence()` |
| Revisar respostas, abrir achado, risco e plano de ação | ✅ | ✅ | — | — | — | — | — | — | `review_*`, RLS `is_staff()` |
| Atualizar ação de correção | ✅ | ✅ | 👤 | 👤 | 👤 | 👤 | — | 👤 | RLS: equipe ou dono da ação; fornecedor pelo portal |
| Pedir aceite de risco | ✅ | ✅ | — | — | — | — | — | — | RLS `is_staff()` |
| Assinar aceite, nível dono | — | — | 👤 | — | — | — | — | — | gatilho: só o dono **deste** risco |
| Assinar aceite, nível CISO / comitê | — | — | — | ✅ | ✅ | — | — | — | gatilho: papel do nível; quem pediu ou registrou não assina |
| Registrar decisão do fornecedor | ✅ | ✅ | — | — | — | — | — | — | `decide_vendor` |
| Aprovar decisão do fornecedor | — | — | — | ✅ | ✅ | — | — | — | `approve_vendor_decision` |
| Propor apetite de risco | — | — | — | ✅ | — | — | — | — | `propose_risk_appetite` |
| Aprovar apetite de risco | — | — | — | — | ✅ | — | — | — | `decide_risk_appetite` |
| Propor controle obrigatório | — | ✅ | — | ✅ | — | — | — | — | `propose_mandatory_control` |
| Decidir ou desativar controle obrigatório | — | — | — | ✅ | ✅ | — | — | — | `decide_mandatory_control` |
| Biblioteca, setor, SLA, pesos e faixas da nota | ✅ | — | — | — | — | — | — | — | RLS `is_admin()` |
| Áreas e pessoas, desligar pessoa | ✅ | — | — | — | — | — | — | — | `set_member_area`, `deactivate_member` |
| Convidar e renovar visitante | ✅ | — | — | — | — | — | — | — | `invite_visitor`, `extend_visitor` |
| Mudar o papel de alguém | SQL | — | — | — | — | — | — | — | Só pelo SQL Editor (ver lacuna L5) |

## 4. Matriz proposta para Privacidade (ROPA e RIPD)

O ROPA é um mapa de onde estão os dados pessoais e sensíveis. Por isso nasce **fechado**: só quem cuida da privacidade lê o inventário completo.

| Ação | admin | analyst | risk_owner | ciso | committee | dpo | visitante | fornecedor |
|---|---|---|---|---|---|---|---|---|
| Ver o ROPA completo | ✅ leitura | ✅ | — | — | — | ✅ | D | — |
| Ver as operações da própria área | ✅ | ✅ | 👤 | — | — | ✅ | D | — |
| Criar e editar operação de tratamento | — | ✅ | — | — | — | ✅ | — | — |
| Ligar operação a fornecedor (papel: operador, suboperador, controlador) | — | ✅ | — | — | — | ✅ | — | — |
| Preencher a triagem de RIPD | — | ✅ | 👤 | — | — | ✅ | — | — |
| Concluir a triagem (parecer do Encarregado) | — | — | — | — | — | ✅ | — | — |
| Abrir risco de privacidade no registro de riscos | — | ✅ | — | — | — | ✅ | — | — |
| Ver o RIPD | ✅ leitura | ✅ | 👤 | ✅ | ✅ | ✅ | D | — |
| Aceitar risco de privacidade | mesma alçada dos riscos de hoje (dono → CISO → comitê); o Encarregado dá parecer, não assina | | | | | | | |

Decisões que preciso de você:
- **admin lê o ROPA?** Proposta: sim, só leitura, para suporte. Alternativa mais fechada: não lê, e o suporte é feito pelo Encarregado.
- **CISO lê o ROPA completo?** Proposta: não; vê o RIPD e os riscos, que é o que ele decide.
- **Visitante na demo:** lê tudo, porque o dado é sintético. Na homologação o papel não tem uso.

## 5. Lacunas encontradas

| # | Lacuna | Risco | Correção proposta |
|---|---|---|---|
| L1 | Telas de equipe aparecem para papéis só leitura (ex.: "Montar questionário" e "Ver prévia" em Modelos de questionário) | Baixo: o banco recusa salvar | Esconder pela matriz, com o helper `can()` |
| L2 | Todo membro, inclusive visitante, lê nome e e-mail de contatos do fornecedor | Médio com dado real (mínimo privilégio, LGPD art. 6º III) | Leitura de `vendor_contacts` só para equipe e Encarregado; os demais veem "contato cadastrado" |
| L3 | Checagens `role === "admin" \|\| role === "analyst"` repetidas em cerca de 10 telas | Divergência entre telas ao mudar uma regra | `lib/rbac.ts` com `can(role, ação)` gerado desta matriz |
| L4 | O Encarregado não tem nenhuma ação própria | Papel sem função até o I2b | Seção 4 |
| L5 | Troca de papel só pelo SQL Editor: fica na trilha, mas sem autor (`actor_id` nulo) | Trilha incompleta para quem deu o privilégio | Função `set_member_role` só para admin, com motivo obrigatório; ninguém muda o próprio papel |
| L6 | Não há revisão periódica de acesso | Acesso acumulado ou esquecido | Tela "Revisão de acessos" trimestral: o admin confirma ou remove cada papel, com registro na trilha |

## 6. Como vai ser testado

Um script SQL roda, para cada papel, cada ação da seção 3.2. Ação permitida tem de passar. Ação negada tem de falhar sem deixar resíduo nem linha na trilha. O teste B4 de `supabase/tests/034_privacy_pf11_dpo_test.sql` já faz isso para o Encarregado e serve de modelo.
