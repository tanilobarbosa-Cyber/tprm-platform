# Homologação da migração 072 (etapa 5.0a, banco)

**Data:** 22/12/2026, 08h54 (Brasília). **Quem rodou:** Tanilo, no SQL Editor da homologação. **PR:** 145 (merge `3b3eb96`).

| Passo | Resultado |
|---|---|
| Rodar `supabase/migrations/20261223000072_correcoes_revisao_externa.sql` | Success. No rows returned |
| Prova `supabase/tests/072_prova_staging.sql` | 8 linhas, todas `ok = true` |

Valores da prova:

| Item | Valor |
|---|---|
| Tabelas com TRUNCATE para os papéis da API | 0 |
| RLS forçado na Privacidade e TRUNCATE travado nas sensíveis | 7 de 7 |
| Riscos e achados sem linha de base | 0 e 0 |
| Parecer no N/A de pergunta de entrada em todo tier | sim |
| Peso e ativo dos controles travados | sim |
| Funções de teste (`t_*`) na homologação | 0 (confirma que o G-02 era falso positivo) |
| Funções de prazo ainda em UTC | 0 |
| Modelo vigente | M-2026-03, hash 743ab265f976, confere (a 072 não mudou o hash) |

Prints com Tanilo; não entram no repositório.
