# Homologação da migração 086 (UX-16, aviso antes de vencer)

Data: 23/12/2026, 11h56 a 12h00 (horário de Brasília). Ambiente: homologação (https://tprm-platform-eta.vercel.app). Só dados sintéticos.
Quem testou: Tanilo, como Administrador, no SQL Editor e na tela.

| Passo | Resultado |
|---|---|
| Rodar a migração 086 no SQL Editor | Ok (11h56). A última linha, `select private.notify_upcoming_expirations()`, devolveu `0`: nenhuma decisão, exceção ou aceite da homologação estava dentro das janelas naquele dia, então nenhum aviso saiu |
| Prova `supabase/tests/086_prova_staging.sql` | Ok, 5 linhas `true` (11h58): aviso aceito no sino; pode sair do e-mail; função existe e é fechada para a equipe; agendamento diário ativo (pg_cron); nenhum aviso para visitante ou auditor |
| Minha conta › Avisos por e-mail | Ok (12h00): a linha nova "Validades chegando" aparece marcada, com o texto "Decisão, exceção ou aceite de risco perto de vencer (60 e 15 dias; aceite: 30 e 7)" |

Observações:
- O aviso no sino só aparece quando algo entrar numa janela (decisão a 60 ou 15 dias, aceite a 30 ou 7 dias). A rotina roda todo dia às 9h20 (horário do banco).
- O caminho completo (quem recebe, título, link e sem repetição) foi testado no banco local antes do merge (teste r61, PR 180).
