# Proposta: indicadores do módulo de Privacidade (passo 7 do I2b)

Status: **proposta para aprovação**, 09/12/2026. Nada implementado: sem código e sem migração.
Base: esquema do repositório até a migração 042, lido em 09/12/2026. Só dados sintéticos.

## 1. Resumo

1. **12 indicadores (11 KRIs e 1 KPI)**, todos calculáveis com tabelas que **já existem** (ROPA 036, triagem de RIPD 037, papel do fornecedor 035, offboarding 041, áreas e gestores 042, núcleo de riscos 020 e apetite 025). Só o PRIV-01 tem uma parte que pede campo novo.
2. **"ROPA sem base legal" mede zero por construção.** A coluna `legal_basis` é obrigatória e o banco só aceita as 11 bases dos arts. 7º e 11 (migração 036). Proponho trocar por um indicador que pega o que ainda escapa: base que exige registro complementar (legítimo interesse sem teste de balanceamento, consentimento sem evidência de coleta).
3. **"RIPD pendente" vira dois indicadores**, porque hoje só existe a triagem: operação sem triagem concluída (PRIV-02) e triagem de alto risco sem RIPD elaborado (PRIV-03). O KRI "RIPD pendente" do I4 ainda usa "2+ critérios" (WP248); proponho alinhar à Resolução CD/ANPD nº 2/2022, que é o que o banco já calcula.
4. **Área sem gestor trava o módulo**, não só a governança: `conclude_ripd_screening` recusa concluir triagem de alto risco quando a área não tem gestor, porque o gestor vira dono do risco aberto. Por isso o PRIV-05 pesa a área pelo que depende dela.
5. **Offboarding ganha um indicador-sentinela:** fornecedor `encerrado` com risco aberto deveria ser impossível (migração 041), mas o SQL Editor passa pela trava (`auth.uid()` nulo). Valor acima de zero é sinal de desvio, a investigar na trilha.
6. **Visibilidade decidida em 09/12/2026 (Tanilo):** CISO e comitê veem **só números agregados**, sem nome de operação; o ROPA continua fechado para eles (seção 5).

## 2. Convenções de todos os indicadores

- **Data de referência:** hoje em `America/Sao_Paulo`, como o resto do banco.
- **Universo:** operação do ROPA "viva" = `processing_activities.status in ('ativa', 'em_revisao')`. Fornecedor "vivo" = `vendors.status <> 'encerrado'`. Vínculo ROPA × fornecedor ativo = `processing_activity_vendors.ended_at is null`. Risco aberto = `vendor_risks.status in ('aberto', 'em_tratamento')`.
- **Demo × real:** cada indicador filtra por `is_demo` coerente com o ambiente; a demo mostra só dados sintéticos.
- **Formato:** valor (contagem), denominador quando houver (%), lista de detalhe com **códigos** (ROPA-NNN, RIPD-NNN, nome do fornecedor sintético), nunca dado de titular.
- **Faixas:** verde = dentro do limiar; amarelo = fora do limiar há menos de 30 dias ou só em itens de baixa criticidade; vermelho = fora do limiar em item crítico (sensível, criança, Tier 1, fornecedor crítico) ou há 30 dias ou mais. Limiares ficam em tabela editável só por admin, com trilha (seção 6).
- **Normas:** ISO/IEC 27701 só pelos IDs da edição 2025 que já estão na biblioteca (marcados "não conferido" lá). Onde a biblioteca não tem o ID, está escrito "a conferir", sem número inventado.

## 3. Indicadores

### 3.1 Os pedidos

#### PRIV-01 · Base legal que exige registro complementar (KRI)

| Item | Definição |
|---|---|
| Pergunta | Alguma operação usa uma base que depende de prova que o ROPA não guarda? |
| Fórmula (v1, hoje) | Operações vivas com `legal_basis in ('legitimo_interesse', 'consentimento')`. Informativo: lista para o Encarregado revisar |
| Fórmula (v2, com campo novo) | Operações vivas com `legitimo_interesse` sem referência ao teste de balanceamento **ou** com `consentimento` sem descrição da forma de coleta e de revogação ÷ operações vivas com essas bases |
| Fonte | `processing_activities.legal_basis`, `status`; v2 pede duas colunas novas (ex.: `lia_ref`, `consent_evidence`), texto curto, sem dado de titular |
| Limiar | v1: acompanhar. v2: **0** |
| Controle por construção | Base ausente ou fora das 11 previstas = **0 sempre** (NOT NULL + CHECK, 036); sensível com execução de contrato, legítimo interesse ou proteção do crédito = **0 sempre** (guard da 036). Aparecem no painel como "garantido pelo banco", não como KRI |
| Normas | LGPD art. 7º, 8º (consentimento, §5º revogação), 10 (legítimo interesse), 11, 37 · NIST PF 1.1 `GV.PO-P5`, `ID.IM-P` · ISO/IEC 27701:2025 A.1.2.2 (finalidade), A.1.2.9 (registros); identificação da base legal: a conferir · ISO/IEC 27001:2022 A.5.31, A.5.34 |

#### PRIV-02 · Operação sem triagem de RIPD concluída (KRI)

| Item | Definição |
|---|---|
| Pergunta | Quanto do ROPA ainda não passou pela triagem de alto risco? |
| Fórmula | Operações vivas sem nenhuma `ripd_screenings` com `status = 'concluida'` ÷ operações vivas. Recorte crítico: as que têm `has_sensitive` ou `has_children` |
| Fonte | `processing_activities`, `ripd_screenings` (`activity_id`, `status`, `created_at`) |
| Limiar | **0** no recorte crítico; ≤ 10% no total; rascunho parado há mais de 30 dias fica amarelo |
| Normas | LGPD art. 38 · Resolução CD/ANPD nº 2/2022, art. 4º · NIST PF 1.1 `ID.RA-P` · ISO/IEC 27701:2025 avaliação de impacto: a conferir · ISO/IEC 27001:2022 cl. 6.1.2, A.5.34 |

#### PRIV-03 · Alto risco sem RIPD elaborado (KRI)

| Item | Definição |
|---|---|
| Pergunta | Quantos tratamentos de alto risco seguem sem relatório de impacto? |
| Fórmula | Triagens `concluida` com `result = 'alto_risco'` cujo `risk_id` está em risco aberto, com a idade em dias desde `concluded_at`. Enquanto o RIPD completo não existir, conta todas; depois, "sem RIPD aprovado" |
| Fonte | `ripd_screenings` (`result`, `concluded_at`, `risk_id`), `vendor_risks` (`status`) |
| Limiar | **0 com mais de 90 dias** |
| Normas | LGPD art. 38 e 10 §3º · Resolução CD/ANPD nº 2/2022, art. 4º · NIST PF 1.1 `ID.RA-P` · ISO/IEC 27001:2022 cl. 6.1.3 |

#### PRIV-04 · Fornecedor crítico sem dono válido (KRI)

| Item | Definição |
|---|---|
| Pergunta | Algum fornecedor crítico está sem alguém respondendo por ele? |
| Fórmula | Fornecedores vivos com `is_critical` e (`business_owner_id is null` **ou** `not is_eligible_owner(business_owner_id)`, ou seja, dono inativo ou sem papel `risk_owner`) |
| Fonte | `vendors` (`is_critical`, `business_owner_id`, `status`), `profiles` (`role`, `is_active`) via `is_eligible_owner` |
| Limiar | **0** |
| Normas | LGPD art. 6º X, 50 · NIST PF 1.1 `GV.RR-P`, `GV.DE-P` · ISO/IEC 27001:2022 cl. 5.3, A.5.2, A.5.19 |

#### PRIV-05 · Área sem gestor (KRI)

| Item | Definição |
|---|---|
| Pergunta | Alguma área com operação ou fornecedor está sem gestor para responder pelo risco? |
| Fórmula | `business_areas` com `manager_id is null` ou gestor inativo, **e** com pelo menos uma operação viva no ROPA ou um fornecedor vivo. Peso = operações vivas + fornecedores vivos + triagens em rascunho da área |
| Fonte | `business_areas`, `profiles`, `processing_activities.area_id`, `vendors.area_id`, `ripd_screenings.area_id` |
| Limiar | **0** em área com operação sensível ou triagem em rascunho; demais, 0 em até 30 dias |
| Por que importa além da governança | Sem gestor, o Encarregado não consegue concluir triagem de alto risco (a função recusa) e o risco de privacidade não nasce |
| Normas | LGPD art. 50 §2º I · NIST PF 1.1 `GV.RR-P` · ISO/IEC 27001:2022 cl. 5.3, A.5.2 |

#### PRIV-06 · Offboarding com risco aberto (KRI) e sentinela de encerramento

| Item | Definição |
|---|---|
| Pergunta | Quem está saindo ainda deixa risco aberto, e alguém encerrou passando pela trava? |
| Fórmula A | Fornecedores `em_offboarding` com pelo menos um risco aberto, com idade desde a mudança de status (lida da `audit_log`) |
| Fórmula B (sentinela) | Fornecedores `encerrado` com risco aberto. **Esperado 0**: a 041 barra pela aplicação; acima de 0 só pelo SQL Editor |
| Fonte | `vendors.status`, `vendor_risks` (`vendor_id`, `status`), `audit_log` (data da mudança para `em_offboarding`) |
| Limiar | A: 0 com mais de 30 dias em offboarding. B: **0**, e qualquer valor abre investigação na trilha |
| Normas | LGPD art. 15, 16, 39 · NIST PF 1.1 `CT.DM-P5`, `GV.DE-P` · ISO/IEC 27701:2025 A.1.4.6, A.2.4.3 · ISO/IEC 27001:2022 A.5.11, A.5.18, A.5.20 |

### 3.2 Propostos a mais

| ID | Indicador | Fórmula | Fonte | Limiar | Normas |
|---|---|---|---|---|---|
| PRIV-07 | **Operador fora do ROPA** | Fornecedores vivos com `privacy_role in ('operador', 'suboperador', 'controlador_conjunto')` sem vínculo ativo em nenhuma operação viva | `vendors.privacy_role`, `processing_activity_vendors.ended_at` | **0** | LGPD art. 37, 39 · PF 1.1 `ID.IM-P`, `CM.AW-P4` · 27701:2025 A.1.2.9, A.2.5.7 |
| PRIV-08 | **Papel no tratamento não classificado** | Fornecedores vivos com `t_data_type in ('pessoal', 'sensivel')` e `privacy_role is null` | `vendors` | **0** em Tier 1 e crítico; demais em 30 dias | LGPD art. 5º VI–VII, 39 · PF 1.1 `ID.BE-P`, `GV.DE-P` |
| PRIV-09 | **Sensibilidade divergente (ROPA × tiering)** | Vínculos ativos em operação com `has_sensitive` cujo fornecedor tem `t_data_type <> 'sensivel'`. Sinal de tier subestimado | `processing_activities`, `processing_activity_vendors`, `vendors.t_data_type` | **0** | LGPD art. 11, 46 · PF 1.1 `ID.IM-P`, `GV.DE-P` · 27001:2022 A.5.12 |
| PRIV-10 | **ROPA sem revisão** | Operações vivas com `reviewed_at is null` ou mais antigo que 12 meses ÷ operações vivas | `processing_activities.reviewed_at` | **0** em sensível ou criança; ≤ 10% no total | LGPD art. 37 · PF 1.1 `ID.IM-P`, `GV.MT-P` · 27701:2025 A.1.2.9 · 27001:2022 A.5.9 |
| PRIV-11 | **Risco de privacidade acima do apetite sem aceite** | Riscos abertos com `category = 'privacidade'` e `residual_score` > `max_residual` do apetite vigente de privacidade, sem aceite aprovado e dentro da validade | `vendor_risks`, `risk_appetite` (`status = 'vigente'`), `risk_acceptances` (`status`, `valid_until`) | **0** | LGPD art. 50 · PF 1.1 `GV.RM-P` · 27001:2022 cl. 6.1.3 |
| PRIV-12 | **Operador sem decisão vigente** | Fornecedores com vínculo ativo no ROPA e papel de operador ou suboperador, sem `vendor_decisions` com `status = 'vigente'` ou com `next_review_at` vencido | `processing_activity_vendors`, `vendors`, `vendor_decisions` | **0** com dado sensível; demais ≤ 5% | LGPD art. 39 · PF 1.1 `GV.DE-P4` · 27701:2025 A.1.2.7 · 27001:2022 A.5.22 |
| KPI-P1 | **Tempo de triagem de RIPD** | Média de (`concluded_at` − `created_at`) das triagens concluídas no período | `ripd_screenings` | ≤ 15 dias | Res. CD/ANPD nº 2/2022 · PF 1.1 `GV.OV-P` · 27001:2022 cl. 9.1 |

**Reaproveitados do I4, com filtro de privacidade (sem indicador novo):** aceites vencidos (`category = 'privacidade'`), achados vencidos do domínio de privacidade e transferência internacional sem mecanismo do art. 33.

**Ficam para depois (a fonte ainda não existe):** incidentes comunicados à ANPD em até 3 dias úteis (Res. CD/ANPD nº 15/2024; `CM.AW-P7`), pedidos de titular no prazo (art. 18 e 19; `CT.PO-P3`), contratos com cláusulas de proteção de dados (I7; `GV.DE-P2`) e suboperador sem autorização por escrito (27701:2025 A.2.5.7).

## 4. Painel proposto

Uma seção "Privacidade" em `/painel/indicadores` (I4), com três blocos:

1. **Inventário:** PRIV-01, PRIV-07, PRIV-08, PRIV-09, PRIV-10.
2. **Risco ao titular:** PRIV-02, PRIV-03, PRIV-11, KPI-P1.
3. **Governança e terceiros:** PRIV-04, PRIV-05, PRIV-06, PRIV-12.

Cada cartão mostra o valor, a faixa, a tendência de 90 dias e o link para a lista de detalhe (ROPA, triagens, fornecedores ou riscos já filtrados). Exportação CSV com a data de referência e a versão da fórmula.

## 5. Quem vê o quê (decidido em 09/12/2026)

| Papel | Hoje no ROPA e RIPD | Proposta para os indicadores |
|---|---|---|
| Encarregado, analista | Lê tudo | Valores e detalhe completos |
| Admin | Lê o ROPA (só leitura) | Valores e detalhe completos |
| Dono de risco | Só as próprias áreas | Valores e detalhe **das próprias áreas** (mesma regra de `in_my_areas`) |
| CISO, comitê | **Não lê** o ROPA nem a triagem | **Só números agregados** (decisão de Tanilo, 09/12/2026), sem código nem nome de operação. Supervisão (`GV.OV-P`) pede o número, não o mapa |
| Visitante (demo) | Lê na demo | Igual ao analista, só dados sintéticos |

**Por que a regra importa:** uma função de indicador `security definer` que devolve a lista de detalhe a todos fura a RBAC do ROPA e entrega o mapa de onde estão os dados sensíveis.

## 6. Riscos de segurança e de trilha de auditoria

| Risco | Controle proposto |
|---|---|
| Indicador fura a RBAC (seção 5) | Uma função de valor (agregado) e outra de detalhe; a de detalhe aplica as mesmas regras de `can_read_ropa_all`, `can_read_ripd_all` e `in_my_areas`; teste SQL com recusa por papel |
| Número do painel não bate com a base | Cada indicador tem uma consulta SQL de conferência no repositório (aceite do I4) e teste com carga sintética que cobre verde, amarelo e vermelho |
| Limiar afrouxado para "ficar verde" | Limiares em tabela editável só por admin; mudança grava quem, quando e motivo na `audit_log`; mudança de limiar de KRI vermelho passa pelo comitê, como o apetite (025) |
| Tendência reescrita | Foto diária em tabela append-only (`valor`, `denominador`, `versão da fórmula`, `data de referência`), gravada pelo cron que já existe; sem UPDATE nem DELETE |
| Desvio pelo SQL Editor | PRIV-06B como sentinela; a trilha registra o ator nulo e a investigação cita a linha da `audit_log` |
| Dado pessoal no painel | Só contagens e códigos; nenhum campo de titular entra no detalhe nem no CSV |
| Demo misturada com real | Filtro `is_demo` em todas as consultas e teste que falha se a demo contar registro real |

## 7. Sequência sugerida depois da aprovação (um passo por vez)

1. Migração com as funções de valor e detalhe dos 12 indicadores, a tabela de limiares e a de fotos diárias, mais os testes SQL por papel.
2. Seção "Privacidade" no painel com os três blocos e a exportação CSV.
3. Carga sintética na demo que acende cada faixa e roteiro de teste.
4. Fase 2 do PRIV-01 (campos de teste de balanceamento e evidência de consentimento) e o RIPD completo, que muda a fórmula do PRIV-03.

## 8. O que preciso de você

1. Aprovar (ou cortar) a lista da seção 3.
2. ~~Decidir a visibilidade de CISO e comitê~~: decidido em 09/12/2026, só números agregados (seção 5).
3. Confirmar os limiares de exemplo (0, 10%, 30 e 90 dias, 12 meses).
