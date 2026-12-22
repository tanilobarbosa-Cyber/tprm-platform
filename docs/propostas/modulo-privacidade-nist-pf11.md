# Proposta: NIST Privacy Framework 1.1 como espinha do módulo de Privacidade

Status: **análise**, registrada no ROADMAP (I2b) em 09/12/2026. Nada implementado: sem código e sem migração.
Fontes conferidas em 09/12/2026 (links no fim). Só dados sintéticos.

> **Atualização 09/12/2026:** entregues a ISO/IEC 27701 na edição 2025, o NIST PF 1.1 na biblioteca (só as 18 Subcategorias que um controle do questionário responde; o Core completo fica para a matriz), o papel `dpo` (fecha a lacuna de Encarregado em `GV.RR-P`) e a documentação da trilha ([`docs/trilha-de-auditoria.md`](../trilha-de-auditoria.md)). Migração 034.

## 1. Resumo (o que muda para o projeto)

1. **O PF 1.1 é final.** Publicado pelo NIST em **08/12/2026** como **CSWP 40**, depois do rascunho público de 14/04/2025. A estrutura segue a do CSF 2.0, que a biblioteca já usa.
2. **O Core do PF 1.1 serve como espinha do módulo e da matriz de conformidade.** Ele é neutro em relação à lei, cobre o que a LGPD pede (inventário, risco ao titular, governança, direitos, transparência, incidente) e o texto do NIST é de domínio público, então pode entrar inteiro na biblioteca (diferente da ISO, que só entra por ID).
3. **Cada etapa planejada do I2b tem uma Categoria do PF 1.1 correspondente:** ROPA = `ID.IM-P`; triagem de RIPD e risco ao titular = `ID.RA-P`; TPRM = `GV.DE-P` (que já é o que a plataforma faz); incidente = `CM.AW-P7`; direitos do titular = `CT.PO-P3` e `GV.MT-P7`.
4. **Os crosswalks do NIST para LGPD, GDPR, ISO/IEC 27701 e SP 800-53 são todos do PF 1.0** e de terceiros, sem garantia. Usar com o mapeamento oficial PF 1.0 → 1.1 e marcados como "sujeito a revisão" (seção 5).
5. **A família PT do SP 800-53 é menor do que o texto de referência sugere.** Ela cobre base legal, finalidade, consentimento, aviso e categorias especiais. Minimização, retenção, direitos do titular, RIPD e incidente estão em **outras famílias** (PM, SI, RA, AC, IR). A seção 4 tem a lista.
6. **Protect-P não precisa ser refeito.** O que o Protect-P pede já está nos domínios de segurança do questionário (ISO 27001 e CSF 2.0). O módulo de Privacidade foca em Identify-P, Govern-P, Control-P e Communicate-P, como o próprio NIST sugere para quem já usa o CSF 2.0.

## 2. Fatos conferidos na fonte

| Afirmação | Conferido | Fonte |
|---|---|---|
| PF 1.1 é final, CSWP 40 | Sim, 08/12/2026 (rascunho em 14/04/2025) | CSRC, página do CSWP 40 |
| Alinhado ao CSF 2.0 | Sim: estrutura do CSF 2.0; itens marcados como idênticos ou adaptados do CSF | PDF do CSWP 40 |
| Seção nova sobre inovação (ML, LLM, decisão automatizada) | Sim, seção 1.2.2; cita `CT.DM-P11` (preferências no desenho de algoritmos) e o SP 800-226 (privacidade diferencial) | PDF do CSWP 40 |
| Apêndices D (práticas de gestão de risco) e E (Tiers) saíram do PDF | Sim, agora são páginas do site do NIST | Notícia do CSRC |
| Crosswalk PF 1.1 → CSF 2.0 | **Ainda não existe.** Previsto no roadmap para o FY27 | PDF do roadmap (dez/2026) |
| Exemplos de implementação por Subcategoria | **Ainda não existem.** Previstos para o FY27 | PDF do roadmap |
| Guia para pequenas e médias empresas | Previsto para o FY27 | PDF do roadmap |
| Perfil de Governança e Gestão de Dados (DGM) | Rascunho previsto para o FY27/28 | PDF do roadmap |
| Guia PF 1.1 para tecnologias inovadoras (IA) | Previsto para o FY27/28 | PDF do roadmap |
| Crosswalks de LGPD, GDPR, ISO 27701, SP 800-53 | Existem, mas na seção **"PF 1.0 Crosswalks"** | Repositório de recursos do NIST |

O ano fiscal do governo dos EUA (FY27) vai de 01/10/2026 a 30/09/2027. Ou seja, o material de apoio do PF 1.1 deve sair ao longo de 2027.

**Correções ao texto de referência que você trouxe:** (a) a família PT não trata de minimização, retenção nem de direitos do titular (ver seção 4); (b) as "matrizes de equivalência" do portal com LGPD, GDPR e ISO 27701 existem, mas são do PF 1.0 e feitas por terceiros (escritório de advocacia, consultoria, Microsoft), não pelo NIST.

## 3. O Core do PF 1.1 e onde cada parte entra no módulo

Os IDs abaixo foram lidos no PDF do CSWP 40. Antes de carregar na biblioteca, conferir um por um na planilha oficial do Core 1.1 (XLSX), porque o PF 1.1 retirou e moveu várias Subcategorias (lacunas na numeração são itens movidos).

| Função | Categoria | O que pede (resumo) | Onde entra na plataforma |
|---|---|---|---|
| **Identify-P** | `ID.IM-P` Inventário e mapeamento (P1–P8) | sistemas, donos, categorias de titulares, ações sobre dados, finalidades, elementos de dados, ambiente, mapa do fluxo | **ROPA** (I2b-a). P1–P8 viram os campos do registro; `data_flows` do SPEC é o P8 |
| | `ID.BE-P` Ambiente de negócio | papel no ecossistema (controlador ou operador), missão, sistemas críticos, partes prioritárias | Já parcial: áreas, donos e fornecedores críticos (I1) |
| | `ID.RA-P` Avaliação de risco (P1, P3–P6) | fatores de contexto, ações problemáticas sobre dados, priorização e resposta, **avaliar partes do ecossistema** | **Triagem de RIPD** (I2b-c) e risco ao titular, que vira risco no núcleo com origem `privacidade`. P6 já é o TPRM |
| **Govern-P** | `GV.PO-P` Políticas | prioridades, **requisitos legais e contratuais** (P5), privacidade no RH | Biblioteca LGPD/ANPD (I2) e controles obrigatórios (I2d) |
| | `GV.RM-P` Estratégia de risco | objetivos, **apetite e tolerância**, resposta, método padrão, risco positivo | Já atende pelo núcleo: apetite (025), alçada (003), método P×I |
| | `GV.OV-P` Supervisão (novo, vem do CSF 2.0) | revisar resultado e estratégia, medir desempenho | Comitê aprova apetite (025); KPIs e KRIs (I4) |
| | `GV.RR-P` Papéis e responsabilidades (novo) | liderança responde pelo risco, papéis, recursos | Papéis e donos (I1); falta o papel **Encarregado (DPO)** |
| | `GV.DE-P` Risco no ecossistema de tratamento (antes `ID.DE-P`) | estratégia para terceiros, **contratos** (P2), avaliação periódica (P4), integrar ao ERM (P5) | **É o TPRM inteiro.** P2 = cláusulas do I7; P4 = reavaliação (I8); P5 = núcleo de riscos |
| | `GV.AT-P` Conscientização | treinamento geral e de papéis específicos | Fora do escopo da plataforma; o questionário pergunta ao fornecedor |
| | `GV.MT-P` Monitoramento e revisão | reavaliar risco, conferir conformidade (P3), lições aprendidas, **reclamações dos titulares** (P7) | Validade de aceite (021) e reavaliação; P7 = canal de titulares (futuro) |
| **Control-P** | `CT.PO-P` Políticas de tratamento | autorizações, revisão e eliminação, **pedidos dos titulares** (P3), ciclo de vida alinhado ao SDLC | Direitos do titular com SLA (I2b-d, futuro) |
| | `CT.DM-P` Gestão do tratamento | acesso, correção e eliminação; **eliminação por política** (P5); logs com minimização (P9); algoritmos (P11) | P5 = eliminação no offboarding (I9); P9 = trilha de auditoria da própria plataforma |
| | `CT.DP-P` Tratamento desassociado | limitar identificação e inferência, pseudonimização | Pergunta do questionário ao fornecedor (minimização, pseudonimização) |
| **Communicate-P** | `CM.PO-P` Políticas de comunicação | transparência, quem comunica | Fora do escopo agora |
| | `CM.AW-P` Consciência do tratamento | avisos, **registro de compartilhamentos** (P4), linhagem (P6), **notificação de violação** (P7) | P4 = quem recebe dado pessoal (inventário de fornecedores + ROPA); P7 = régua de incidentes ANPD (I8) |
| **Protect-P** | `PR.AA-P`, `PR.DS-P`, `PR.PS-P`, `PR.IR-P`, `PR.PO-P` | identidade, dados em repouso e em trânsito, backup, plataforma, resiliência | Domínios de segurança do questionário (ISO 27001 + CSF 2.0). Não duplicar |

**Recursos do PF 1.1 que valem como funcionalidade, não só como referência:**

- **Perfis (Atual e Alvo).** É exatamente uma matriz de conformidade com "onde estou" e "onde quero chegar". A matriz da seção 6 pode ter as duas colunas.
- **Tiers (Apêndice E):** Parcial (1), Informado por risco (2), Repetível (3), Adaptativo (4), avaliados em quatro elementos (processo, programa integrado, relação com o ecossistema, força de trabalho). Podem virar o nível de maturidade do programa de privacidade no painel.
- **Objetivos de engenharia de privacidade (Apêndice D):** previsibilidade, gerenciabilidade e desassociabilidade. Ajudam a escrever as perguntas da triagem de RIPD sobre "ações problemáticas sobre dados" (`ID.RA-P3`), focadas no dano ao titular, como o I2b já pede.

## 4. SP 800-53 Rev. 5: família PT e o que fica fora dela

**Família PT (8 controles, 13 melhorias):**

| Controle | Nome | Uso no Brasil |
|---|---|---|
| PT-1 | Política e procedimentos | Útil |
| PT-2 (+1 marcação de dados, +2 automação) | Autoridade para tratar dados pessoais | Útil: equivale à **base legal** (art. 7º e 11 LGPD) |
| PT-3 (+1, +2) | Finalidades do tratamento | Útil: **finalidade** (art. 6º I LGPD) |
| PT-4 (+1 consentimento granular, +2 no momento, +3 revogação) | Consentimento | Útil (art. 8º LGPD) |
| PT-5 (+1 aviso no momento, +2 aviso da Privacy Act) | Aviso de privacidade | Útil, exceto a +2 |
| PT-6 | System of Records Notice (SORN) | **Não se aplica**: exigência do Privacy Act dos EUA |
| PT-7 (+1 SSN, +2 Primeira Emenda) | Categorias específicas de dados pessoais | Útil para **dado sensível** (art. 11); as melhorias são dos EUA |
| PT-8 | Computer Matching | **Não se aplica**: lei federal dos EUA |

**Fora da PT, mas essenciais para LGPD** (conferir nomes no catálogo antes de usar):

| Tema LGPD | Controles 800-53 Rev. 5 |
|---|---|
| RIPD (art. 38) | RA-8 Privacy Impact Assessments |
| Inventário / ROPA (art. 37) | PM-5(1) Inventory of PII |
| Minimização (art. 6º III) | SA-8(33) Minimization; SI-12(1) Limit PII Elements; PM-25 (minimização em teste, treino e pesquisa) |
| Retenção e eliminação (art. 15–16) | SI-12 Information Management and Retention; SI-12(3) Information Disposal |
| Qualidade dos dados (art. 6º V) | SI-18 PII Quality Operations |
| Anonimização (art. 12) | SI-19 De-identification |
| Direitos do titular (art. 18) | AC-3(14) Individual Access; PM-26 Complaint Management |
| Registro de compartilhamento | PM-21 Accounting of Disclosures |
| Encarregado e programa (art. 41 e 50) | PM-18 Privacy Program Plan; PM-19 Privacy Program Leadership Role; PM-20; PM-27 Privacy Reporting |
| Incidente (art. 48) | IR-8(1) Breaches |

**Recomendação:** não colocar o 800-53 como framework do questionário (é um catálogo federal dos EUA, grande demais para fornecedor brasileiro responder). Usar só como **referência informativa** na matriz: a coluna "800-53" ajuda o auditor a rastrear, sem virar pergunta.

## 5. Crosswalks do NIST: o que existe e como usar com segurança

| Crosswalk | Autor | Versão do PF | Observação |
|---|---|---|---|
| LGPD | Prado Vidigal Advogados | 1.0 (publicado em 28/01/2021) | Exclui os capítulos de poder público e da ANPD; "não é mais atualizado"; sem garantia de precisão |
| GDPR | Enterprivacy Consulting Group | 1.0 | Base do método usado no de LGPD |
| ISO/IEC 27701 | Microsoft | 1.0 | Feito para a **27701:2019**. A **27701:2025** virou norma independente (não é mais extensão da 27001) e mudou a estrutura |
| PF e CSF → SP 800-53 Rev. 5 | NIST | 1.0 | Planilha XLSX |
| PF 1.0 → PF 1.1 | NIST | — | Mapeamento oficial das Categorias e Subcategorias movidas |

**Como usar sem perder rastreabilidade:**

1. Partir do crosswalk de LGPD (PF 1.0), traduzir os IDs com o mapeamento oficial 1.0 → 1.1 e **marcar cada linha como "do autor, sujeito a revisão"**, como a biblioteca já faz com crosswalks não oficiais.
2. Não copiar a planilha de terceiros para o repo. Guardar **só IDs, artigo da lei e texto próprio**, com link para a fonte. A planilha de terceiro tem direito autoral próprio, e a ISO só entra por ID (regra já do ROADMAP).
3. Rever todas as referências a ISO 27701 do projeto: o ROADMAP fala em "Anexo A (controlador) e Anexo B (operador)", que é a estrutura da edição 2019. Antes de carregar IDs da 27701, decidir a edição (recomendo a 2025) e conferir a numeração.

## 6. Matriz de conformidade com o PF 1.1 como espinha

**Escopo (decidido em 09/12/2026):** a plataforma como **ferramenta** do programa de privacidade de uma empresa, e não a plataforma como sistema que trata dados.

**Formato proposto:** uma linha por Subcategoria do PF 1.1 (ou por requisito sem par no PF, como o art. 33 da LGPD), com:

`PF 1.1` · `LGPD` · `ANPD` · `GDPR` · `ISO/IEC 27701:2025` · `SP 800-53 (informativo)` · `Contrato (cláusula do I7)` · `Onde a plataforma atende` · `Status (atende / parcial / lacuna / não se aplica)` · `Evidência` · `Perfil atual` · `Perfil alvo` · `Conferido em` · `Origem do mapeamento (oficial / autor)`

**Primeiro rascunho, por Categoria** (status de hoje, olhando o repo em 09/12/2026; ISO 27701 fica sem número até a edição ser escolhida):

| PF 1.1 | LGPD | ANPD | GDPR | Contrato | Onde a plataforma atende | Status |
|---|---|---|---|---|---|---|
| `ID.IM-P` Inventário | art. 37 | Modelo de ROPA do gov.br | art. 30 | — | Tiering registra o tipo de dado do fornecedor; ROPA não existe | **Parcial** |
| `ID.BE-P` Contexto | art. 5º VI–VII (controlador, operador) | Res. 2/2022 (agente de pequeno porte) | art. 4(7)–(8), 26 | — | Áreas, donos, fornecedor crítico (I1); papel do fornecedor (operador etc.) não existe | **Parcial** |
| `ID.RA-P` Risco | art. 38 (RIPD) | Res. 2/2022 art. 4º (alto risco) | art. 35 | — | Núcleo de riscos com categoria privacidade (020, 025); triagem de RIPD não existe | **Parcial** |
| `ID.RA-P6` Avaliar terceiros | art. 39 | — | art. 28(1) | Direito de auditoria | Questionário, evidências e nota de privacidade separada (I2, I3) | **Atende** |
| `GV.PO-P5` Requisitos legais | art. 6º, 7º, 11 | Resoluções na biblioteca | art. 5, 6, 9 | — | Biblioteca LGPD/ANPD e controles obrigatórios (I2, I2d) | **Parcial** |
| `GV.RM-P` Apetite e método | art. 50 (governança) | — | art. 24 | — | Apetite por categoria, alçada, P×I, carta de aceite (003, 025, 026) | **Atende** |
| `GV.OV-P` Supervisão | art. 50 §2º | — | art. 24(1) | — | Comitê aprova apetite (025); painel de KRIs ainda não (I4) | **Parcial** |
| `GV.RR-P` Papéis | art. 41 (encarregado) | Res. 18/2024 | art. 37–39 | — | Papéis e donos (I1); não há papel de Encarregado | **Parcial** |
| `GV.DE-P1/P4/P5` Terceiros | art. 39, 42 | — | art. 28 | — | TPRM completo + núcleo de riscos | **Atende** |
| `GV.DE-P2` Contratos | art. 39 | Res. 19/2024 (cláusulas-padrão) | art. 28(3) | DPA, suboperadores, incidente, eliminação | Checklist de cláusulas é o I7, não iniciado | **Lacuna** |
| `GV.AT-P` Treinamento | art. 50 (boas práticas) | — | art. 39(1)(b) | Treinamento do operador | Só como pergunta ao fornecedor | **Parcial** |
| `GV.MT-P1/P3` Reavaliação | art. 50 §2º I h | — | art. 24(1) | — | Validade de aceite e reavaliação (021, I8 parcial) | **Parcial** |
| `GV.MT-P7` Reclamações | art. 18 §1º, art. 41 §2º I | — | art. 77 | — | Não existe | **Lacuna** |
| `CT.PO-P3` Pedidos do titular | art. 18, 19 | — | art. 12–22 | Operador apoia o controlador | Não existe (só pergunta ao fornecedor) | **Lacuna** |
| `CT.DM-P5` Eliminação | art. 15, 16 | — | art. 17 | Devolução ou eliminação no fim | Offboarding (I9), não iniciado | **Lacuna** |
| `CT.DM-P9` Logs com minimização | art. 6º III, 46 | — | art. 5(1)(c), 32 | — | Trilha de auditoria append-only da plataforma | **Parcial** (minimização dos logs não documentada) |
| `CT.DP-P` Desassociação | art. 12, 13 | — | art. 4(5), 25 | — | Pergunta ao fornecedor | **Parcial** |
| `CM.AW-P4` Registro de compartilhamento | art. 9º V, 18 VII | — | art. 30(1)(d) | Suboperadores | Inventário de fornecedores mostra quem recebe dado pessoal | **Parcial** |
| `CM.AW-P7` Violação | art. 48 | Res. 15/2024 (3 dias úteis) | art. 33, 34 | Aviso do operador sem demora | Régua de incidentes do I8, não iniciada; primeiro item depois da demo (ROADMAP, etapa 6) | **Lacuna** |
| Sem par direto (`GV.PO-P5` + `GV.DE-P`) | art. 33–36 (transferência internacional) | Res. 19/2024 | art. 44–49 | Cláusulas-padrão | **Bloqueio** de transferência sem mecanismo do art. 33 (018), na demo | **Atende** |
| `PR.*` Protect-P | art. 46, 47 | — | art. 32 | Medidas técnicas | Domínios de segurança do questionário; MFA, RLS e trilha na própria plataforma | **Atende** (via CSF 2.0) |

Leitura rápida: **5 atende, 11 parcial, 5 lacuna**. As lacunas estão todas em etapas já previstas (I7, I8, I9 e I2b), o que mostra que o roadmap cobre o PF 1.1, só falta entregar.

## 7. Riscos de segurança e de trilha de auditoria

| Risco | Por que importa | Controle proposto |
|---|---|---|
| Matriz marcar "atende" sem prova | É o mesmo erro que a plataforma combate no fornecedor: declarar em vez de comprovar | Toda linha "atende" aponta para evidência verificável: migração, teste ou tela. Sem evidência, cai para "parcial" |
| Crosswalk de terceiro tratado como oficial | Auditor vai perguntar a origem; o de LGPD é de 2021 e "não é mais atualizado" | Coluna "origem do mapeamento" e data de conferência por linha |
| Mudança na matriz sem rastro | Status trocado sem quem e quando invalida o histórico | Matriz versionada (como o questionário congelado) e mudanças na trilha append-only |
| IDs da 27701 de edição errada | Mapeamento para a 2019 com numeração que não existe mais na 2025 | Escolher a edição antes de carregar; registrar a edição no framework |
| ROPA com dado real "anonimizado" | Regra inegociável do projeto | ROPA só com atividades e titulares sintéticos; nenhum nome de sistema ou empresa real |
| ROPA e RIPD acessíveis a todos os usuários | Revela onde estão os dados sensíveis da empresa (mapa para atacante) | RLS por área e papel; leitura completa só para Encarregado, GRC e admin |
| Escopo confuso: plataforma como ferramenta x plataforma como sistema que trata dado | Uma matriz que mistura os dois não serve para auditoria | **Decidido em 09/12/2026 (Tanilo): plataforma como ferramenta.** A matriz mede o quanto a plataforma ajuda uma empresa a cumprir LGPD, ANPD, GDPR, 27701 e contratos. A SoA da própria plataforma vem depois, separada, com a mesma espinha |

## 8. Proposta de sequência (um passo por vez)

1. **Este documento** (análise; sem código).
2. **PF 1.1 na biblioteca:** framework `NIST PF 1.1` com Funções, Categorias e Subcategorias (texto do NIST, domínio público), crosswalk para os artigos da LGPD marcado "do autor" e referência informativa ao 800-53. Uma migração.
3. **Matriz de conformidade v0:** tela e exportação, com status, evidência e perfil atual x alvo, versionada.
4. **ROPA (`ID.IM-P`)** ligado a fornecedores, com papel do fornecedor (operador, suboperador).
5. **Triagem de RIPD (`ID.RA-P`)** com os critérios da Res. 2/2022, alimentando o núcleo de riscos como origem `privacidade`.
6. **Incidentes (`CM.AW-P7`)**, depois **direitos do titular (`CT.PO-P3`, `GV.MT-P7`)**.
7. **Governança de IA:** depois, partindo da seção 1.2.2 do PF 1.1, do `CT.DM-P11` e do guia de tecnologias inovadoras que o NIST prevê para o FY27/28.

## Fontes

- [CSWP 40, NIST Privacy Framework 1.1 (final)](https://csrc.nist.gov/pubs/cswp/40/nist-privacy-framework-11/final)
- [Notícia do CSRC sobre o PF 1.1](https://csrc.nist.gov/News/2026/NIST-Privacy-Framework-1-1)
- [PDF do PF 1.1](https://nvlpubs.nist.gov/nistpubs/CSWP/NIST.CSWP.40.pdf)
- [Página do Privacy Framework](https://www.nist.gov/privacy-framework)
- [Usando o PF 1.1](https://www.nist.gov/privacy-framework/using-privacy-framework-11)
- [Apêndice D, práticas de gestão de risco](https://www.nist.gov/privacy-framework/privacy-framework/appendix-d)
- [Apêndice E, Tiers](https://www.nist.gov/privacy-framework/privacy-framework/appendix-e)
- PF 1.1 Roadmap (PDF, dezembro de 2026), enviado no projeto
- [Crosswalks do repositório de recursos](https://www.nist.gov/privacy-framework/resource-repository/browse/crosswalks)
- [Crosswalk LGPD (Prado Vidigal Advogados)](https://www.nist.gov/privacy-framework/lgpd-crosswalk-prado-vidigal-advogados)
- [Crosswalk PF e CSF → SP 800-53 Rev. 5](https://nist.gov/privacy-framework/nist-privacy-framework-and-cybersecurity-framework-nist-special-publication-800-53)
- [Família PT do SP 800-53 Rev. 5 (referência FedRAMP)](https://fedramp.gov/2026/reference/controls/personally-identifiable-information-processing-and-transparency/)
- [ISO/IEC 27701:2025 publicada (DNV)](https://www.dnv.com/news/2025/iso-iec-27701-standard-update-release/)
