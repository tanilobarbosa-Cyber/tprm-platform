# Proposta: identidade Centerline e revisão de UX da jornada do visitante

Status: **aprovada por Tanilo em 20/12/2026.** Aplicada no app na UX-0a (22/12/2026): símbolo, nome, ícone, IBM Plex e cores. Repositório e endereço da demo: decisão à parte.

> **Atualização de 21/12/2026:** o desenho de todas as telas, o menu e as fatias de aplicação estão em [`ux-telas-centerline.md`](ux-telas-centerline.md). A troca entra em fatias dentro da etapa 5.3, e não em um PR só.

## Decisões

- **Posicionamento:** a plataforma vira um guarda-chuva de GRC, com TPRM como primeiro módulo. É **só portfólio**: sem venda, sem plano comercial, sem registro de marca. Isso também mantém o uso dentro do plano Hobby da Vercel (não comercial).
- **Nome:** **Centerline**, assinatura "Centerline · GRC". Ideia: risco e privacidade no centro da linha; terceiros e indicadores alinhados a eles.
- **Módulos (só no visual, não são URLs):** `centerline.vendors` (Terceiros/TPRM), `centerline.privacy` (Privacidade), `centerline.risk` (Riscos) e `.metrics` (Indicadores).
- **Checagem de nome (20/12/2026):** nenhuma empresa ou produto de GRC chamado Centerline encontrado no GitHub e na web; há empresas de outros setores com o nome. Nomes descartados por colisão: RiskGraph (fintech de risco), Custodian (Cloud Custodian), Keel (Keel GRC), entre outros.

## Identidade visual

Brand book completo (tokens, cores, tipografia, uso do logo): https://claude.ai/artifact/LZpvw1Vixe9tE2y8Kwe2kV

| Peça | Arquivo |
|---|---|
| Símbolo | [`centerline/centerline-mark.svg`](centerline/centerline-mark.svg) |
| Símbolo monocromático | [`centerline/centerline-mark-mono.svg`](centerline/centerline-mark-mono.svg) |
| Logotipo | [`centerline/centerline-wordmark.svg`](centerline/centerline-wordmark.svg) |
| Assinatura de módulo | [`centerline/centerline-risk-lockup.svg`](centerline/centerline-risk-lockup.svg) |

- **Símbolo:** placa grafite com uma linha central e três nós; o nó do centro tem anel teal (risco + privacidade).
- **Cores:** teal `#0f766e` (escuro: `#2dd4bf`) como marca e Terceiros; Privacidade `#4f46e5`; Riscos `#0369a1`; Indicadores `#7c3aed`. As cores de nível de risco (baixo `#15803d`, médio `#b45309`, alto `#c2410c`, crítico `#b91c1c`) ficam **reservadas só para nível de risco**, nunca para módulo ou decoração.
- **Tipografia:** IBM Plex Sans e IBM Plex Mono (licença OFL, Google Fonts).
- **Temas:** claro e escuro com os mesmos tokens; foco sempre visível com a cor da marca.

## Mockups aprovados

| Tela | Mockup |
|---|---|
| Início, antes do login | [`centerline/mockup-1-inicio.png`](centerline/mockup-1-inicio.png) |
| Login com escolha de acesso (Equipe, Visitante, Fornecedor) | [`centerline/mockup-2-login.png`](centerline/mockup-2-login.png) |
| Visão geral com tour e trilha recente | [`centerline/mockup-3-visao-geral-tour.png`](centerline/mockup-3-visao-geral-tour.png) |
| Fim do tour com próximos passos | [`centerline/mockup-4-fim-do-tour.png`](centerline/mockup-4-fim-do-tour.png) |

Todos com dados sintéticos.

## Revisão de UX da jornada do visitante

Relatório completo: https://claude.ai/artifact/Aa5ZqA1NXeFU6NZ7NxWijh

**Prioridade 1, no PR da etapa 5 junto da marca:**
- Esconder do visitante os itens "em breve" do menu e os botões de ação que ele não pode usar (hoje aparecem e são recusados).
- `loading.tsx`, `error.tsx` e `not-found.tsx` nas rotas (hoje não existem).
- Filtros aplicam sozinhos, sem botão "Filtrar".
- Aviso de privacidade da demo, linkado no login (o que é coletado do visitante, por quanto tempo, base legal).
- Lista de funcionalidades da página inicial atualizada (hoje mostra "KPIs e KRIs" como em construção).
- Imagem Open Graph para o link compartilhado no LinkedIn.
- Prints do README e de `docs/screenshots` refeitos com a marca nova (e sem o selo de desenvolvimento do Next.js).

**Prioridade 2 e 3 (depois da demo):** recibo para o fornecedor ao enviar, resumo para quem aprova, glossário, termos consistentes, aviso antes de a sessão expirar, busca global, relatório em PDF e medir o uso do tour.

## Impacto técnico da troca de nome

Pequeno e sem banco: título em `app/layout.tsx`, `components/brand.tsx`, `app/icon.svg`, variáveis de cor em `app/globals.css`, página inicial, README e prints. Nome do repositório e URL da demo ficam como estão até decisão separada.

## Riscos apontados

- Licença: decidida em 21/12/2026, **Apache-2.0** com `NOTICE` (crédito ao autor) e nota de que a marca Centerline não é licenciada. Análise: https://claude.ai/artifact/XWztHBjwNLM3mXxBagPvyb
- O aviso de privacidade precisa existir antes de abrir o convite ao visitante (LGPD, art. 9º: transparência).
