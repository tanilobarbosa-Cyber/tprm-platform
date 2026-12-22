# Etapa 1b: correção da lógica de decisão (plano rev. 2)

- **Status:** aprovado por Tanilo Barbosa em 20/12/2026, depois da auditoria do plano pela revisão independente.
- **Por quê:** duas revisões da nota e da decisão (a revalidação de 19/12 e uma revisão independente, que não leu a primeira) acharam 21 problemas. Os críticos deixam um fornecedor chegar a "aprovado" com nota 100 sem demonstrar controle. A D1 versiona o modelo; versionar com essas falhas só as congelaria. Por isso a 1b vem antes.
- **Regra de trabalho:** um PR por fatia. Cada PR tira a marca `pendente` dos testes que corrige em [`supabase/tests/regressao/`](../../supabase/tests/regressao/README.md): o teste falha antes e passa depois, e o GitHub Actions confere sozinho. Cada fatia também tem um teste positivo: o caminho certo continua funcionando.
- **Só dados sintéticos.** Nada vai para a demo antes da etapa 5.

## Achados (lista unificada)

Origem: **Rev.** = revisão independente de 19/12 (`relatorio-revisao-independente-2026-12-19.md`, arquivos do projeto); **Reval.** = revalidação da nota de 19/12; **Aud.** = auditoria do plano de 20/12.

| Id | Sev. | Achado | Origem | Fatia |
|---|---|---|---|---|
| U1 | Crítico | N/A tira o controle da nota e do bloqueio; o analista não revisa N/A | Rev. C1, Reval. A1 | C1.2 |
| U2 | Crítico | Bloqueio pode nem estar no questionário (tier e framework livres) | Rev. C2, Reval. A6 | C1.3 |
| U3 | Alto | Parcial e evidência fraca não pesam; conclusão sem parecer; confiança só rótulo | Rev. A1, Reval. A2, A3 | C1.2, C1.4 |
| U4 | Alto | Sem piso por domínio; régua igual por tier; domínio sem pergunta some | Rev. A2, Reval. A5, A7 | C1.4; régua igual por tier mantida de propósito (DP-03, D1 2.4b) |
| U5 | Alto | Admin muda o modelo sozinho pela API, inclusive peso e "ativo" dos controles | Rev. A3, Aud. 2.1 | C0.3, D1 2.4 e 2.5 |
| U6 | Alto | Residual e categoria mudam por UPDATE e rebaixam a alçada do aceite | Rev. A4 | C2.1 |
| U7 | Alto | Fornecedor "ativo" sem decisão; decisão não vence | Rev. A5 | C2.2 |
| U8 | Alto | Funções `security definer` ignoram o escopo por área | Rev. A6 | C0.2 |
| U9 | Médio | Conceito e veredito em réguas diferentes | Rev. M6, Reval. A4 | D1 2.4b (069) |
| U10 | Médio | Foto da decisão incompleta e sem hash | Reval. A8, Rev. B1 | C1.5, D1 2.2 |
| U11 | Médio | Analista desmarca crítico e adia reavaliação sozinho | Rev. M1 | C2.2 |
| U12 | Médio | Exceção do CISO segue vigente quando o fornecedor vira crítico | Rev. M2 | C2.2 |
| U13 | Médio | Admin decide o veredito do fornecedor | Rev. M3 | C0.3 |
| U14 | Médio | Achados não saem para N/A, insuficiente e contradiz | Rev. M4 | C2.3 |
| U15 | Médio | Tiering põe dado sensível e acesso privilegiado em Tier 2 | Rev. M5 | C1.1 |
| U16 | Médio | Travas confiam em flags de sessão | Rev. M7 | antes da etapa 5 (C2.1 já resolve em `vendor_risks`) |
| U17 | Baixo | Sem resposta pontuável vira "vetado" em vez de "inconclusivo" | Reval. A10 | C1.4 |
| U18 | Baixo | Veredito sobre nota arredondada | Rev. B3, Reval. A11 | C1.4 |
| U19 | Baixo | Só o admin lê a trilha | Rev. B2 | antes da etapa 5 |
| U20 | Baixo | SPEC desatualizado em pontos de auditoria | Rev. B4 | todas |
| U21 | Baixo | Peso do controle só dentro do domínio; janela do scan externo sem documentação | Reval. A12, A13 | 2.1b e SPEC |

## Os 4 ajustes obrigatórios da auditoria

1. **C0.3 cobre os controles:** o admin perde o `UPDATE` em `score_*`, `org_settings` (mínimo de evidência e SLA) **e nas colunas `weight` e `active` de `controls`**. Controle próprio (`customizado`) segue editável se não for bloqueio nem obrigatório.
2. **N/A não é aceito em bloqueio ou obrigatório aplicável.** O portal tira a opção. Exceção legítima vai pela exceção ao veredito, com CISO ou comitê.
3. **Piso de tiering antes de amarrar o questionário ao tier** (C1.1 antes da C1.3).
4. **Regra de transição (C1.5):** versão da regra gravada na avaliação ao concluir e em cada decisão; relatório das decisões vigentes que mudariam pela regra nova; cada uma é reavaliada ou confirmada por escrito (governança de modelo, ISO/IEC 27001 A.5.36).

## Fatias (11 PRs)

| Fatia | O que faz | Testes que passam a valer |
|---|---|---|
| C0.1 | GitHub Actions com testes Node e SQL; casos da revisão como afirmações | positivos (S00, S11, D02, D04, D07, A01, A02) |
| C0.2 | Escopo nas funções `security definer` + teste de catálogo | P02, P03, catálogo |
| C0.3 | Contenção do admin (modelo, controles, decisão) | D06, K01, D03 |
| C1.1 | Piso de tiering; avaliação desatualizada quando o tier sobe | T01, T01b |
| C1.2 | `control_fails` única; N/A com parecer; sem N/A em bloqueio; parecer obrigatório; confiança limita | S12, S13, S14, S15, D01 |
| C1.3 | Questionário pelo tier do fornecedor; bloqueios sempre incluídos | S03, S07, S08 |
| C1.4 | Desconto, piso por domínio, cobertura, inconclusivo, sem arredondar | S17, inconclusivo, 85,5 |
| C1.5 | Transição: versão da regra e revisão das decisões vigentes | decisão antiga não muda; relatório |
| C2.1 | Risco só por `review_risk` | R02, R03 |
| C2.2 | Ciclo da decisão e alçadas | T02, T03, T04, D05 |
| C2.3 | Achados completos e segunda pessoa | S10 |

Punição dupla (auditoria 3.5) é intencional e documentada: o desconto mede o quanto falta de prova em cada resposta; o limite por confiança impede aprovar quando a prova falta no conjunto. A tela de metodologia (2.1b) vai mostrar um exemplo.
