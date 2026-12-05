# TPRM Platform

Plataforma de gestão de risco de terceiros (Third-Party Risk Management), construída como projeto de portfólio de GRC.

> **Só dados sintéticos.** Nenhum fornecedor, documento ou dado real de empregador é usado neste repositório ou no app publicado.

## Status

v0.2: login com MFA obrigatório, design system e painel inicial (incremento I0). O escopo do MVP está no [`SPEC.md`](SPEC.md) e a ordem de entrega no [`ROADMAP.md`](ROADMAP.md).

## Telas

| Antes | Depois |
|---|---|
| ![Login antes](docs/screenshots/antes-login.png) | ![Login depois](docs/screenshots/depois-login.png) |

| Cadastro do MFA | Verificação (modo escuro) | Painel |
|---|---|---|
| ![MFA](docs/screenshots/depois-mfa-cadastro.png) | ![MFA escuro](docs/screenshots/depois-mfa-verificacao-escuro.png) | ![Painel](docs/screenshots/depois-painel.png) |

Prints gerados com dados sintéticos (QR code de demonstração, usuário "Admin Sintético").

### I1: fornecedores, tiering, críticos e registro de riscos

| Lista de fornecedores | Detalhe com matriz 5×5 |
|---|---|
| ![Fornecedores](docs/screenshots/i1-fornecedores.png) | ![Detalhe](docs/screenshots/i1-fornecedor-detalhe.png) |

- **Tier calculado no banco** (trigger), nunca no navegador; próxima reavaliação por tier.
- **Fornecedor crítico** separado do tier: o sistema sugere, uma pessoa confirma com justificativa (quem e quando ficam gravados).
- **Registro de riscos** com probabilidade × impacto inerente e residual (o residual nunca passa o inerente).
- **Aceite de risco com segregação de funções**: quem registrou o risco ou pediu o aceite não decide; validade de no máximo 12 meses; só o aceite aprovado muda o risco para "aceito". Regras no banco, testadas.
- **Dados de demonstração** em `supabase/seed/demo_seed.sql`: 25 fornecedores fictícios, e-mails só em `@example.com` (o banco recusa outro domínio em dados demo), botão de limpeza só para admin.

### Matriz de alçada para aceite de risco

| Fila do aprovador | Aceite com dois níveis |
|---|---|
| ![Aprovações](docs/screenshots/i1b-aprovacoes.png) | ![Alçada](docs/screenshots/i1b-aceite-alcada.png) |

| Risco residual | Quem aprova | Validade máxima |
|---|---|---|
| Baixo / moderado (1–9) | Dono do risco | 12 meses |
| Alto (10–16) | Dono do risco + CISO | 6 meses |
| Crítico (20–25) ou fornecedor crítico | Dono do risco + comitê/diretoria | 3 meses |

O banco calcula os níveis exigidos, confere o papel e a propriedade do risco, impede que quem registrou ou pediu assine, impede a mesma pessoa em dois níveis, e grava cada assinatura (que não pode ser editada nem apagada) na trilha de auditoria.

## Stack

- Next.js (App Router) na Vercel (plano Hobby)
- Tailwind CSS + componentes no padrão shadcn/ui, ícones Lucide, fonte Geist; modo claro e escuro pelo sistema; acessibilidade WCAG 2.2 AA (Lighthouse 100)
- Supabase (Postgres, Auth, Storage) no plano Free
- API do Gemini (nível gratuito), com código preparado para trocar de modelo

### Dono automático: solicitação, área e desligamento

| Solicitação de contratação | Áreas e pessoas |
|---|---|
| ![Solicitações](docs/screenshots/i1c-solicitacoes.png) | ![Áreas](docs/screenshots/i1c-areas-pessoas.png) |

| Dono transferido no fornecedor | Filtro "dono pendente" |
|---|---|
| ![Dono transferido](docs/screenshots/i1c-dono-transferido.png) | ![Dono pendente](docs/screenshots/i1c-dono-pendente.png) |

- **Toda contratação começa numa solicitação.** Quem pede vira o dono de negócio do fornecedor; se não puder ser dono, o gestor da área assume.
- **Cada risco novo herda o dono do fornecedor.** Analista e admin nunca são donos (separação entre quem avalia e quem decide).
- **Trocar dono exige justificativa**, gravada na trilha de auditoria.
- **Desligamento:** ao desativar uma pessoa, o acesso cai na hora e os fornecedores e riscos abertos dela vão para o gestor da área, com alerta "dono transferido" até alguém confirmar.
- Áreas e gestores são mantidos pelo admin aqui; numa empresa real viriam do provedor de identidade (SCIM).

### I2: biblioteca de controles multi-framework e questionário

| Biblioteca com crosswalk | Montar questionário |
|---|---|
| ![Biblioteca](docs/screenshots/i2-biblioteca.png) | ![Montar](docs/screenshots/i2-montar-questionario.png) |

- **37 controles com texto próprio** mapeados para **183 requisitos de 12 frameworks**: ISO/IEC 27001:2022, 27701, 27036 e 42001, NIST CSF 2.0, NIST SP 800-161, NIST AI RMF, CIS Controls 8.1, CSA CCM/CAIQ v4, SOC 2, LGPD e Resolução CMN 4.893 (com a 5.274/2025).
- **Crosswalk com status de revisão:** NIST CSF 2.0, LGPD e CMN 4.893 foram conferidos no texto oficial; nos demais (normas pagas ou protegidas) a tela avisa "crosswalk do autor, sujeito a revisão".
- **Uma pergunta, vários frameworks:** o questionário junta os controles sem repetir pergunta (ex.: ISO 27001 + CMN 4.893 + LGPD em tier 2 SaaS = 32 perguntas no lugar de 77).
- **Profundidade por tier** (tier 3 só o essencial) e filtro por tipo de solução (perguntas de IA só para fornecedor de IA).
- **Cobertura por framework** calculada no banco; o questionário salvo fica congelado, mesmo se a biblioteca mudar.
- **Direitos autorais:** ISO, SOC 2 e CIS aparecem só pelo ID e por um título curto nosso. Um teste roda antes de todo build e bloqueia o deploy se encontrar trecho típico de norma protegida (`npm run check:copyright`).
- Fonte da biblioteca: `scripts/library_data.py` gera `supabase/library/biblioteca.sql` e os modelos `templates/controles.csv` e `templates/mapeamentos.csv`.

### I2a: envio ao fornecedor e acompanhamento

| Acompanhamento | Portal do fornecedor (sem login, pelo link) |
|---|---|
| ![Acompanhamento](docs/screenshots/i2a-acompanhamento.png) | ![Portal](docs/screenshots/i2a-portal-fornecedor.png) |

- **Link mágico por avaliação:** token aleatório de 244 bits guardado **só como hash SHA-256**; expira no fim do prazo; reenviar gera outro e invalida o anterior; cancelar ou iniciar a revisão revoga. O link aparece uma única vez para o analista (cookie httpOnly de 2 minutos, nunca na URL do painel).
- **Fornecedor sem conta e sem acesso a tabelas:** só chama três funções do banco que conferem o token; link errado, vencido ou antigo dá a mesma resposta ("inválido ou expirado").
- **Regras no banco:** Sim/Parcial exigem evidência, N/A exige justificativa técnica, só envia com tudo respondido; prazo mínimo de 3 dias; prorrogar e cancelar exigem justificativa. Página do portal com `Referrer-Policy: no-referrer`, `noindex` e sem cache.
- **Acompanhamento:** status (não enviado, enviado, em andamento, vencido, respondido, em revisão, concluído), % respondido, dias de atraso, filtros por status e tier.
- Próximos: anexar arquivos de evidência, lembretes automáticos por e-mail e portal persistente do fornecedor com cofre de evidências (I2c).

### Biblioteca v3: regulação por setor

| Setor da empresa na Biblioteca | Normas sugeridas no questionário |
|---|---|
| ![Setor](docs/screenshots/v3-setor-biblioteca.png) | ![Sugestão](docs/screenshots/v3-sugestao-questionario.png) |

- **Pacote por setor:** o admin escolhe o setor da empresa (financeiro, pagamentos, energia, saúde, seguros, telecom), com motivo obrigatório e registro na trilha de auditoria. O questionário já vem com as normas do setor marcadas.
- **Marcações do fornecedor:** dados de cartão, rede de operação (OT/SCADA), dados de saúde e serviço relevante de nuvem puxam o restante (ex.: cartão puxa o PCI DSS, OT puxa a rotina do ONS).
- **Normas novas:** Resolução BCB 85/2021 (com BCB 448/2025), PCI DSS 4.0.1 (só IDs), ANEEL REN 964/2021, ONS RO-CB.BR.01, Circular SUSEP 638/2021 (com Res. Susep 90/2026), ANATEL 740/2020 (com 767/2024), CFM 1.821/2007 e HIPAA como referência; mais LGPD art. 11 e CMN 4.893 art. 15.
- **Data de conferência:** cada framework mostra quando a vigência foi conferida na fonte, e se os IDs foram conferidos no texto oficial ou são crosswalk do autor.

## Segurança desde o início

- Segredos só em variáveis de ambiente da Vercel; `.env*` fica fora do Git (ver `.gitignore`), e `.env.example` lista só os nomes.
- Cabeçalhos de segurança HTTP aplicados em todas as rotas (`next.config.ts`).
- Push protection do GitHub ativo para barrar commits com chaves.
- Integrações com mínimo privilégio (Claude GitHub App limitado a este repositório).

## Rodar localmente

```bash
npm install
npm run dev
```
