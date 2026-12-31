# Centerline · GRC

> Antes chamada TPRM Platform. Nome e identidade aprovados em 20/12/2026 ([proposta](docs/propostas/identidade-centerline.md)); o repositório e o endereço da demo mantêm o nome antigo por enquanto.

**Gestão de risco de terceiros (Third-Party Risk Management) de ponta a ponta**, da solicitação de contratação à carta de aceite de risco assinada, com as regras de GRC aplicadas no banco de dados e trilha de auditoria em cada decisão.

Projeto de portfólio de [Tanilo Barbosa](https://github.com/tanilobarbosa-Cyber), Analista Sênior de Segurança da Informação (GRC, Privacidade, IAM e TPRM), construído com o Claude Code e hospedado só em planos gratuitos. Certificações: EXIN ISFS e EXIN PDPF; cursando o PDPP.

> **Só dados sintéticos.** Nenhum fornecedor, documento ou dado real de empregador é usado neste repositório ou no app publicado, nem "anonimizado". E-mails de demonstração usam apenas `@example.com`, e o banco recusa outro domínio em dados de demonstração.

## Por que construí

Trabalho com Segurança da Informação há quase 7 anos, primeiro em IAM (consultoria e banco) e hoje com GRC, riscos de terceiros e privacidade em setor regulado. Os problemas que esta plataforma ataca são comuns em qualquer área de GRC: questionário genérico, aceite de risco sem validade e decisão sem rastro.

Este projeto mostra, com código e regra testada, como eu estruturaria esse ciclo. Nada aqui vem de empregador: o método foi escrito a partir de normas públicas (ISO/IEC 27001 e 27036, NIST CSF 2.0, LGPD) e todos os dados são sintéticos.

Três ideias guiam tudo: quem propõe não aprova; a regra é garantida pelo banco, não pela tela; e a IA sugere, mas a decisão de risco fica com uma pessoa.

![Menu por módulos](docs/screenshots/menu-desktop.png)

## O problema

Em muitas empresas, o TPRM vive em planilhas e e-mails: o questionário é genérico, a evidência "comprova" só porque alguém anexou um PDF, o aceite de risco é um "ok" no e-mail sem validade, e ninguém consegue mostrar ao auditor **quem decidiu o quê, quando e com base em quê**.

Esta plataforma mostra como seria um ciclo de TPRM em que:

- o **método** é explícito (tier, severidade, SLA, alçada e apetite são regras escritas e testadas);
- a **segregação de funções** é aplicada pelo banco, e não pela boa vontade da tela;
- toda decisão deixa **rastro imutável**;
- a IA **sugere** e a pessoa **decide** (a análise de evidência por IA é o próximo incremento; hoje quem classifica a evidência é o analista).

## O que a plataforma faz

| Etapa do ciclo | Funcionalidade |
|---|---|
| Planejamento e inventário | Solicitação de contratação, dono automático, cadastro de fornecedores, tier calculado no banco, fornecedor crítico confirmado por pessoa, papel do fornecedor no tratamento de dados pessoais (operador, suboperador, controlador) |
| Due diligence | Biblioteca de controles multi-framework, questionário por tier e setor (amarrado ao tier do fornecedor, com os controles de bloqueio sempre incluídos), portal do fornecedor (link mágico e login por código), evidências em arquivo |
| Avaliação e decisão | Revisão com checklist, nota externa (de fora para dentro), scorecard quantitativo e qualitativo com exceção governada |
| Tratamento | Achados com SLA, plano de ação com validação independente, risco alvo e revisão periódica |
| Núcleo de riscos | Registro único de riscos, apetite por categoria, aceite com alçada e validade, carta de aceite congelada |
| Transversal | Notificações e e-mail, trilha de auditoria append-only, menu por módulos (Fornecedores, Privacidade, Riscos, Configuração) |

### Fornecedores, tiering e dono automático

| Lista de fornecedores | Detalhe com matriz 5×5 |
|---|---|
| ![Fornecedores](docs/screenshots/i1-fornecedores.png) | ![Detalhe](docs/screenshots/i1-fornecedor-detalhe.png) |

| Solicitação de contratação | Dono transferido no desligamento |
|---|---|
| ![Solicitações](docs/screenshots/i1c-solicitacoes.png) | ![Dono transferido](docs/screenshots/i1c-dono-transferido.png) |

- **Toda contratação começa numa solicitação.** Quem pede vira o dono de negócio do fornecedor; se não puder ser dono, o gestor da área assume. Cada risco novo herda o dono do fornecedor.
- **Tier calculado no banco** (trigger), nunca no navegador, com próxima reavaliação por tier. Piso de Tier 1 (migração 052): dado sensível em volume médio ou alto, ou acesso lógico a sistemas internos. Se o tier sobe depois do questionário, a avaliação fica **desatualizada** e só aceita veredito vetado até a reavaliação.
- **Integração entre sistemas** (migração 030): o cadastro pergunta se o sistema do fornecedor vai se integrar aos sistemas internos. Responde o analista e também o fornecedor no portal; vale a resposta mais conservadora. "Sim" sobe o tier pelo pior cenário (API, conector, VPN, agente, banco...); em aberto, o tier fica provisório. Nada trava: concluir com a pergunta em aberto pede motivo auditado, e divergência vira achado.
- **Queda de tier com dupla checagem** (migração 100): subir o tier pede só o motivo; reduzir vira pedido, e só o CISO aprova.
- **Fornecedor crítico** é separado do tier: o sistema sugere e uma pessoa confirma com justificativa. É reavaliado todo ano, e só o comitê tira a marca (migração 100).
- **Validade que acompanha o risco** (migração 101): a decisão vale até a reavaliação, o fim da exceção, o último prazo do plano ou o primeiro aceite a vencer, o que chegar primeiro.
- **Veto com consequência** (migração 101): vetar abre uma tarefa para o dono de negócio restringir o uso ou sair em 15 dias, e o que foi feito fica na trilha.
- **Pedido de contratação que já ajuda a classificar** (migração 102): quem pede diz o acesso, a dependência do negócio e o risco que a contratação ajuda a tratar. Quem pede não faz a triagem, o que foi declarado fica como foi enviado, e todo fornecedor nasce com dono de negócio.
- **Aceite de risco com parecer e ata** (migração 103): no risco de segurança acima do limite, o comitê só aprova depois do parecer escrito do CISO, que orienta e não veta. O comitê registra participantes e ata, a condição vira ação com dono e prazo, e a recusa volta para quem pediu com o motivo.
- **Triagem de RIPD sem surpresa** (migração 104): o que o Encarregado vê na tela é o que fica gravado. A triagem pode voltar com perguntas, mostra se a mesma pessoa preencheu e concluiu, e a mais nova substitui a anterior sem abrir o mesmo risco duas vezes.
- **Operações de dados com começo, revisão e fim** (migração 105): transferência para fora do Brasil pede país e mecanismo legal, e "não sei" vira pendência. A revisão guarda quem fez e o que conferiu, uma mudança importante pede nova triagem de RIPD, e o encerramento registra o destino dos dados.
- **Risco de privacidade com dono, prazo e plano** (migração 106): o alto risco achado na triagem de RIPD nasce com prazo, avisa o dono e recebe ações na própria ficha. Quem decide sobre um fornecedor vê os riscos das operações em que ele participa, e precisa ter definido o papel dele no tratamento dos dados.
- **O dono do risco propõe, o analista decide** (migração 107): o dono recebe o aviso do risco, propõe a ação e o prazo, anexa a prova e diz o que ainda falta. A parte entregue é validada e o resto vira outra ação, sem fechar o achado antes da hora.
- **Cada entrega da correção fica guardada** (migração 108): texto, arquivos e resposta do analista. O texto devolvido não volta igual, e correção sem arquivo só vale com o motivo escrito de quem valida.
- **O fornecedor vê o resultado e pode contestar** (migração 109): o portal mostra o resultado, a validade e o que falta corrigir, sem a nota nem o parecer interno. A contestação tem motivo, resposta do analista e registro na trilha.
- **Indicadores que contam o que falta** (migração 110): tratamento vencido e aceite sem alçada entram na conta, e a medida do dia é gravada sozinha. Quando uma fórmula muda, a evolução recomeça, para não parecer melhora ou piora.
- **Todo risco tem um número que não muda** (migração 111): `RISCO-012` é o mesmo risco na lista, na matriz, na carta de aceite e no CSV. O registro tem busca e filtros por dono, área e assunto, e aponta o risco que diz "tratar" sem ter nenhuma ação.
- **Desligamento:** ao desativar uma pessoa, o acesso cai na hora e os fornecedores e riscos dela vão para o gestor da área, com alerta "dono transferido" até alguém confirmar.

### Avaliações: biblioteca, questionário e portal do fornecedor

| Biblioteca com crosswalk | Montar questionário |
|---|---|
| ![Biblioteca](docs/screenshots/i2-biblioteca.png) | ![Montar](docs/screenshots/i2-montar-questionario.png) |

| Acompanhamento | Portal do fornecedor |
|---|---|
| ![Acompanhamento](docs/screenshots/i2a-acompanhamento.png) | ![Portal](docs/screenshots/i2a-portal-fornecedor.png) |

- **Uma pergunta, vários frameworks:** o questionário junta controles sem repetir pergunta (ex.: ISO 27001 + CMN 4.893 + LGPD em tier 2 SaaS = 32 perguntas no lugar de 77). O questionário salvo fica congelado, mesmo se a biblioteca mudar.
- **Profundidade por tier e por setor:** o setor da empresa (financeiro, pagamentos, energia, saúde, seguros, telecom) e as marcações do fornecedor (cartão, OT/SCADA, saúde, nuvem relevante) puxam as normas certas.
- **Portal do fornecedor:** login por código enviado ao e-mail. O link do convite (token de 244 bits guardado só como hash SHA-256) não dá acesso sozinho: leva a esse login (migração 055), então toda resposta fica na trilha com a pessoa. O fornecedor não acessa tabelas, só funções que filtram pela própria empresa.
- **Regras no banco:** Sim/Parcial exigem evidência, N/A exige justificativa técnica e não vale em controle de bloqueio ou obrigatório (migração 053), concluir exige parecer do analista (inclusive sobre o N/A), prazo mínimo de 3 dias, prorrogar e cancelar exigem justificativa.
- **Nota externa:** análise de fora para dentro (e-mail, TLS, cabeçalhos, superfície, DNSSEC), com rodada semanal automática, comparada com o que o fornecedor declarou.
- **Controles obrigatórios da empresa** (migrações 031 a 033): a empresa marca controles da biblioteca como obrigatórios (ex.: SSO com o IdP corporativo, MFA, segregação de perfis, dados no Brasil), por tipo de solução, tier, dado pessoal e integração. Eles vão para o topo do questionário. Efeito **eliminatório** (não aprova) ou **exige aceite** (só aprova com aceite de risco pela alçada). Quem propõe não aprova; a lista pode ser vazia, como decisão registrada. Mudança na lista vira lacuna para quem já foi aprovado, nunca reprovação automática.
  - **Na prática:** um fornecedor com nota 95 e sem MFA administrativo aparece como "Bloqueado: controle obrigatório", e o banco recusa a aprovação.
- **Scorecard:** nota do questionário com pesos por domínio, divergência entre declarado e externo, e exceção ao veredito que só quem tem alçada aprova. Os pesos, as faixas e os bloqueios em uso ficam visíveis em Configurações › Modelo do scorecard. Desde a migração 065, cada decisão grava a versão do modelo (M-2026-01) e o hash SHA-256 dos pesos usados, e a foto da decisão não muda depois. A ficha da decisão (066) mostra quem decidiu e aprovou e com base em quê. Desde a 067, versão nova do modelo só nasce pelo fluxo: o CISO propõe com motivo e o comitê aprova ou recusa, nunca quem propôs. Desde a 068, as tabelas do modelo recusam mudança direta, inclusive pelo SQL Editor. Desde a 069, conceito e veredito usam a mesma régua (A = aprovado, B = condicional B, C = condicional A). Desde a 070, o valor do "Sim" sem evidência, o mínimo de evidência e a cobertura mínima também mudam só pelo fluxo. Desde a 071, o comitê revisa o modelo ao menos uma vez por ano (versão nova ou revisão sem mudança), e o indicador TPRM-11 acusa quando passa do prazo. Desde a 099, fornecedor Tier 1 ou crítico só é aprovado com assinatura de outra pessoa, e aprovar com risco acima do limite vira exceção com validade.

### Achados e plano de ação

- Ao concluir a revisão, cada resposta "Não" ou "Parcial" vira um **achado** com severidade calculada pelo peso do controle e pelo tier.
- **Prazo pelo SLA da severidade** (crítico 15 dias, alto 30, moderado 90, baixo 180). O prazo só muda por prorrogação com motivo, e da segunda em diante o CISO aprova. Achado fechado não muda: reabrir pede motivo e guarda o encerramento anterior.
- **Plano de ação:** quem envia a evidência ou é dono da ação **não a valida**. A validação exige checklist e parecer, e o achado só encerra com ação validada.
- O fornecedor vê só título, prazo e status das ações dele no portal, nunca a descrição do achado, os riscos ou as notas internas.

### Núcleo de riscos: apetite, alçada e carta de aceite

| Fila do aprovador | Aceite com dois níveis |
|---|---|
| ![Aprovações](docs/screenshots/i1b-aprovacoes.png) | ![Alçada](docs/screenshots/i1b-aceite-alcada.png) |

| Risco residual | Quem assina | Validade máxima |
|---|---|---|
| 1–9 | Dono do risco | 12 meses |
| 10–16 | Dono + CISO | 6 meses |
| 20–25, fornecedor crítico **ou acima do apetite da categoria** | Dono + comitê | 3 meses |

- **Registro único de riscos:** cada módulo (TPRM hoje; privacidade, IA e acessos depois) é uma origem do mesmo registro, com o mesmo método (probabilidade × impacto, inerente, residual e alvo).
- **Apetite de risco por categoria**, versionado: o CISO propõe e o comitê aprova (nunca quem propôs).
- **Aceite com validade real:** uma rotina diária vence o aceite e devolve o risco para revisão. Residual que sobe, fornecedor que vira crítico ou apetite que baixa anulam o aceite que não cobre mais o risco.
- **Carta de aceite congelada:** na última assinatura o banco gera um snapshot JSON com SHA-256 (risco, apetite, condições, validade, quem pediu e quem assinou cada nível), que não pode ser editado nem apagado.

### Login com MFA e menu por módulos

| Login | MFA obrigatório (modo escuro) | Menu no celular |
|---|---|---|
| ![Login](docs/screenshots/depois-login.png) | ![MFA](docs/screenshots/depois-mfa-verificacao-escuro.png) | ![Menu no celular](docs/screenshots/menu-celular.png) |

## Arquitetura

```mermaid
flowchart LR
  U[Usuário interno<br/>senha + MFA TOTP] --> V[Next.js na Vercel<br/>App Router, rotas de servidor]
  F[Fornecedor<br/>convite + código por e-mail] --> V
  V -->|chave publicável + JWT do usuário| S[(Supabase Postgres<br/>RLS, triggers, funções)]
  V --> ST[Supabase Storage<br/>bucket privado de evidências]
  V -.->|planejado| G[API do Gemini<br/>nível gratuito, planejado]
  C[Vercel Cron] --> V
  P[pg_cron] --> S
  V -->|SMTP, fila no banco| E[E-mail]
```

| Camada | Tecnologia |
|---|---|
| Front e back-end | Next.js (App Router) na Vercel Hobby; Tailwind CSS e componentes no padrão shadcn/ui; modo claro e escuro; acessibilidade WCAG 2.2 AA |
| Banco, autenticação e arquivos | Supabase Free (Postgres, Auth com MFA, Storage) |
| Regras de negócio | No Postgres: RLS, triggers e funções `security definer` com testes SQL em `supabase/tests` |
| Rotinas | `pg_cron` (vencimento de aceite, aviso antes de vencer e medida diária dos indicadores) e Vercel Cron (fila de e-mail e nota externa semanal) |
| IA (planejada) | API do Gemini no nível gratuito, atrás de uma interface única para trocar de modelo |

**Por que as regras ficam no banco:** a tela pode ser contornada, o banco não. Tier, SLA, alçada, segregação de funções, validade do aceite e imutabilidade da trilha são aplicados por triggers e funções, então valem para qualquer cliente que fale com a API.

## Decisões de segurança

| Controle | Como foi feito |
|---|---|
| Autenticação forte | MFA TOTP obrigatório (AAL2) para usuários internos |
| Autorização | RLS em todas as tabelas, políticas por papel; o fornecedor não tem acesso direto a tabelas |
| Segregação de funções | No banco: quem registra o risco ou pede o aceite não assina; ninguém assina dois níveis; quem propõe o apetite não aprova; quem envia a evidência não valida; admin não decide risco de negócio |
| Mínimo privilégio de chaves | Só a chave publicável no navegador; o servidor **não tem** a chave `service_role`; a fila de e-mail usa uma chave própria cujo hash fica no banco |
| Segredos | Só em variáveis de ambiente da Vercel (tipo Secret); `.env*` fora do Git; `.env.example` lista só os nomes; push protection do GitHub ativo; build bloqueado se uma chave secreta for exposta como variável pública |
| Cadastro fechado | Auth Hook recusa criação de conta que não seja contato ativo de fornecedor ou e-mail liberado pelo admin |
| Evidências | Bucket privado, tipo real checado pelos primeiros bytes, SHA-256 gravado, arquivo imutável, download só por link assinado de 60 segundos |
| Tokens do portal | Só o hash SHA-256 é guardado; expiram; reenviar revoga o anterior; resposta igual para link errado, vencido ou antigo |
| Cabeçalhos HTTP | HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; portal com `no-referrer`, `noindex` e sem cache |
| IA (planejada) | Só no servidor, com rate limit; evidência tratada como dado (proteção contra prompt injection); saída validada por schema; a IA nunca define a nota final |
| Direitos autorais | ISO, SOC 2, CIS e PCI aparecem só por ID e título próprio; `npm run check:copyright` roda antes de todo build e bloqueia o deploy |

### Trilha de auditoria

- `audit_log` **append-only**: triggers gravam o antes e o depois de cada mudança, e ninguém tem `UPDATE` ou `DELETE` na tabela, nem o admin.
- Trocar dono, mudar severidade, prorrogar prazo, validar ação, aprovar exceção e assinar aceite exigem justificativa, que vai para a trilha.
- Assinaturas e cartas de aceite não podem ser editadas nem apagadas. Quem pediu, decidiu ou assinou não pode ser apagado, só desativado.
- O portal do fornecedor aparece na trilha como `fornecedor_portal`, separado dos usuários internos.

### Riscos aceitos e registrados

| Risco | Decisão |
|---|---|
| Nível gratuito do Gemini pode usar as entradas para melhorar produtos do Google | Aceitável **só** porque os dados são sintéticos |
| Supabase Free sem backup e com pausa após 7 dias sem uso | Migrações e seeds recriam tudo |
| Região `us-east-1` | Ok para dados sintéticos; com dado real seria `sa-east-1` e análise de transferência internacional (LGPD art. 33) |
| Sem logout por inatividade (RA-01) | Recurso do Supabase Pro; compensado por MFA, RLS, trilha append-only, cadastro fechado e dados sintéticos. Ficha na seção 7.1 do SPEC |
| Sem proteção de senha vazada no login com senha (RA-02) | Recurso do Supabase Pro; compensado por MFA obrigatório, rate limit do Auth e cadastro fechado. Ficha na seção 7.2 do SPEC |
| Limitações da trilha de auditoria (RA-03) | Ação pelo SQL Editor aparece como `postgres`, sem a pessoa, e tentativa recusada por uma trava não fica registrada (a transação é desfeita). Compensado por SQL Editor só do dono com MFA, travas no banco e trilha append-only com antes e depois. Ficha na seção 7.3 do SPEC |
| Remetente Gmail pode cair no spam | Domínio próprio com SPF, DKIM e DMARC fica para uma versão empresarial |

A lista completa está na seção 7 do [`SPEC.md`](SPEC.md).

## Frameworks de referência

A biblioteca tem **41 controles com texto próprio** mapeados para **237 requisitos** de 20 frameworks e regulações:

- **Segurança e terceiros:** ISO/IEC 27001:2022, 27036, NIST CSF 2.0, NIST SP 800-161, CIS Controls 8.1, CSA CCM/CAIQ v4, SOC 2
- **Privacidade:** LGPD, ISO/IEC 27701:2025, NIST Privacy Framework 1.1
- **IA:** ISO/IEC 42001, NIST AI RMF
- **Setoriais (Brasil):** Resolução CMN 4.893 (com a 5.274/2025), BCB 85/2021, PCI DSS 4.0.1, ANEEL REN 964/2021, ONS RO-CB.BR.01, SUSEP 638/2021, ANATEL 740/2020, CFM 1.821/2007; HIPAA como referência

Cada framework mostra a data em que a vigência foi conferida e se o crosswalk foi conferido no texto oficial (NIST CSF 2.0, LGPD e CMN 4.893) ou é do autor, sujeito a revisão.

## Demo por convite

Quer ver a demo? Me chame no [LinkedIn](https://www.linkedin.com/in/tanilobarbosa/) e eu envio o convite pessoalmente, pelo LinkedIn ou por e-mail. O acesso é só leitura, com MFA, e vence em até 30 dias. A plataforma não envia convite: o único e-mail que ela manda é o código de acesso, quando você entra.

A demo fica publicada, mas só entra quem o admin convida (recrutadores e colegas), num **projeto Supabase separado** com dados só sintéticos:

- O admin convida em **Configuração > Visitantes da demo** (e-mail, nome e dias de acesso). O convite vale 7 dias e é de uso único; a pessoa entra em `/visitante/entrar` com um código enviado ao e-mail e configura o MFA. O sistema **não envia e-mail de convite**: a tela mostra a mensagem pronta (endereço, prazos, nenhum segredo) para o admin copiar e enviar pelo LinkedIn ou Gmail. A mesma tela renova ou encerra o acesso e mostra o último acesso de cada visitante.
- O papel `visitante` lê tudo que um membro lê e **não altera nada**: um trigger em todas as tabelas recusa qualquer escrita, mesmo dentro de funções do banco.
- O acesso expira sozinho (no máximo 30 dias, renovável com `extend_visitor`), cada sessão fica em `access_log` (só o admin lê) e um visitante não vê o nome dos outros.
- O papel `auditor` (migração 064) é o equivalente fora da demo: só leitura, independente do programa, lê também a **trilha de auditoria** em **Configuração > Trilha de auditoria** (filtros por o quê, ação, quem e período). O mesmo trigger recusa qualquer escrita dele. É criado pelo SQL Editor, como os outros papéis (`demo_roles.sql`).
- Nenhuma leitura sem login: as antigas políticas de leitura anônima foram removidas (migração 027).

## Ambientes e promoção (gestão de mudanças)

| Ambiente | Supabase | Vercel | Publica a branch | Para quê |
|---|---|---|---|---|
| Desenvolvimento e homologação | `tprm-platform` | `tprm-platform` | `main` | Onde as mudanças entram e são testadas |
| Produção (demo por convite) | `tprm-demo` | `tprm-demo` | `release` | O que recrutadores e convidados veem |

Fluxo de uma mudança:

1. **Branch e PR** para a `main`, com descrição, testes SQL em `supabase/tests` e build da Vercel verde. O modelo do PR (`.github/pull_request_template.md`) traz o checklist de testes, acesso e documentação.
2. **Homologação:** merge na `main`; a migração roda primeiro no Supabase de homologação e a mudança é testada lá.
3. **Banco de produção primeiro:** a mesma migração roda no Supabase da demo. As migrações são aditivas, então o código antigo continua funcionando com o banco novo.
4. **Promoção:** PR de `main` para `release`. O merge publica a demo; o PR é o registro de **o que** foi para produção, **quando** e **por quem**.
5. **Volta atrás:** "Instant Rollback" da Vercel no projeto da demo, ou reverter o PR de promoção.

Segredos são separados por ambiente: a demo só tem as duas variáveis públicas do Supabase, sem chave de IA, de e-mail ou de rotinas agendadas.

## Lições operacionais

Um portfólio de segurança também precisa mostrar como os erros são tratados.

- Configuração salva no ambiente errado: com várias abas abertas, salvei uma configuração no projeto errado. Restaurei o template, rotacionei a senha SMTP do ambiente de homologação e mudei o processo: conferir o projeto antes de salvar e usar links diretos para cada ambiente.
- Dado real fora do lugar: um arquivo real anexado por engano no ambiente de teste foi removido, com registro na trilha de auditoria. Desde então, o checklist de publicação segura vale para tudo o que é enviado.
- Segredo em print: uma senha de app apareceu num print de tela. Revoguei a senha no Google no mesmo dia, troquei por uma nova marcada como Sensitive na Vercel e passei a descrever o estado ("salvo como Sensitive") em vez de mandar print de segredo.
- Evidência errada anexada: no teste da homologação, um risco foi encerrado com o PDF fictício errado. Como a evidência não se troca nem se apaga, o erro ficou registrado com uma errata no próprio risco, que também foi para a trilha de auditoria. Desde então, o roteiro pede para conferir o título do arquivo antes de anexar.
- Segredos: guardados num cofre de senhas, com senhas de app separadas por ambiente.

## Dados de demonstração

- Desde a migração 063 as cargas ligam as marcas de operação com `private.op_set(...)` em vez de `set_config('app.…')`: rode as cargas só depois da 063.
- `supabase/seed/demo_seed.sql`: 25 fornecedores fictícios.
- `supabase/seed/demo_roles.sql` e `demo_areas.sql`: um usuário sintético por papel (analista, dono do risco, CISO, comitê, Encarregado/DPO depois da migração 034, admin), para mostrar a segregação de funções na prática. Cinco gestores fictícios dividem as 8 áreas, no máximo 2 cada, para a demo não mostrar acesso concentrado (migração 042).
- `supabase/seed/demo_integracao_obrigatorios.sql` (depois das migrações 030 a 033): integração entre sistemas em 5 fornecedores (sim, não, em aberto e divergente), um controle próprio de SSO com o IdP corporativo, controles obrigatórios propostos pelo CISO e aprovados pelo comitê, uma aprovação recusada pela trava e liberada com aceite formal, um eliminatório não atendido e uma lacuna depois de mudar a lista. Roteiro em [`docs/demo/roteiro-integracao-obrigatorios.md`](docs/demo/roteiro-integracao-obrigatorios.md).
- `supabase/seed/demo_ciclo_completo.sql`: o ciclo completo de um fornecedor fictício pelas mesmas funções da tela, com o papel de cada pessoa: questionário, respostas com 5 PDFs sintéticos (`docs/demo/evidencias`, caminhos no [README da pasta](docs/demo/evidencias/README.md)), pergunta de entrada "Não" com N/A aceito, evidência classificada (comprova, só declara, insuficiente, contradiz), nota externa com fatos sintéticos, achados com SLA, correção validada por outra pessoa, scorecard com exceção aprovada pelo comitê e aceite de risco com carta congelada.
- `supabase/seed/demo_ciclo_curto.sql` (depois da migração 062 e da pasta de PDFs gerada por `scripts/demo/gerar-evidencias-ciclo-curto.py`): ciclo curto real (questionário, respostas, parecer e decisão pelo veredito calculado) para todo fornecedor da demo "Ativo" ou "Em contratação" sem decisão válida (regra da 059) e para quem tem decisão que mudaria pela regra de hoje (057). Decisão do Tanilo em 21/12/2026.
- `supabase/seed/demo_ropa.sql` (depois da migração 036, de `demo_seed.sql` e `demo_areas.sql`): 5 operações de tratamento fictícias no inventário (ROPA), com dado sensível, criança, transferência internacional e uma em revisão, ligadas a fornecedores com papel no tratamento classificado.
- `supabase/seed/demo_ajuste_gestores.sql` (depois da migração 042, numa demo já carregada): no máximo 2 áreas por gestor, nenhuma área sem gestor e nenhum fornecedor sem dono, com o motivo gravado na trilha.
- `supabase/seed/demo_conferencia.sql`: conferência só de leitura antes de publicar (migrações, responsáveis e só dado sintético), com o esperado e o encontrado em cada linha. Roteiro da promoção do módulo de Privacidade em [`docs/demo/promocao-i2b.md`](docs/demo/promocao-i2b.md).
- `supabase/seed/demo_historia.sql`: a história do Xi Data Center e da Teta Segurança, usada na 1ª versão do tour. O **tour do visitante** de hoje segue a Épsilon (`demo_ciclo_completo.sql` e `demo_ropa.sql`): a pessoa dá um palpite na Início, passa por seis paradas e compara com o cálculo e o comitê. O estado fica só no navegador, sem nenhuma gravação no banco. Histórico em [`docs/propostas/tour-visitante.md`](docs/propostas/tour-visitante.md).
- Botão de limpeza dos dados de demonstração, só para admin.

## Rodar localmente

1. Crie um projeto no Supabase e rode, em ordem, as migrações de `supabase/migrations`, depois `supabase/library/biblioteca.sql` e os seeds de `supabase/seed`.
2. Copie `.env.example` para `.env.local` e preencha com os valores do seu projeto (nunca faça commit desse arquivo).
3. Rode:

```bash
npm install
npm run dev
```

Testes: `npm test` (regras em JavaScript) e `bash supabase/tests/ci/run.sh` (regras do banco: aplica todas as migrações num Postgres 16 descartável e roda os testes de regressão de `supabase/tests/regressao`). Os dois rodam sozinhos no GitHub Actions em todo PR, junto do verificador de acessibilidade (axe), que sobe um Supabase local com dados sintéticos e confere as telas principais de cada papel, e do teste de papel na tela, que falha se visitante ou auditor virem botão de gravar (veja `docs/padrao-de-telas.md`). Os arquivos `supabase/tests/0xx_*.sql` são os testes manuais de cada migração.

## Documentação

- [`SPEC.md`](SPEC.md): escopo, papéis, critérios de risco, controles de segurança e riscos aceitos.
- [`ROADMAP.md`](ROADMAP.md): incrementos entregues e próximos (privacidade, KPIs e KRIs, IA de apoio, contratação, offboarding).
- [`docs/rbac.md`](docs/rbac.md): papéis e matriz papel × ação (o que cada papel lê e grava, e onde o banco aplica).
- [`docs/padrao-de-telas.md`](docs/padrao-de-telas.md): regras, lista de conferência e inventário que toda tela nova segue, com o que o teste do PR barra sozinho. O desenho aprovado e as fatias estão em [`docs/propostas/ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).
- [`docs/ux-iso-9241.md`](docs/ux-iso-9241.md): princípios de usabilidade da série ISO 9241 que cada tela segue (citados só pelo número).
- [`docs/lgpd-bases-legais.md`](docs/lgpd-bases-legais.md): bases legais do ROPA (arts. 7º e 11), o que o banco barra e casos revisados (plano de saúde, folha, biometria, crianças).
- [`docs/trilha-de-auditoria.md`](docs/trilha-de-auditoria.md): o que a trilha de auditoria guarda, quem lê, dados pessoais copiados e o que falta (retenção e minimização).
- [`docs/publicacao-segura.md`](docs/publicacao-segura.md): checklist antes de cada commit, PR, print, vídeo ou post no LinkedIn (dados sintéticos, segredos, URLs de homologação, empregador).
- [`docs/propostas/`](docs/propostas/): análises e propostas antes de implementar, como o [NIST Privacy Framework 1.1 como espinha do módulo de Privacidade](docs/propostas/modulo-privacidade-nist-pf11.md) e os [indicadores de Privacidade, TPRM e Riscos](docs/propostas/indicadores-privacidade.md), com o [redesenho da tela](docs/propostas/indicadores-redesenho.md), e a [decisão de fornecedor explicável](docs/propostas/decisao-explicavel-fornecedor.md) (LGPD art. 20, com a decisão de produto de não abrir contestação). O [plano de correção da lógica de decisão](docs/propostas/correcao-logica-decisao.md) (etapa 1b) junta os achados de duas revisões, uma delas independente. A [identidade Centerline · GRC](docs/propostas/identidade-centerline.md) (aprovada em 20/12/2026) traz nome, logos, mockups e a revisão de UX da jornada do visitante; entra no app junto da promoção para a demo.

## Status

Em desenvolvimento ativo. Das oito etapas do ciclo de vida, cinco estão disponíveis (inventário, due diligence, perfil de risco e decisão, achados e aceites), o monitoramento está em parte e contratação, onboarding e offboarding vêm depois; a tela Visão geral mostra esse status com links para cada etapa, e a arquitetura em módulos: Riscos como núcleo, alimentado pelo TPRM (disponível) e pela Privacidade (parcial: já pesa no tiering, na nota e na decisão, classifica o papel do fornecedor no tratamento e tem o inventário ROPA e a triagem de RIPD na homologação; RIPD completo e incidentes vêm depois). Na demo desde 08/12: integração entre sistemas no tiering e controles obrigatórios da empresa. Em 22/12/2026 fechou a decisão explicável (D1: modelo do scorecard versionado, aprovado pelo comitê e revisto ao menos uma vez por ano); antes da promoção para a demo vêm duas conferências independentes, uma revisão do código por outra IA ([briefing](docs/homologacao/2026-12-22-5.0-briefing-revisao-externa.md)) e a retestagem dos casos da revisão de 19/12. As duas foram feitas em 22/12 ([retestagem](docs/homologacao/2026-12-22-5.0-retestagem-independente.md), [revisão externa](docs/homologacao/2026-12-22-5.0-revisao-externa-parecer.md)) e as correções estão nas migrações 072 e 073 (a 073 só aceita evidência com recibo assinado pelo servidor). Na Privacidade, a operação com legítimo interesse ou consentimento guarda a referência da prova (migração 074) e o indicador PRIV-01 mostra o que falta. Próximos passos: análise de evidência por IA com revisão humana (I5); painel de indicadores; módulo de privacidade (ROPA e RIPD); SoA da própria plataforma; e, em IAM, **SSO (OIDC com Microsoft e Google; SAML no plano pago) e SCIM** para criar e desligar pessoas a partir do provedor de identidade.

## Licença

Código e documentação sob a [Apache License 2.0](LICENSE). Você pode usar, adaptar e redistribuir, inclusive numa empresa, desde que:

- mantenha o aviso de autoria do arquivo [`NOTICE`](NOTICE) (Centerline · GRC, por Tanilo Barbosa);
- marque os arquivos que alterou;
- **não use o nome Centerline nem o símbolo** da linha com três nós: a licença não cobre a marca (seção 6). Fork deve ter outro nome.

O software é fornecido "no estado em que se encontra", sem garantia e sem responsabilidade do autor (seções 7 e 8). Quem implantar uma cópia com dados reais responde pela própria configuração, pela segurança do ambiente e pelo cumprimento da LGPD e das demais leis aplicáveis. Este repositório só tem dados sintéticos; [`docs/publicacao-segura.md`](docs/publicacao-segura.md) e [`SECURITY.md`](SECURITY.md) trazem os cuidados de uso e o canal para reportar falhas.

Versões futuras podem mudar de licença; o que já foi publicado continua sob a licença em que saiu.
