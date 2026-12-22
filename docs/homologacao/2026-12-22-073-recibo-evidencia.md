# Homologação da migração 073 (etapa 5.0a, aplicação: recibo assinado da evidência)

**Data:** 22/12/2026, 09h42 a 10h12 (Brasília). **Quem rodou:** Tanilo. **PR:** 146 (merge `9df68df`).

| Passo | Resultado |
|---|---|
| Rodar `supabase/migrations/20261223000073_recibo_evidencia.sql` no SQL Editor | Success. No rows returned (09h42) |
| Gerar a chave (`select public.rotate_evidence_receipt_key();`) | Gerada às 09h46. As duas geradas antes apareceram em print na conversa e foram trocadas na hora; não valem mais |
| `EVIDENCE_RECEIPT_KEY` no Vercel (`tprm-platform`, Production, tipo Secret) e novo deploy | Deploy Ready com o commit do PR 146. A chave também fica no cofre de senhas do Tanilo, nunca no repositório |
| Prova `supabase/tests/073_prova_staging.sql` | 5 linhas, todas `ok = true` (chave cadastrada sem mostrar o valor; HMAC do banco igual à RFC 4231, vetor 2; registro sem recibo fora da API; com recibo só para usuário logado; link de notificação não sai do site) |
| Teste de tela (analista) | Risco sintético "Teste recibo 073 (sintético)" do Fornecedor Teste E2E encerrado com o PDF `evidencia-teste-recibo-073.pdf`: o servidor conferiu o arquivo, assinou o recibo e o banco registrou |

**Lição de operação:** a saída de `rotate_evidence_receipt_key()` é segredo. Quem roda copia direto para o Vercel e o cofre, sem print. Trocar a chave = rodar de novo e atualizar o Vercel no mesmo momento (até o novo deploy, o envio de evidência fica recusado).

Prints com Tanilo; não entram no repositório.
