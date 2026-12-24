# Proposta: tour guiado do visitante na demo

> **Substituída em 24/12/2026** pela 2ª versão, com um caso só (Épsilon) e palpite: veja [ux-telas-centerline.md](ux-telas-centerline.md).

Status: **aprovada por Tanilo em 16/12/2026** e implementada (`lib/demo/tour.ts`, `components/app/demo-tour.tsx`, `supabase/seed/demo_historia.sql`).

Mockup do passo 1: [`../screenshots/tour-visitante-passo1.png`](../screenshots/tour-visitante-passo1.png) (componente real sobre a Visão geral, dados fictícios).

## Objetivo
Quem recebe o convite entende em 2 minutos o que a ferramenta faz, seguindo **uma história**: um fornecedor crítico, do cadastro ao risco encerrado com evidência, até os indicadores.

## Os 5 passos

| # | Tela | O que destaca | Texto curto |
|---|---|---|---|
| 1 | Visão geral (`/painel`) | Ciclo de vida e Riscos no núcleo | Empresa fictícia, dados sintéticos; você é visitante: lê tudo e não altera nada. |
| 2 | Ficha do **Xi Data Center S.A.** | Tier 1, crítico, dado sensível, papel "operador" no ROPA da folha, dono do negócio | Por que este fornecedor é crítico e quem responde por ele. |
| 3 | Risco do Xi no Registro de riscos | Plano de tratamento, dono, prazo pelo SLA | Risco aberto com dono e plano; nada fica "sem dono". |
| 4 | Risco **encerrado com evidência** (fornecedor em offboarding) | Justificativa, certificado de destruição (PDF fictício), quem e quando, trilha | Encerrar exige motivo e evidência; tudo vai para a trilha append-only. |
| 5 | Indicadores (`/painel/indicadores`) | KRI de crítico sem dono = 0, faixas, tendência | Como o programa é medido (ISO 27004 / NIST SP 800-55). Fim: "Rever o tour" fica no menu. |

Controles: **Próximo**, **Voltar**, **Pular tour** e **×** em todos os passos; **Esc** fecha; o tour abre sozinho só no primeiro acesso e volta pelo item **Rever o tour** no menu do usuário.

## Como fica seguro (visitante só leitura)
- **Nenhuma gravação nova:** "já vi o tour" fica no `localStorage` do navegador, não no banco. O visitante continua sem nenhum caminho de escrita (o gatilho que recusa escrita do visitante não muda).
- **Sem biblioteca de terceiros:** componente próprio em React, sem script externo, compatível com a CSP atual (menos cadeia de suprimentos).
- **Só aparece para o papel `visitante`** (e para o admin pelo "Rever o tour", para conferir).
- **Links do tour acham os fornecedores do seed pelo nome** (só `is_demo`, lidos pela RLS do próprio usuário); se o registro não existir, o passo diz "dado de demonstração não encontrado" e segue pela lista.
- Acessibilidade (ISO 9241, já usada no projeto): `role="dialog"` **não modal** (quem lê pode explorar a tela por trás), foco vai para o título do balão a cada passo, teclado, Esc encerra, contraste AA, rolagem sem animação com `prefers-reduced-motion`.

## Dados sintéticos que contam a história
Seed novo `supabase/seed/demo_historia.sql` (só dado fictício, `@example.com`, idempotente), depois do roteiro de promoção:
1. **Xi Data Center S.A.** com dono confirmado (Gerente de TI) e um risco "Restauração de backup da folha sem teste" em tratamento, com plano e prazo.
2. **Teta Segurança Ltda**, já em offboarding no seed, com o risco "Chave de API estática sem rotação" **encerrado pelo admin na tela**, com motivo e o PDF fictício `docs/demo/evidencias/certificado-destruicao-teta.pdf`. Decisão na implementação: o Storage só recebe arquivo pela tela (tipo, tamanho e SHA-256 conferidos), então a evidência e a trilha são as do fluxo real, não um atalho de seed.
3. **Indicadores com tendência:** abrir a tela de Indicadores como admin em 3 dias diferentes gera a série real. Alternativa mais rápida: inserir 3 fotos retroativas pelo SQL Editor marcadas como demo. Recomendo a primeira (série verdadeira, sem fabricar histórico na trilha).

## Ordem sugerida (um passo por vez)
1. Aprovar esta proposta (ou pedir ajustes no texto dos passos).
2. Executar o roteiro de promoção (PR 98) na demo.
3. PR do tour + seed da história, testado na homologação.
4. Promover para a demo com a conferência de sempre.
