# Homologação da UX-8 (Decisões) e da UX-9 (Achados e planos)

**Data:** 22/12/2026, 19h27 (Brasília). **Quem conferiu:** Tanilo, no computador (Edge, tema escuro), como Comitê de riscos (fictício). **PRs:** 165 (UX-8, merge `b59e4e3`) e 166 (UX-9, merge `680d65d`), sem migração.

A UX-8 ficou sem deploy das 18h49 até o merge do PR 166 por causa do limite diário de deploys do plano grátis da Vercel. O PR 166 desligou as prévias nos ramos `claude/*` e o deploy do main levou as duas fatias juntas.

| Passo | Resultado |
|---|---|
| Abrir `/painel/decisoes` | "Decisões" no menu de Terceiros; abas Esperando você (0), Vigentes (15), Vencem em 60 dias (0) e Histórico; "Nenhum pedido esperando" com a explicação de exceção |
| Abrir `/painel/achados` | "Achados e planos" no menu, entre Questionários e Decisões; 43 abertos, 0 vencidos, 0 para validar, 42 com o fornecedor; sem o botão "Novo achado" (o comitê não registra achado); botões "Ver plano" (o comitê não valida nem cobra) |
| Clicar em "Ver plano" do achado EMP-IAM-01 da Eta Telecom | Abriu a ficha da Eta na aba Achados, com a ação "Corrigir: SSO com o IdP corporativo" (fornecedor, prazo 07/01/2027) à vista |

Validar, Cobrar e Novo achado, que são da equipe de TPRM, foram testados no ambiente local (prints no PR 166).

Os prints ficam com o Tanilo e não entram no repositório.
