# Proposta: indicadores de Privacidade, TPRM e Riscos (passo 7 do I2b)

Status: **aprovada por Tanilo em 09/12/2026 (versão 3).** Parte 1 feita: os 10 de Privacidade na migração 043 (funções, metas e foto diária), com teste em `supabase/tests/043_indicadores_privacidade_test.sql`. Parte 2 feita: a tela `/painel/indicadores`, com detalhe e CSV. Parte 3 feita: TPRM e Riscos (núcleo) na migração 045, com teste em `supabase/tests/045_indicadores_tprm_riscos_test.sql`; RISK-07 segue sem fonte.
Base: esquema do repositório até a migração 042, lido em 09/12/2026. Só dados sintéticos.

> **O que mudou da versão 1 para a 2 (pedido do Tanilo, 09/12/2026):** cada indicador virou uma ficha no formato da ISO/IEC 27004 e da NIST SP 800-55 (objetivo, tipo, fórmula, meta, frequência, responsáveis, fonte e formato); cada um foi mapeado para as normas de indicadores, risco, privacidade e terceiros da seção 3; os indicadores foram separados em **Privacidade**, **TPRM** e **Governança comum**; entraram indicadores de TPRM e de governança que dá para calcular com as tabelas de hoje. A numeração mudou (equivalência na seção 8).
>
> **Versão 3 (pedido do Tanilo, 09/12/2026):** novo grupo **Riscos (núcleo)** com 10 indicadores do registro único de riscos (migração 020), mapeados para ISO 31000, 27005 e NIST RMF, cada um marcado como calculável hoje, por aproximação ou com tabela nova. O grupo Governança comum deixou de existir: os 4 itens foram para o núcleo.

## 1. Resumo

1. **30 indicadores:** 10 de Privacidade, 10 de TPRM e 10 de Riscos (núcleo). 27 calculáveis hoje com tabelas que **já existem**; 2 do núcleo por aproximação (RISK-04 e RISK-08) e 1 precisa de tabela nova (RISK-07, teste de controle interno). A fase 2 do PRIV-01 pede campo novo.
2. **Cada indicador tem ficha completa** no formato da ISO/IEC 27004:2016 e da NIST SP 800-55 Vol. 1 (2024), com o tipo de medida (implementação, eficácia, eficiência, impacto), se é antecedente ou consequente, e quem é dono, quem coleta e quem recebe.
3. **"ROPA sem base legal" mede zero por construção** (NOT NULL + CHECK, migração 036). Virou "base que exige registro complementar".
4. **Área sem gestor trava o módulo:** `conclude_ripd_screening` recusa concluir triagem de alto risco sem gestor na área.
5. **Sentinelas:** indicadores que deveriam ser sempre zero porque o banco barra (ex.: fornecedor encerrado com risco aberto). Valor acima de zero é desvio pelo SQL Editor, a investigar na trilha.
6. **Visibilidade decidida (Tanilo, 09/12/2026):** CISO e comitê veem só números agregados nos indicadores de Privacidade (seção 6).

## 2. Método: a ficha de cada indicador

A ficha junta os campos da ISO/IEC 27004:2016 (construção da medida) e da NIST SP 800-55 Vol. 1 (2024, seção 3.1.1):

| Campo | O que guarda | Origem |
|---|---|---|
| ID e nome | Código estável (`PRIV-NN`, `TPRM-NN`, `RISK-NN`) | 27004 e 800-55 |
| Objetivo | A necessidade de informação: que pergunta de gestão o número responde | 27004 ("necessidade de informação"); 800-55 ("goal") |
| Tipo | **Implementação** (o controle existe?), **eficácia** (funciona?), **eficiência** (quanto tempo custa?) ou **impacto** (efeito no negócio ou no titular); e se é **antecedente** (prevê problema) ou **consequente** (mostra o resultado) | 800-55 Vol. 1, seção 3.3 e Apêndice A |
| Fórmula | Cálculo exato sobre as tabelas | 27004 e 800-55 |
| Meta | Valor de referência para o verde; amarelo e vermelho pela regra da seção 4 | 27004 ("critérios de decisão"); 800-55 ("target") |
| Frequência | Coleta e relato | 27004; 800-55 ("time-based reference") |
| Responsáveis | **Dono** da informação, **coletor** e **cliente** (quem recebe e decide) | 27004 e 800-55 |
| Fonte | Tabelas e colunas | 27004 e 800-55 |
| Formato | Cartão com valor, faixa e tendência; lista de detalhe; CSV | 800-55 ("reporting format") |
| Normas | Referências da seção 3 | — |

**Regras comuns:**

- **Só medidas quantitativas.** A SP 800-55 Vol. 1 só trata como medida o que é quantitativo. Nível de maturidade (ex.: os Tiers do NIST PF) é semiquantitativo e fica como avaliação separada, fora do painel.
- **Coleta:** foto diária em tabela append-only, gravada na primeira leitura do dia de alguém da equipe (decisão da implementação, 043: sem cron e sem chave nova; dia sem leitura fica sem foto). **Relato:** mensal ao comitê; o painel mostra o valor de hoje.
- **Coletor:** a função SQL do indicador, automática, em todos. Ninguém digita número.
- **Data de referência:** hoje em `America/Sao_Paulo`. **Universo:** operação viva = `processing_activities.status in ('ativa', 'em_revisao')`; fornecedor vivo = `vendors.status <> 'encerrado'`; vínculo ativo = `processing_activity_vendors.ended_at is null`; risco aberto = `vendor_risks.status in ('aberto', 'em_tratamento')`; achado aberto = `findings.status in ('aberto', 'em_tratamento')`.
- **Demo × real:** filtro `is_demo` coerente com o ambiente em toda consulta.
- **Sem dado de titular:** valores, códigos (ROPA-NNN, RIPD-NNN) e nomes de fornecedores sintéticos.

## 3. Normas de referência

ISO entra **só por número de cláusula ou controle**, sem texto (regra do ROADMAP). Onde a biblioteca da plataforma não tem o ID conferido, está escrito "a conferir".

| Sigla | Norma | Para que serve aqui |
|---|---|---|
| 27004 | ISO/IEC 27004:2016 | Formato da ficha e processo de medição (monitorar, medir, analisar, avaliar) |
| 800-55 | NIST SP 800-55 Vol. 1 e Vol. 2 (dez/2024) | Tipos de medida, campos da ficha, programa de medição |
| 31000 | ISO 31000:2018 | Princípios de risco: 6.4 avaliação, 6.5 tratamento, 6.6 monitoramento e análise crítica, 6.7 registro e relato |
| 27005 | ISO/IEC 27005:2022 | Processo de risco de segurança da informação: avaliação, tratamento, aceite e monitoramento |
| RMF | NIST RMF (SP 800-37 Rev. 2) | Etapa **Monitorar**: monitoramento contínuo de controles e riscos |
| 27701 | ISO/IEC 27701:2025 | SGPI; controles do controlador (A.1) e do operador (A.2) já na biblioteca |
| 27557 | ISO/IEC 27557:2022 | Risco de privacidade com foco no **impacto ao titular**, dentro da gestão de risco da organização |
| PF | NIST Privacy Framework 1.1 | Funções e Categorias (`ID.IM-P`, `ID.RA-P`, `GV.*-P`, `CT.*-P`) |
| 27036 | ISO/IEC 27036 (partes 1 a 4) | Segurança no relacionamento com fornecedores: seleção, acordo, monitoramento, encerramento; nuvem na parte 4 |
| 27002 | ISO/IEC 27002:2022, controles 5.19 a 5.23 | 5.19 segurança com fornecedores · 5.20 requisitos no acordo · 5.21 cadeia de TIC · 5.22 monitoramento e mudança dos serviços · 5.23 serviços em nuvem |
| 800-161 | NIST SP 800-161 Rev. 1 (C-SCRM) | Risco na cadeia de suprimentos: criticidade, avaliação de fornecedor (SR-6), encerramento (SR-12) |
| CSF | NIST CSF 2.0, `GV.SC` (e `GV.RM`, `GV.RR`, `GV.OV`) | `GV.SC-02` papéis com fornecedores · `-04` fornecedores por criticidade · `-05` requisitos em contrato · `-06` due diligence antes da relação · `-07` riscos avaliados e monitorados durante a relação · `-10` plano para o fim da relação |
| LGPD / ANPD | Lei 13.709/2018; Res. CD/ANPD nº 2/2022 | Obrigações legais de privacidade |
| 27001 | ISO/IEC 27001:2022 | Cláusulas 5.3, 6.1, 9.1, 10.1 e controles do Anexo A |

## 4. Faixas (iguais para todos)

- **Verde:** dentro da meta.
- **Amarelo:** fora da meta há menos de 30 dias, ou só em itens de baixa criticidade.
- **Vermelho:** fora da meta em item crítico (dado sensível, criança, Tier 1, fornecedor crítico, severidade crítica) ou há 30 dias ou mais.
- **Sentinela:** meta 0; qualquer valor acima é vermelho e abre investigação na trilha.

Na 043 (v1), a faixa usa só meta e recorte crítico; a regra de "30 dias fora da meta" entra quando houver série de fotos.

Metas e prazos ficam em tabela editável só por admin, com trilha; mudança de meta de KRI vermelho passa pelo comitê (seção 7).

## 5. Indicadores

Responsáveis: **Enc** = Encarregado (`dpo`) · **GRC** = analista · **Gestor** = gestor da área (dono de risco) · **Com** = comitê · **CISO**. O coletor é a função SQL em todos.

### 5.1 Privacidade

#### PRIV-01 · Base legal que exige registro complementar
- **Objetivo:** alguma operação usa uma base que depende de prova que o ROPA não guarda?
- **Tipo:** implementação · antecedente.
- **Fórmula:** v1 (hoje): contagem de operações vivas com `legal_basis in ('legitimo_interesse', 'consentimento')`, informativa. v2: as que não têm referência ao teste de balanceamento (legítimo interesse) ou descrição de coleta e revogação (consentimento) ÷ operações vivas com essas bases.
- **Meta:** v1 acompanhar · v2 **0**.
- **v2 em uso desde a migração 074 (22/12/2026):** percentual; recorte crítico = operação sem a prova com criança ou dado sensível; o detalhe lista só as operações que faltam. A tela da operação mostra o campo certo para a base escolhida e o banco apaga a referência que não combina com a base.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Enc · cliente Enc e Com (agregado).
- **Fonte:** `processing_activities` (`legal_basis`, `status`); colunas `lia_ref` (até 200 caracteres) e `consent_evidence` (até 500), criadas na 074, sem dado de titular.
- **Garantido pelo banco (não é KRI):** base ausente ou fora das 11 = 0; sensível com execução de contrato, legítimo interesse ou proteção do crédito = 0 (036).
- **Normas:** LGPD art. 7º, 8º, 10, 11, 37 · PF `GV.PO-P5`, `ID.IM-P` · 27701 A.1.2.2; base legal: a conferir · 27001 A.5.31, A.5.34.

#### PRIV-02 · Operação sem triagem de RIPD concluída
- **Objetivo:** quanto do ROPA ainda não passou pela triagem de alto risco?
- **Tipo:** implementação · antecedente.
- **Fórmula:** operações vivas sem `ripd_screenings` com `status = 'concluida'` ÷ operações vivas. Recorte crítico: `has_sensitive` ou `has_children`. Desde a 105, a triagem só conta se foi concluída depois da última mudança importante (`material_changed_at`), e operação `planejada` não entra.
- **Meta:** **0** no recorte crítico; ≤ 10% no total; rascunho parado há mais de 30 dias fica amarelo.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Enc · cliente Enc, Gestor (próprias áreas), Com (agregado).
- **Fonte:** `processing_activities`, `ripd_screenings` (`activity_id`, `status`, `created_at`).
- **Normas:** LGPD art. 38 · Res. CD/ANPD nº 2/2022 art. 4º · PF `ID.RA-P` · 27557 · 27701 avaliação de impacto: a conferir · 27001 6.1.2.

#### PRIV-03 · Tratamento de alto risco sem RIPD
- **Objetivo:** quantos tratamentos de alto risco seguem sem relatório de impacto, e há quanto tempo?
- **Tipo:** impacto (no titular) · consequente.
- **Fórmula:** triagens `concluida` com `result = 'alto_risco'` cujo `risk_id` está aberto, com a idade em dias desde `concluded_at`. Enquanto o RIPD completo não existir, conta todas. Desde a 104, só conta a triagem que abriu o risco: outra triagem da mesma operação usa o mesmo risco e não conta de novo.
- **Meta:** **0 com mais de 90 dias**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Enc · cliente Gestor, CISO e Com (agregado).
- **Fonte:** `ripd_screenings` (`result`, `concluded_at`, `risk_id`), `vendor_risks.status`.
- **Normas:** LGPD art. 38 · Res. CD/ANPD nº 2/2022 · PF `ID.RA-P` · 27557 · 31000 6.5 · 27001 6.1.3.

#### PRIV-04 · Operador fora do ROPA
- **Objetivo:** algum fornecedor que trata dado pessoal não aparece em nenhuma operação do inventário?
- **Tipo:** implementação · antecedente.
- **Fórmula:** fornecedores vivos com `privacy_role in ('operador', 'suboperador', 'controlador_conjunto')` sem vínculo ativo em operação viva. Para o dono de risco, conta os fornecedores que ele vê e olha as operações de todas as áreas (092), igual à lista. Desde a 105, vínculo com operação `planejada` também vale.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Enc · cliente GRC e Enc.
- **Fonte:** `vendors.privacy_role`, `processing_activity_vendors.ended_at`, `processing_activities.status`.
- **Normas:** LGPD art. 37, 39 · PF `ID.IM-P`, `CM.AW-P4` · 27701 A.1.2.9, A.2.5.7.

#### PRIV-05 · Papel no tratamento não classificado
- **Objetivo:** há fornecedor com dado pessoal sem papel definido (operador, controlador etc.)?
- **Tipo:** implementação · antecedente.
- **Fórmula:** fornecedores vivos com `t_data_type in ('pessoal', 'sensivel')` e `privacy_role is null`.
- **Meta:** **0** em Tier 1 e crítico; demais em até 30 dias.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Enc · cliente GRC.
- **Fonte:** `vendors` (`t_data_type`, `privacy_role`, `tier`, `is_critical`).
- **Normas:** LGPD art. 5º VI–VII, 39 · PF `ID.BE-P`, `GV.DE-P` · 27701 A.1.2.7, A.2.2.2.

#### PRIV-06 · Sensibilidade divergente entre ROPA e tiering
- **Objetivo:** o tier do fornecedor está subestimado em relação ao dado que ele recebe?
- **Tipo:** eficácia (da classificação) · antecedente.
- **Fórmula:** vínculos ativos em operação viva com `has_sensitive` cujo fornecedor tem `t_data_type <> 'sensivel'`.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente Enc.
- **Fonte:** `processing_activities.has_sensitive`, `processing_activity_vendors`, `vendors.t_data_type`.
- **Normas:** LGPD art. 11, 46 · PF `ID.IM-P`, `GV.DE-P` · CSF `GV.SC-04` · 27001 A.5.12.

#### PRIV-07 · ROPA sem revisão
- **Objetivo:** o inventário está atualizado?
- **Tipo:** implementação · antecedente.
- **Fórmula:** operações vivas com `reviewed_at is null` ou mais antigo que 12 meses ÷ operações vivas.
- **Meta:** **0** em sensível ou criança; ≤ 10% no total.
- **Frequência:** coleta diária · relato trimestral.
- **Responsáveis:** dono Enc · cliente Gestor (próprias áreas).
- **Fonte:** `processing_activities` (`reviewed_at`, `has_sensitive`, `has_children`).
- **Normas:** LGPD art. 37 · PF `ID.IM-P`, `GV.MT-P` · 27701 A.1.2.9 · 27001 A.5.9.

#### PRIV-08 · Risco de privacidade acima do apetite sem aceite
- **Objetivo:** há risco ao titular além do que o comitê aceitou?
- **Tipo:** impacto · consequente.
- **Fórmula:** riscos abertos com `category = 'privacidade'` e `residual_score` > `max_residual` do apetite vigente de privacidade, sem `risk_acceptances` aprovado e dentro de `valid_until`. Inclui riscos sem fornecedor (origem `privacidade`).
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Enc · cliente CISO e Com.
- **Fonte:** `vendor_risks`, `risk_appetite` (`status = 'vigente'`), `risk_acceptances`.
- **Normas:** LGPD art. 50 · PF `GV.RM-P` · 27557 · 31000 6.5 · 27005 · 27001 6.1.3.

#### PRIV-09 · Operador sem decisão vigente
- **Objetivo:** todo operador que recebe dado pessoal tem avaliação válida?
- **Tipo:** implementação · antecedente.
- **Fórmula:** fornecedores com vínculo ativo no ROPA e papel de operador ou suboperador sem `vendor_decisions.status = 'vigente'`, ou com `next_review_at` vencido.
- **Meta:** **0** com dado sensível; ≤ 5% nos demais.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente Enc.
- **Fonte:** `processing_activity_vendors`, `vendors`, `vendor_decisions`.
- **Normas:** LGPD art. 39 · PF `GV.DE-P4` · 27701 A.1.2.7 · 27002 5.22 · CSF `GV.SC-07`.

#### PRIV-10 · Tempo de triagem de RIPD (KPI)
- **Objetivo:** a triagem anda no ritmo do negócio?
- **Tipo:** eficiência · consequente.
- **Fórmula:** média e mediana de (`concluded_at` − `created_at`) das triagens concluídas no período.
- **Meta:** mediana ≤ 15 dias.
- **Frequência:** coleta diária · relato mensal (janela de 90 dias).
- **Responsáveis:** dono Enc · cliente Com (agregado).
- **Fonte:** `ripd_screenings`.
- **Normas:** Res. CD/ANPD nº 2/2022 · PF `GV.OV-P` · 27001 9.1 · 800-55 (eficiência).

### 5.2 TPRM

#### TPRM-01 · Fornecedores críticos avaliados (%)
- **Objetivo:** todo fornecedor que pode parar o negócio ou vazar dado tem decisão válida?
- **Tipo:** implementação · antecedente.
- **Fórmula:** fornecedores vivos com `is_critical` ou `tier = 1` e `vendor_decisions.status = 'vigente'` ÷ fornecedores vivos com `is_critical` ou `tier = 1`.
- **Meta:** **100%**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente CISO e Com.
- **Fonte:** `vendors` (`is_critical`, `tier`, `status`), `vendor_decisions`.
- **Normas:** CSF `GV.SC-04`, `GV.SC-06` · 27002 5.19 · 27036-2 · 800-161 SR-6.

#### TPRM-02 · Reavaliações no prazo (%)
- **Objetivo:** o monitoramento contínuo está acontecendo?
- **Tipo:** eficácia · antecedente.
- **Fórmula:** fornecedores `ativo` com `next_review_at >= hoje` ÷ fornecedores `ativo` com `next_review_at` preenchido. Corte: Tier 1 e crítico.
- **Meta:** ≥ 90% no total; **100%** em Tier 1 e crítico.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente CISO.
- **Fonte:** `vendors` (`next_review_at`, `status`, `tier`).
- **Normas:** CSF `GV.SC-07` · 27002 5.22 · 27036-2 · 31000 6.6 · RMF Monitorar.

#### TPRM-03 · Fornecedores acima do apetite
- **Objetivo:** algum terceiro carrega risco além do aceito pelo comitê?
- **Tipo:** impacto · consequente.
- **Fórmula:** fornecedores vivos com pelo menos um risco aberto cujo `residual_score` > `max_residual` do apetite vigente da categoria, sem aceite aprovado e válido. Recorte por fornecedor do RISK-03; o PRIV-08 é o recorte de privacidade.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente CISO e Com.
- **Fonte:** `vendor_risks`, `risk_appetite`, `risk_acceptances`.
- **Normas:** CSF `GV.RM-02`, `GV.SC-07` · 31000 6.5 · 27005 · 800-161.

#### TPRM-04 · Fornecedor crítico sem dono válido
- **Objetivo:** algum fornecedor crítico está sem alguém respondendo por ele?
- **Tipo:** implementação · antecedente.
- **Fórmula:** fornecedores vivos com `is_critical` e (`business_owner_id is null` ou `not is_eligible_owner(business_owner_id)`).
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente CISO.
- **Fonte:** `vendors`, `profiles` (via `is_eligible_owner`).
- **Normas:** CSF `GV.SC-02`, `GV.RR` · 27002 5.19 · 27001 5.3, A.5.2 · LGPD art. 50.

#### TPRM-05 · Crítico sem alternativa e sem plano de saída
- **Objetivo:** se este fornecedor parar, há como sair?
- **Tipo:** impacto · antecedente.
- **Fórmula:** fornecedores vivos com `is_critical` e (`c_no_alternative` ou `c_hard_to_replace`) e `exit_plan` vazio.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato trimestral.
- **Responsáveis:** dono Gestor · cliente CISO e Com.
- **Fonte:** `vendors` (`is_critical`, `c_no_alternative`, `c_hard_to_replace`, `exit_plan`).
- **Normas:** CSF `GV.SC-10` · 27036-2 · 800-161 · 27002 5.19.

#### TPRM-06 · Achados críticos e altos vencidos
- **Objetivo:** o fornecedor corrige no prazo o que mais importa?
- **Tipo:** eficácia · consequente.
- **Fórmula (versão 2, migração 110):** achados críticos e altos abertos com `due_date < hoje` ÷ achados críticos e altos abertos. A versão 1 dividia por todos os abertos.
- **Meta:** **0** críticos; altos ≤ 5% dos abertos.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente Gestor e CISO.
- **Fonte:** `findings` (`severity`, `status`, `due_date`).
- **Normas:** 27002 5.22 · 27036-2 · CSF `GV.SC-07` · 31000 6.6.

#### TPRM-07 · Offboarding com risco aberto
- **Objetivo:** quem está saindo ainda deixa risco aberto?
- **Tipo:** eficácia · consequente.
- **Fórmula:** fornecedores `em_offboarding` com risco aberto, com a idade desde a mudança de status (lida da `audit_log`).
- **Meta:** 0 com mais de 30 dias.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Gestor · cliente GRC e Enc.
- **Fonte:** `vendors.status`, `vendor_risks`, `audit_log`.
- **Normas:** CSF `GV.SC-10` · 27036-2 · 800-161 SR-12 · 27002 5.19 · LGPD art. 15, 16 · PF `CT.DM-P5` · 27701 A.1.4.6, A.2.4.3.

#### TPRM-08 · Sentinela: fornecedor encerrado com risco aberto
- **Objetivo:** alguém encerrou fornecedor passando pela trava?
- **Tipo:** eficácia (do controle da migração 041) · consequente.
- **Fórmula:** fornecedores `encerrado` com risco aberto.
- **Meta:** **0 sempre** (a aplicação barra; só o SQL Editor passa).
- **Frequência:** coleta diária · alerta imediato.
- **Responsáveis:** dono GRC · cliente CISO.
- **Fonte:** `vendors`, `vendor_risks`, `audit_log` (ator nulo).
- **Normas:** 27001 A.8.15 · RMF Monitorar · 27002 5.19.

#### TPRM-09 · Exceções de scorecard vencidas
- **Objetivo:** alguma aprovação por exceção passou da validade sem nova decisão?
- **Tipo:** eficácia · consequente.
- **Fórmula:** `vendor_decisions` com `is_exception` e (`status = 'vencida'` ou `exception_valid_until < hoje`) sem decisão mais nova vigente para o mesmo fornecedor.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente Com.
- **Fonte:** `vendor_decisions` (`is_exception`, `exception_valid_until`, `status`).
- **Normas:** 31000 6.6 · 27005 · CSF `GV.SC-07` · 27036-2.

#### TPRM-10 · Tempo até a decisão do fornecedor (KPI)
- **Objetivo:** a due diligence atrasa a contratação?
- **Tipo:** eficiência · consequente.
- **Fórmula (versão 2, migração 110):** mediana de (data em que a decisão entrou em vigor − criação da avaliação ligada) no período: `approved_at`, ou `decided_at` quando não há aprovação. Decisão pendente ou recusada não conta.
- **Meta:** ≤ 15 dias (igual ao I4).
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente Com.
- **Fonte:** `vendor_decisions`, `assessments`.
- **Normas:** CSF `GV.SC-06` · 800-55 (eficiência) · 27036-2.

#### TPRM-11 · Modelo do scorecard sem revisão há mais de 12 meses (KRI)
*Acrescentado em 21/12/2026 (D1 2.7, migração 071; decisão DP-02 da [proposta da D1](decisao-explicavel-fornecedor.md)).*
- **Objetivo:** o critério que decide sobre fornecedores é revisto pelo dono no prazo?
- **Tipo:** governança · antecedente.
- **Fórmula:** 1 se a última revisão da versão vigente do modelo tem mais de 12 meses, senão 0. Revisão = aprovação da versão (início dela) ou "revisado, sem mudança" registrado pelo comitê (`scorecard_model_reviews`). Sem versão vigente também conta 1. Na foto por área fica sem valor: o modelo é da empresa.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** comitê de riscos (revisa) · CISO (propõe mudança).
- **Fonte:** `scorecard_models`, `scorecard_model_reviews`.
- **Normas:** 27036-2 (critérios revistos periodicamente) · 27001 A.5.19 · guias de risco de modelo (revisão ao menos anual).

### 5.3 Riscos (núcleo)

O núcleo (migração 020) é o registro único de riscos de TI: cada módulo é uma origem (`source`: `tprm`, `privacidade`, `manual` e, depois, `ia`, `vulnerabilidades`, `acessos`), com o mesmo método P×I, a mesma alçada (003), a mesma validade de aceite (021) e o mesmo apetite (025). Estes indicadores olham o registro inteiro, com filtro por origem e categoria; PRIV-08 e TPRM-03 são recortes do RISK-03.

Cada ficha diz se dá para **calcular hoje**, se precisa de **aproximação** (proxy) ou de **campo ou tabela nova**.

#### RISK-01 · Riscos materiais avaliados no ciclo (%)
- **Objetivo:** os riscos que importam foram reavaliados dentro do prazo?
- **Tipo:** implementação · antecedente.
- **Fórmula:** riscos abertos com `inherent_score >= 10` (alto ou crítico) e `next_review_at >= hoje` (revisão em dia pelo `review_risk`) ÷ riscos abertos com `inherent_score >= 10`.
- **Meta:** **100%** nos críticos; ≥ 95% nos altos.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente CISO e Com.
- **Fonte:** `vendor_risks` (`inherent_score`, `status`, `next_review_at`, `last_reviewed_at`).
- **Calcula hoje?** Sim.
- **Normas:** 31000 6.4, 6.6 · 27005 (monitoramento e análise crítica) · RMF Monitorar · CSF `GV.RM`, `ID.RA` · 27001 6.1.2, 8.2.

#### RISK-02 · Tratamentos entregues no prazo (%) (KPI)
- **Objetivo:** o que se planeja para tratar risco e achado é entregue no prazo?
- **Tipo:** eficácia · consequente.
- **Fórmula:** `remediation_actions` com `status = 'concluida'` e `validated_at` até o `due_date` ÷ (ações concluídas no período + ações vencidas ainda abertas); corte por origem do risco. Versão 2 desde a 110; a versão 1 só via as concluídas. Desde a 106, conta também a ação de risco sem fornecedor.
- **Meta:** ≥ 85%.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Gestor · cliente CISO e Com.
- **Fonte:** `remediation_actions` (`status`, `due_date`, `validated_at`, `risk_id`, `finding_id`).
- **Calcula hoje?** Sim.
- **Normas:** 31000 6.5 · 27005 (tratamento) · RMF Monitorar · 27001 6.1.3, 10.1.

#### RISK-03 · Riscos residuais acima do apetite
- **Objetivo:** quanto risco está além do que o comitê aceitou?
- **Tipo:** impacto · consequente.
- **Fórmula:** riscos abertos com `residual_score` > `max_residual` do apetite vigente da categoria, sem `risk_acceptances` aprovado e dentro de `valid_until`; por categoria e origem.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente CISO e Com.
- **Fonte:** `vendor_risks`, `risk_appetite` (`status = 'vigente'`), `risk_acceptances`.
- **Calcula hoje?** Sim. Categorias sem apetite (financeiro, reputação) ficam fora, como na migração 025.
- **Normas:** 31000 6.5 · 27005 (critérios de aceitação) · CSF `GV.RM-02` · 27001 6.1.3.

#### RISK-04 · Riscos novos sem avaliação
- **Objetivo:** há risco registrado e esquecido, sem análise nem plano?
- **Tipo:** implementação · antecedente.
- **Fórmula (aproximação, hoje):** riscos abertos registrados há mais de 30 dias, sem nenhuma revisão (`last_reviewed_at is null`), sem alvo (`target_score is null`) e com residual igual ao inerente.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente Gestor e CISO.
- **Fonte:** `vendor_risks` (`created_at`, `last_reviewed_at`, `target_score`, `inherent_score`, `residual_score`).
- **Calcula hoje?** Com aproximação. Risco **emergente** no sentido estrito (sinal externo ainda não registrado) pede uma **fila de candidatos** (tabela nova, já prevista na 020) com data de entrada e de triagem.
- **Normas:** 31000 6.4 · 27005 (identificação) · RMF Monitorar · CSF `ID.RA`.

#### RISK-05 · Riscos sem dono válido
- **Objetivo:** todo risco aberto tem alguém respondendo?
- **Tipo:** implementação · antecedente.
- **Fórmula:** riscos abertos com `risk_owner_id is null` ou `not is_eligible_owner(risk_owner_id)`, por categoria e origem.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono GRC · cliente CISO e Com.
- **Fonte:** `vendor_risks.risk_owner_id`, `profiles`.
- **Calcula hoje?** Sim.
- **Normas:** 31000 5.4.3 (papéis e responsabilidades), 6.5 · 27005 (dono do risco) · 27001 5.3, 6.1.2 · CSF `GV.RR` · PF `GV.RR-P`.

#### RISK-06 · Sentinela: aceite fora da alçada
- **Objetivo:** algum aceite foi aprovado sem todas as assinaturas que a alçada exige?
- **Tipo:** eficácia (do controle da migração 003) · consequente.
- **Fórmula:** `risk_acceptances` com `status = 'aprovado'` em que algum nível de `required_levels` não tem linha `acceptance_approvals` com `decision = 'aprovado'`; ou em que quem pediu também aprovou; ou sem alçada registrada (`required_levels` vazio, versão 2 desde a 110).
- **Meta:** **0 sempre** (o banco barra; só o SQL Editor passa).
- **Frequência:** coleta diária · alerta imediato.
- **Responsáveis:** dono GRC · cliente CISO e Com.
- **Fonte:** `risk_acceptances` (`required_levels`, `status`, `requested_by`), `acceptance_approvals` (`level`, `decision`, `approver_id`), `audit_log`.
- **Calcula hoje?** Sim.
- **Normas:** 31000 6.7 · 27005 (aceite do risco) · CSF `GV.RR`, `GV.OV` · 27001 A.5.3 (segregação de funções), A.8.15.

#### RISK-07 · Controles críticos com falha
- **Objetivo:** algum controle que sustenta um risco aceito ou tratado falhou no teste?
- **Tipo:** eficácia · consequente.
- **Fórmula (proposta):** controles internos marcados como críticos cujo último teste deu "falhou" ou "parcial", com os riscos ligados.
- **Meta:** **0** sem plano de ação.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono do controle · cliente CISO e Com.
- **Fonte:** **não existe hoje.** Pede duas tabelas novas: vínculo risco × controle e testes de controle (controle, data, resultado, evidência, quem testou). Hoje só há teste de controle **do fornecedor** (questionário e controles obrigatórios, migração 031), que já aparece no TPRM.
- **Calcula hoje?** Não. Precisa de tabela nova.
- **Normas:** 27001 9.1, A.5.35, A.5.36 · RMF Avaliar e Monitorar · 31000 6.6 · 800-55 (eficácia).

#### RISK-08 · Exposição sem controle registrado
- **Objetivo:** há risco alto ou crítico sem nenhum controle conhecido?
- **Tipo:** impacto · antecedente.
- **Fórmula (aproximação, hoje):** riscos abertos com `inherent_score >= 10`, `existing_controls` vazio e `residual_score = inherent_score`. Desde a 106, o risco que vem da triagem de RIPD nasce com esse campo vazio, então entra aqui até alguém descrever o controle.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Gestor · cliente CISO.
- **Fonte:** `vendor_risks` (`existing_controls`, `inherent_score`, `residual_score`).
- **Calcula hoje?** Com aproximação (`existing_controls` é texto livre). Fica exato com o vínculo risco × controle do RISK-07.
- **Normas:** 31000 6.5 · 27005 (tratamento) · 27001 6.1.3 (comparação com o Anexo A) · RMF Selecionar.

#### RISK-09 · Aceites de risco vencidos
- **Objetivo:** algum risco segue aceito depois do fim do aceite?
- **Tipo:** eficácia · consequente.
- **Fórmula:** `risk_acceptances` aprovados com `valid_until < hoje` cujo risco segue aberto ou `aceito`, sem aceite novo; por categoria.
- **Meta:** **0**.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono Gestor · cliente Com.
- **Fonte:** `risk_acceptances`, `vendor_risks`.
- **Calcula hoje?** Sim.
- **Normas:** 31000 6.6 · 27005 · CSF `GV.RM` · 27001 6.1.3.

#### RISK-10 · Área sem gestor
- **Objetivo:** alguma área com risco, operação ou fornecedor está sem gestor para responder?
- **Tipo:** implementação · antecedente.
- **Fórmula:** `business_areas` com `manager_id is null` ou gestor inativo, e com pelo menos uma operação viva, um fornecedor vivo ou um risco aberto. Peso = operações vivas + fornecedores vivos + triagens em rascunho.
- **Meta:** **0** em área com operação sensível ou triagem em rascunho; demais em até 30 dias.
- **Frequência:** coleta diária · relato mensal.
- **Responsáveis:** dono admin · cliente Enc e GRC.
- **Fonte:** `business_areas`, `profiles`, `processing_activities.area_id`, `vendors.area_id`, `ripd_screenings.area_id`.
- **Calcula hoje?** Sim.
- **Por que importa:** o gestor da área vira dono dos riscos que nascem dela; sem ele, o Encarregado não conclui triagem de alto risco.
- **Normas:** 27001 5.3, A.5.2 · 31000 5.4.3 · CSF `GV.RR` · PF `GV.RR-P` · LGPD art. 50 §2º I.

### 5.4 Ficam para depois (a fonte ainda não existe)

| Ideia | O que falta | Normas |
|---|---|---|
| Pedidos de titular atendidos no prazo | Módulo de direitos do titular | LGPD art. 18, 19 · PF `CT.PO-P3` |
| Dados além do prazo de retenção | `retention` é texto livre; pede prazo estruturado (ex.: meses) e data de início | LGPD art. 15, 16 · PF `CT.DM-P5` |
| Incidente comunicado à ANPD no prazo | Módulo de incidentes | Res. CD/ANPD nº 15/2024 · PF `CM.AW-P7` |
| Contratos com cláusulas mínimas | Checklist de cláusulas (I7) | CSF `GV.SC-05` · 27002 5.20 |
| Suboperador sem autorização por escrito | Registro da autorização | 27701 A.2.5.7 |
| Serviços críticos com recuperação testada | Dados de continuidade do fornecedor | CSF `GV.SC-08` · 27002 5.30 |

## 6. Quem vê o quê (decidido em 09/12/2026)

| Papel | Indicadores de Privacidade | Indicadores de TPRM e Riscos |
|---|---|---|
| Encarregado, analista, admin | Valor e detalhe | Valor e detalhe |
| Dono de risco | Valor e detalhe das próprias áreas (`in_my_areas`) | Valor e detalhe das próprias áreas e dos fornecedores que vê (`can_see_vendor`) |
| CISO, comitê | **Só números agregados** (decisão de Tanilo), sem código nem nome de operação | Valor e detalhe, como já leem riscos e fornecedores hoje |
| Visitante (demo) | Igual ao analista, só dado sintético | Igual ao analista, só dado sintético |

**Por que a regra importa:** uma função de indicador `security definer` que devolve o detalhe a todos fura a RBAC do ROPA e entrega o mapa de onde estão os dados sensíveis.

## 7. Riscos de segurança e de trilha de auditoria

| Risco | Controle proposto |
|---|---|
| Indicador fura a RBAC (seção 6) | Uma função de valor (agregado) e outra de detalhe; a de detalhe aplica `can_read_ropa_all`, `can_read_ripd_all`, `in_my_areas` e `can_see_vendor`; teste SQL com recusa por papel |
| Número do painel não bate com a base | Consulta SQL de conferência por indicador no repositório e teste com carga sintética que cobre verde, amarelo e vermelho |
| Meta afrouxada para "ficar verde" | Metas em tabela editável só por admin; quem, quando e motivo na `audit_log`; meta de KRI vermelho muda só com o comitê, como o apetite (025) |
| Tendência reescrita | Foto diária append-only com valor, denominador, **versão da fórmula** e data de referência; sem UPDATE nem DELETE |
| Fórmula muda e a série fica incomparável | Versão da fórmula na foto e registro da mudança na ficha (a 27004 pede revisar as medidas periodicamente) |
| Desvio pelo SQL Editor | Sentinelas TPRM-08 e RISK-06 e investigação pela linha da `audit_log` |
| Dado pessoal no painel | Só contagens e códigos; nada de titular no detalhe nem no CSV |
| Demo misturada com real | Filtro `is_demo` em toda consulta e teste que falha se a demo contar registro real |

## 8. Equivalência com a versão 1

| v1 | v2 |
|---|---|
| PRIV-01, 02, 03 | PRIV-01, 02, 03 |
| PRIV-04 Fornecedor crítico sem dono | TPRM-04 |
| PRIV-05 Área sem gestor | RISK-10 (na v2, GOV-02) |
| PRIV-06 Offboarding com risco aberto (A e B) | TPRM-07 e TPRM-08 |
| PRIV-07 a PRIV-12 | PRIV-04 a PRIV-09 |
| KPI-P1 | PRIV-10 |
| — | Novos na v2: TPRM-01, 02, 03, 05, 06, 09, 10 |
| GOV-01, 03, 04 (v2) | RISK-05, RISK-09, RISK-02 |
| — | Novos na v3: RISK-01, 03, 04, 06, 07, 08 |

## 9. Sequência sugerida depois da aprovação (um passo por vez)

1. ~~Migração com as funções de valor e detalhe, a tabela de metas e a de fotos diárias, mais os testes SQL por papel. Começar pelos 10 de Privacidade.~~ Feito na 043.
2. ~~Seção "Privacidade" no painel (`/painel/indicadores`), com exportação CSV.~~ Feito em 09/12/2026 (tela, detalhe e CSV dos números).
3. ~~TPRM e Riscos (núcleo) no mesmo painel (alimentam o I4)~~ Feito na 045. RISK-07 só depois das tabelas de vínculo risco × controle e de teste de controle; até lá aparece como "Sem dados".
   Ajustes de implementação, para a ficha bater com o banco:
   - **TPRM-01 e RISK-01** são percentuais "em dia" com meta mínima; o recorte crítico conta os que faltam (meta 0), para o vermelho aparecer com um único crítico fora.
   - **TPRM-06** é percentual: achados críticos e altos vencidos sobre os críticos e altos abertos (meta ≤ 5%); o recorte crítico é a severidade crítica (meta 0).
   - **TPRM-07** usa a data da mudança para offboarding na `audit_log` (ou a última atualização, se não houver linha).
   - **RISK-02** olha as ações com prazo concluídas nos últimos 90 dias e, desde a 110, as vencidas ainda abertas.
   - **RISK-09** conta o risco que segue "aceito" sem aceite aprovado válido hoje. A rotina diária da 021 vence o aceite e reabre o risco; um valor acima de 0 quer dizer que ela não rodou.
   - **RISK-10** usa como recorte crítico a área com operação sensível ou triagem em rascunho (meta 0).
4. Carga sintética na demo que acende cada faixa e roteiro de teste.
5. ~~Fase 2 do PRIV-01~~ (feita na 074), retenção estruturada e RIPD completo.

## 10. O que preciso de você

1. Aprovar (ou cortar) a lista da seção 5.
2. Confirmar as metas de exemplo (0, 5%, 10%, 85%, 90%, 100%; 15, 30 e 90 dias; 12 meses).
3. ~~Visibilidade de CISO e comitê~~: decidido, só números agregados nos de Privacidade.

## Fontes

- [NIST SP 800-55 Vol. 1 (final, dez/2024)](https://csrc.nist.gov/pubs/sp/800/55/v1/final) e [Vol. 2](https://csrc.nist.gov/pubs/sp/800/55/v2/final)
- [ISO/IEC 27004:2016 (notícia da ISO)](https://www.iso.org/news/2016/12/Ref2151.html)
- [ISO/IEC 27557:2022 (página da ISO)](https://www.iso.org/standard/71675.html)
- Demais normas: ver [`modulo-privacidade-nist-pf11.md`](modulo-privacidade-nist-pf11.md) e a biblioteca da plataforma.
