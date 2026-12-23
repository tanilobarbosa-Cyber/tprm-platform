# Homologação da 091 e da UX-17f2: Montar questionário em etapas (23/12/2026)

Migração 091 (PR 188, merge em 23/12/2026). Feito por Tanilo na homologação, como Administrador (horário de Brasília). Só dados sintéticos.

| Passo | Horário | Resultado |
|---|---|---|
| Rodar `20261223000091_previa_obrigatorias.sql` no SQL Editor | 16h26 | Success. No rows returned |
| Rodar a prova `supabase/tests/091_prova_staging.sql` | 16h31 | 4 linhas, todas `true` |
| Questionários > Dados pessoais > Enviar | 16h33 | Etapa 1, "Sem fornecedor. Modelo: Dados pessoais." |
| Escolher Épsilon Analytics Ltda e Continuar | 16h33 | Etapa Normas, "Para Épsilon Analytics Ltda, Tier 2, Troca de arquivos."; ISO/IEC 27001 e LGPD sugeridas e marcadas; 26 perguntas, 1 obrigatória da empresa incluída |
| Marcar PCI DSS | 16h33 | 27 perguntas, 38 repetidas unidas, PCI DSS com 84% |
| Marcar NIST CSF e SOC 2 | 16h34 | Continua com 27 perguntas e passa a 76 repetidas unidas: os controles dessas normas já estavam no questionário (biblioteca unificada) |
