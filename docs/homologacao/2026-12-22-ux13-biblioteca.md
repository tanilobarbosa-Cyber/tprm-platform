# Homologação da UX-13, Biblioteca de controles (22/12/2026)

Ambiente: homologação (https://tprm-platform-eta.vercel.app), dados sintéticos. Feito por Tanilo Barbosa às 22h17 (horário de Brasília), como Analista de risco. Os prints ficam fora do repositório; abaixo, o que eles mostram.

| Passo | Resultado |
|---|---|
| Abrir a Biblioteca | Abas Controles (42), Obrigatórios da empresa (5), Prazos de correção e Setor da empresa; tabela com Controle, Assunto, Peso e Normas ligadas ("ISO 27001, NIST CSF, CIS e mais 5"). Ok |
| Abrir a ficha do SSO com o IdP corporativo (EMP-IAM-01) | Pergunta, evidência esperada, "Controle próprio da empresa"; Normas ligadas: nenhuma (controle próprio, correto). "Onde é usado": obrigatório em vigor, que pede aceite de risco; em 5 questionários; 1 achado aberto. Ok |

## Achados

1. **"Vale para" em minúsculas na ficha** ("saas, on-premise / agente, solução de ia, tier 1 e 2"). Corrigido na UX-14: agora sai "Em vigor. Se não cumprir: Pede aceite de risco. Vale para: SaaS, ...".
2. No print da lista, o filtro de norma não tinha sido aplicado (o endereço estava sem `norma=`): faltou clicar em Filtrar. Não é defeito.
