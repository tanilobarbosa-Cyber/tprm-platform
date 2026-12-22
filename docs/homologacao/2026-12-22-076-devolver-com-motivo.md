# Homologação da UX-1b (migração 076, devolver com motivo)

**Data:** 22/12/2026, 12h53 a 13h01 (Brasília). **Quem conferiu:** Tanilo, no SQL Editor da homologação e na tela como fornecedor e como analista de TPRM (fictícios). **PR:** 153 (merge `fd22cae`).

| Passo | Resultado |
|---|---|
| Rodar `supabase/migrations/20261223000076_devolver_com_motivo.sql` | Success |
| Prova `supabase/tests/076_prova_staging.sql` (um SELECT) | 5 linhas, todas `true` |
| Fornecedor Teste E2E (sintético), no portal: enviar o questionário respondido | "Questionário enviado. Obrigado!"; respostas só leitura |
| Analista: Devolver ao fornecedor com o motivo "Falta a evidência do controle de backup (teste sintético)." | Mensagem verde de devolução; a avaliação volta para "Em andamento"; a URL só tem `?ok=revisao_devolver` |
| Fornecedor: abrir o questionário de novo | Aviso amarelo no topo com o motivo da devolução |

Observação: o card "Reenviar link" da avaliação ainda fala em "link novo"; desde a S1 o fornecedor entra por login. Ajuste na UX-3.

Print com Tanilo; não entra no repositório.
