# Padrão de telas

Toda tela nova ou alterada segue este guia. O desenho de referência é [`propostas/centerline/telas-centerline.pdf`](propostas/centerline/telas-centerline.pdf) (70 páginas, aprovado por Tanilo em 21/12/2026). As decisões e a lista completa de melhorias estão em [`propostas/ux-telas-centerline.md`](propostas/ux-telas-centerline.md).

Desde a UX-0a (22/12/2026) o app usa a marca Centerline, as cores de módulo e de nível de risco e o menu por módulo. O menu fica num arquivo só, `lib/nav/menu.ts`: tela nova entra lá, e o teste `tests/menu-titulos.test.mjs` confere que a aba, o h1 e o caminho do topo usam o mesmo nome. Selo de nível de risco ou de aviso usa o texto `text-risk-*-text`, `text-warning-text` ou `text-success-text` sobre o fundo do próprio tom.

## Como nasce uma tela nova

1. **Desenho antes do código.** Se a tela não está no PDF, desenhe primeiro (computador, celular e estados) e peça a aprovação do Tanilo.
2. **Comparar com o mercado** e escrever em uma frase o que a pessoa vem fazer na tela.
3. **Lugar no menu.** Dizer o módulo e o nome. O nome é igual no menu, no título da página, na aba do navegador e no caminho do topo.
4. **Construir** com os componentes de `components/ui/`. Falta um? Crie lá, não dentro da página.
5. **Registrar** o arquivo no inventário, no fim deste guia. Sem isso, o teste do PR falha.
6. **Conferir** a lista abaixo e colocar no PR um print no computador e outro no celular, com dados sintéticos.

## Lista de conferência

**Tarefa**
- [ ] O próximo passo está no topo e só há um botão principal.
- [ ] A lista mostra primeiro o que espera pela pessoa.

**Erro e perda de dados**
- [ ] Erro no envio mantém tudo o que foi digitado (`ActionForm`).
- [ ] Depois de gravar, a mensagem de erro ou de sucesso aparece na vista, mesmo quando o botão fica no fim da página (`FlashMessage` já faz isso).
- [ ] O erro aparece ao lado do campo, e o foco vai para o primeiro erro.
- [ ] O que não tem volta pede confirmação e diz a consequência. O resto não pede.
- [ ] Existem os estados vazio, carregando, erro e sem permissão.

**Avisos e e-mails**
- [ ] Ação que espera outra pessoa gera aviso no sino para ela, nunca para quem pediu.
- [ ] E-mail novo usa `renderEmail` (`lib/email/template.ts`): assunto com o prazo, um botão só, nenhum dado sensível. Aprovar nunca acontece pelo e-mail.
- [ ] Aviso de algo que espera decisão sai do sino quando a decisão acontece; abrir o aviso marca só ele como lido.

**Segurança e trilha**
- [ ] Botão que o papel não pode usar não aparece. Quem barra de verdade continua sendo o banco.
- [ ] Mensagem na tela vem de uma lista fixa no código, escolhida por um código. Nunca de texto recebido. Erro de ação: `redirectWithError` (`lib/flash.ts`) na ação e `FlashMessage` ou `FlashError` na tela; nunca `?erro=`.
- [ ] Devolver, recusar, rebaixar e aceitar exigem motivo, e o motivo vai para a trilha.
- [ ] A tela de acesso não revela se um e-mail está cadastrado.
- [ ] E-mail não leva código no assunto e não aprova nada por link. A aprovação é dentro da plataforma, com login.
- [ ] Dado pessoal só aparece para quem precisa dele (`docs/rbac.md`).

**Texto**
- [ ] Palavras de quem usa. Sem nome de tabela, de migração ou de ferramenta.
- [ ] A mensagem diz o que aconteceu e o próximo passo.
- [ ] "Terceiros" é o módulo, "fornecedor" é o cadastro.
- [ ] Data e hora com `dia()`, `diaHora()` ou `hora()` de `lib/datas.ts`: horário de Brasília, e data sem hora (prazo, validade) no mesmo dia do calendário. Não chame `toLocaleDateString` direto.

**Acessibilidade (WCAG 2.2 AA)**
- [ ] Contraste de 4,5:1 no texto, e nada depende só da cor.
- [ ] Tudo funciona pelo teclado, com foco visível.
- [ ] Tabela larga fica numa caixa `rola-x relative overflow-x-auto`: sombra na borda que tem mais conteúdo e Tab para rolar com as setas (UX-5).
- [ ] Número com palavra usa `plural()` de `lib/plural.ts`: nunca "controle(s)" nem "1 altos" (UX-5).
- [ ] Página com muitos blocos usa abas de `components/ui/abas.tsx` (link `?aba=`, setas do teclado, âncora antiga abre a aba certa), nunca uma página longa com menu de âncoras (UX-7).
- [ ] Botão só com ícone tem nome em texto `sr-only` dentro dele. Em `summary`, nunca só `aria-label`: o VoiceOver do iPhone ignora.
- [ ] Área de clique de 24 px ou mais.
- [ ] A 320 px de largura nada fica cortado; tabela vira cartão ou rola com foco.
- [ ] Não pede de novo o que a pessoa já informou.

**Visual**
- [ ] Cores só dos tokens de `app/globals.css`. As cores de nível de risco servem só para nível de risco.
- [ ] Conferida no tema claro e no escuro.

## O que o teste barra sozinho

`tests/ux-padrao.test.mjs` roda em todo PR, junto de `npm test`.

| Regra | O que falha |
|---|---|
| `data-sem-fuso` | Data ou hora formatada sem `timeZone` |
| `termo-tecnico` | "migração 055", "SQL Editor", "RLS" e parecidos no texto da tela |
| `cor-fora-do-token` | Cor escrita direto na tela |
| Inventário | Página nova fora da tabela deste guia |
| `tests/flash-sem-url.test.mjs` | Ação que põe texto de erro na URL ou tela que lê `?erro=` |

É uma catraca: o que já existia está em `tests/ux-padrao.base.json` e só pode diminuir. Arquivo novo começa com zero. Quem corrige uma tela diminui o número na base. Aumentar a base é exceção e precisa de motivo no PR.

**Limite:** o teste lê o código, não a tela. Para a tela, há o verificador de acessibilidade abaixo. Confirmação, perda de dados e celular continuam na lista de conferência. Nenhum teste automático substitui a passada com leitor de tela.

## Verificador de acessibilidade (axe)

Desde a UX-0b, o job `acessibilidade` do GitHub Actions roda em todo PR:

1. sobe um Supabase **local** com todas as migrações (`supabase/config.jsonc`);
2. cria usuários sintéticos de cada papel, com MFA, e roda as cargas da demo (`scripts/a11y/preparar.sh`);
3. compila o app apontando para esse Supabase e roda o axe nas telas do menu, nas fichas e na Início de cada papel, no tema claro e no escuro (`scripts/a11y/rodar.sh`).

Falha em violação **grave** (serious ou critical) das regras WCAG 2.2 A e AA. O relatório fica no artefato `relatorio-acessibilidade` do job. Tela nova que entra no menu já passa pelo verificador; ficha nova com endereço próprio entra em `scripts/a11y/axe.mjs`.

O modo local só liga com `NEXT_PUBLIC_TPRM_LOCAL_SUPABASE=1`, fora da Vercel e só em `http://127.0.0.1` (teste `tests/a11y-local.test.mjs`). Não há segredo real no GitHub: as chaves são as de exemplo do Supabase local.

**Teste de corte em 320 px (UX-4):** no mesmo job, `scripts/a11y/reflow.mjs` abre as telas públicas, todo o menu do admin e as fichas do analista e do auditor com 320 px de largura. Se a página passar da tela, o PR falha e o relatório `reflow-relatorio.md` diz qual elemento passou. Tabela de dados pode rolar dentro da própria caixa (`overflow-x-auto`, com `relative` para o texto só de leitor de tela não escapar). Em grade, use `[&>*]:min-w-0` para um filho largo não alargar a coluna.

**Teste de papel na tela (UX-1b):** no mesmo job, `scripts/a11y/papeis.mjs` entra como visitante, auditor, dono do risco, CISO, comitê e Encarregado, abre as telas do menu e as fichas e lista os botões de formulários que gravam. Papel só leitura (visitante e auditor) com qualquer botão de gravar falha o PR. Os outros papéis vão para o relatório `papeis-relatorio.md`, para conferir com `docs/rbac.md`. O banco continua sendo quem barra.

Para rodar na sua máquina: `npx supabase start`, depois `bash scripts/a11y/preparar.sh` e `bash scripts/a11y/rodar.sh` (precisa de Docker).

## Componentes de aviso, erro e estado

Ficam em `components/ui/`. Use estes, não crie outro dentro da página.

| Situação | Componente | Regra |
|---|---|---|
| Formulário que grava | `ActionForm` (`components/ui/action-form.tsx`) no lugar de `<form action={...}>` | Erro devolve o que foi digitado; sucesso na mesma página limpa. Senha e arquivo nunca são guardados |
| Deu certo | `FlashMessage` (`ok=`) ou `Alert variant="success" role="status"` | Diz o que foi gravado e onde ficou registrado |
| Precisa de atenção, nada se perdeu | `Alert variant="warning"` | Diz o que fazer |
| Falhou | `Alert variant="destructive" role="alert"`; erro de ação: `FlashError` (lê o cookie de `lib/flash.ts` e mostra uma vez) | Diz o que aconteceu e o próximo passo |
| Campo com erro | `FieldError` + `fieldErrorProps` no campo | Embaixo do campo, ligado por `aria-describedby` |
| Campo barrado pelo navegador (`required`, `minLength`, `type="email"`, `pattern`) | `ValidacaoPt` (`components/app/validacao-pt.tsx`, já no layout raiz) | O aviso sai em português, qualquer que seja o idioma do navegador. Mensagem própria: `data-aviso="..."` no campo. Não chame `setCustomValidity` na página |
| Dois ou mais erros | `ErrorSummary` no topo do formulário | Recebe o foco; cada item leva ao campo |
| Ação sem volta | `ConfirmSubmit` dentro do `<form>` | Diz a consequência; botão com o nome da ação; `confirmVariant="destructive"` só quando apaga, recusa ou corta acesso |
| Lista ou tela vazia | `EmptyState` (em tabela, `as="td"`) | Por que está vazio e o próximo passo, só para quem pode dá-lo |

## Inventário

A coluna Desenho é a página do PDF.

| Tela | Arquivo | Desenho |
|---|---|---|
| Página inicial (UX-15d) | `app/page.tsx`, `components/marca/linha.tsx` | 49 |
| Página não encontrada (pública e no painel) | `app/not-found.tsx`, `app/painel/not-found.tsx`, `app/painel/[...resto]/page.tsx` | 54 |
| Entrar (equipe; três portas na UX-15d) | `app/login/page.tsx`, `components/auth/auth-shell.tsx`, `components/auth/portas.tsx` | 46, 47 |
| Código MFA (UX-15c: Perdi o acesso ao app) | `app/mfa/page.tsx`, `components/auth/mfa-view.tsx` | 46, 47 |
| Esqueci a senha (UX-15c) | `app/login/esqueci/page.tsx`, `components/auth/esqueci-senha.tsx` | 47 |
| Entrar (visitante) | `app/visitante/entrar/page.tsx` | 46 |
| Entrar (fornecedor) | `app/fornecedor/entrar/page.tsx` (109: volta para a tela do aviso, só endereços do portal) | 46 |
| Início do fornecedor (UX-17i1) | `app/fornecedor/page.tsx`, `components/portal/cabecalho.tsx`, `lib/portal/inicio.ts` | 40 |
| Plano de ação do fornecedor (UX-17i1) | `app/fornecedor/acao/[id]/page.tsx`, `components/portal/evidence-form.tsx` (107: o que falta; 108: rascunho na aba, envios anteriores e prazo; 109: gravidade, contestar e retirar o envio), `lib/portal/acao.ts` | 45 |
| Questionário do fornecedor | `app/fornecedor/questionario/[id]/page.tsx` (109: resultado, o que falta corrigir e complementos respondidos) | 41 a 44 |
| Convite do questionário | `app/portal/[token]/page.tsx` | 44, 48 |
| Convite do plano de ação | `app/portal/plano/[token]/page.tsx` | 45, 48 |
| Início (tarefas por papel, UX-6) | `app/painel/page.tsx`, `components/app/inicio.tsx`, `lib/inicio/` | 3 |
| Início do visitante e tour (2ª versão, 24/12/2026) | `app/painel/page.tsx`, `components/app/inicio-visitante.tsx`, `components/app/tour-palpite.tsx`, `components/app/demo-tour.tsx`, `components/app/tour-linha.tsx`, `components/app/tour-fim.tsx` | Desenho próprio de 24/12/2026 (substitui 50 e 51) |
| Indicadores (UX-17h1: Riscos como núcleo) | `app/painel/indicadores/page.tsx`, `components/indicators/nucleo.tsx`, `components/indicators/modulo.tsx`, `lib/indicators/tela.ts` | 30 |
| Detalhe do indicador (UX-17h2: ficha, evolução e onde resolver) | `app/painel/indicadores/[code]/page.tsx`, `components/indicators/evolucao.tsx`, `lib/indicators/detalhe.ts`, `lib/indicators/fotos.ts` (110: dias sem medida e troca de conta) | 31 |
| Solicitações | `app/painel/solicitacoes/page.tsx` (102: aba "Sem resposta" do auditor, avisos e autor da triagem) | 11 |
| Nova solicitação | `app/painel/solicitacoes/nova/page.tsx` (102: acesso, dependência e risco) | 12 |
| Fornecedores (UX-16b: visões, filtros sem botão, ações em lote) | `app/painel/fornecedores/page.tsx`, `components/vendors/filtros-auto.tsx`, `components/vendors/lote.tsx`, `lib/vendors/visoes.ts`, `lib/vendors/lista.ts` | 13 |
| Novo fornecedor (UX-10, em etapas) | `app/painel/fornecedores/novo/page.tsx`, `components/vendors/vendor-wizard.tsx`, `lib/vendors/cadastro.ts` | 7 |
| Editar fornecedor | `app/painel/fornecedores/[id]/editar/page.tsx`, `components/vendors/vendor-editor.tsx` (100: queda de tier vira pedido) | 14 |
| Ficha do fornecedor | `app/painel/fornecedores/[id]/page.tsx`, `components/vendors/tier-drop.tsx` (100: queda de tier), `components/vendors/veto-task.tsx` (101: tarefa do veto), `components/vendors/validade-aceite.tsx` (101: prazo no pedido de aceite), `components/risk/aviso-prova.tsx` (103: mesma prova em dois riscos) | 6 |
| Perfil de risco | `app/painel/fornecedores/[id]/perfil-risco/page.tsx` | 9, 15 |
| Nota externa | `app/painel/fornecedores/[id]/rating-externo/page.tsx` | 16 |
| Ficha da decisão | `app/painel/fornecedores/[id]/decisoes/[decisaoId]/page.tsx` | 59 |
| Decisões (UX-8) | `app/painel/decisoes/page.tsx`, `lib/vendors/decisoes.ts`, `components/vendors/decision-context.tsx` (099: quadro do fornecedor; 106: papel no tratamento e risco de privacidade) | 4 |
| Ficha do risco (UX-11) | `app/painel/riscos/[id]/page.tsx`, `lib/riscos/ficha.ts`, `components/risk/decidir-risco.tsx` (097: queda e encerramento), `components/vendors/actions-section.tsx` (106: plano de ação do risco sem fornecedor), `components/risk/propostas.tsx` e `components/vendors/action-evidence-form.tsx` (107: propostas do dono, arquivo e entrega parcial) | 27 |
| Achados e planos (UX-9) | `app/painel/achados/page.tsx`, `app/painel/achados/csv/route.ts`, `lib/vendors/achados.ts` | 5 |
| Novo achado (UX-9) | `app/painel/achados/novo/page.tsx` | 5 (botão "Novo achado") |
| Avaliações | `app/painel/avaliacoes/page.tsx` | 17 |
| Revisão da avaliação | `app/painel/avaliacoes/[id]/page.tsx` | 8 (e o pedido de complemento da página 43; na UX-14c, "Pedir complemento" em cada pergunta e barra fixa de envio) |
| Questionários (UX-17f) | `app/painel/questionarios/page.tsx`, `lib/questionarios/modelos.ts` | 18 |
| Montar questionário (UX-17f2) | `app/painel/questionarios/montar/page.tsx`, `lib/questionarios/montar.ts`, `components/questionarios/normas-form.tsx` | 19 |
| Enviar questionário (UX-17f3) | `app/painel/questionarios/[id]/page.tsx`, `lib/questionarios/enviar.ts`, `components/questionarios/quem-responde.tsx`, `components/questionarios/baixar-pdf.tsx` | 20 |
| Operações (ROPA) (UX-17g) | `app/painel/privacidade/ropa/page.tsx`, `app/painel/privacidade/ropa/csv/route.ts`, `lib/privacy/ropa-lista.ts`, `lib/privacy/ropa-carregar.ts` (105: triagem a refazer, transferência por definir) | 21 |
| Nova operação (UX-17g3) | `app/painel/privacidade/ropa/nova/page.tsx`, `components/privacy/ropa-wizard.tsx`, `components/privacy/transfer-fields.tsx`, `lib/privacy/paises.ts`, `lib/privacy/ropa-nova.ts` (105: países, mecanismo legal e situação) | 23 |
| Ficha da operação (UX-17g2) | `app/painel/privacidade/ropa/[id]/page.tsx`, `components/privacy/ropa-form.tsx`, `lib/privacy/ropa-lista.ts` (105: o que foi conferido, encerrar e reabrir) | 22 |
| Triagens de RIPD (UX-17g4) | `app/painel/privacidade/ripd/page.tsx`, `lib/privacy/ripd-lista.ts` (104: devolvida e substituída) | 24 |
| Triagem de RIPD (UX-17g5) | `app/painel/privacidade/ripd/[id]/page.tsx`, `components/privacy/ripd-editor.tsx` (104: conclui com o que está na tela, devolução, autoria e condição) | 25 |
| Registro de riscos | `app/painel/riscos/page.tsx`, `lib/riscos/lista.ts`, `lib/riscos/filtro.ts` (111: número fixo, busca, filtros e "Criar plano") | 26 |
| Aceites de risco | `app/painel/riscos/aceites/page.tsx` (101: aviso de prazo; 103: parecer do CISO, participantes e ata, condição, outros riscos e confirmação) | 28 |
| Carta de aceite | `app/painel/riscos/aceites/[id]/carta/page.tsx` (103: parecer, participantes, ata e condições) | 59 |
| Apetite de risco | `app/painel/riscos/apetite/page.tsx` | 29 |
| Biblioteca de controles | `app/painel/biblioteca/page.tsx` | 32, 33 |
| Ficha do controle | `app/painel/biblioteca/[codigo]/page.tsx` | 32 (botão Abrir; sem página própria no desenho) |
| Modelo do scorecard (UX-17h3: em uso, propostas e versões; UX-17h4: proposta com simulação) | `app/painel/modelo-scorecard/page.tsx`, `components/scorecard/model-proposal-form.tsx`, `lib/vendors/scorecard-model.ts` | 34, 35 |
| Trilha de auditoria | `app/painel/trilha/page.tsx` | 36 |
| Áreas e pessoas (UX-15c: leitura primeiro, Editar por linha) | `app/painel/areas/page.tsx` | 37 |
| Visitantes da demo (UX-17h5: com acesso, convites e encerrados) | `app/painel/visitantes/page.tsx`, `components/app/mensagem-convite.tsx`, `lib/visitantes.ts` | 38 |
| Minha conta (UX-15 e UX-15b: Segurança, Avisos por e-mail, Aparência e Meu papel) | `app/painel/conta/page.tsx`, `app/painel/conta/actions.ts`, `components/conta/seguranca.tsx`, `components/conta/aparencia.tsx`, `lib/conta/papeis.ts`, `lib/conta/avisos.ts` | 39 |
| Aprovações (só redireciona para Aceites) | `app/painel/aprovacoes/page.tsx` | não se aplica |

**Telas aprovadas que ainda não existem:** nenhuma da prioridade 1 a 3 (Minha conta, página 39, entrou na UX-15). As páginas 61 a 68 são etapas futuras.
