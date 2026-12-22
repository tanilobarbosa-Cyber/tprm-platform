# Homologação da UX-3 (migração 078, avisos de aprovação e e-mails com a marca)

**Data:** 22/12/2026, 14h21 a 14h43 (Brasília). **Quem conferiu:** Tanilo, no SQL Editor e no painel de Authentication da homologação, no Gmail e na tela como CISO e como Comitê de riscos (fictícios). **PR:** 156 (merge `346c8b0`).

| Passo | Resultado |
|---|---|
| Rodar `supabase/migrations/20261223000078_avisos_de_aprovacao.sql` | Success, 14h21 |
| Prova `supabase/tests/078_prova_staging.sql` (um SELECT) | 4 linhas, todas `true`, 14h25 |
| Authentication › Emails: modelos **Magic link or OTP** e **Confirm sign up** com `supabase/templates/codigo.html` e assunto "Seu código de acesso à Centerline" | "Successfully updated email template", 14h31 e 14h34 |
| Pedir código no login do fornecedor (`barbosa388+fornecedor@gmail.com`) | E-mail com a marca, código grande e "Nunca pedimos o código por telefone ou mensagem", 14h36 |
| Authentication › SMTP: **Sender name** de "TPRM Platform" para "Centerline" | "Successfully updated settings", 14h38 |
| CISO propõe versão do modelo sobre a M-2026-03 (Continuidade 8→7, Desenvolvimento 4→5), motivo sintético | "Proposta de versão nova enviada ao comitê", 14h41 |
| Comitê abre o sino | "Modelo do scorecard para aprovar: proposta sobre M-2026-03", com o texto de que a decisão é na plataforma, 14h42 |
| CISO cancela a proposta | "Proposta cancelada. O motivo ficou na trilha", 14h43; modelo segue M-2026-03 (hash `743ab265f976`) |

**Achados (corrigidos na UX-3b, migração 079):** abrir um aviso não o marcava como lido; o painel do sino não fechava ao clicar fora; e o aviso de aprovação continuava no sino do comitê depois que a proposta foi cancelada.

Os prints ficam com o Tanilo e não entram no repositório. O código de acesso que apareceu num print vence sozinho em poucos minutos e é de uso único.
