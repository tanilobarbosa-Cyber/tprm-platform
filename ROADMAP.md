# Roadmap — Plataforma de TPRM

> Versão 1.11 · 2026-12-20 · Complementa o [`SPEC.md`](SPEC.md). **Só dados sintéticos.**

## Direção do produto

1. **Multi-framework e customizável.** Biblioteca única de controles mapeada para normas, regulações e boas práticas; a empresa combina os frameworks que precisa e adiciona controles próprios.
2. **Reproduzível em empresas reais.** Qualquer equipe de GRC deve conseguir subir a própria cópia (fork + Vercel + Supabase), trocar o catálogo de controles, os pesos e as cláusulas, e usar com os próprios dados **no próprio ambiente**. O repositório público só tem dados sintéticos.
3. **Ciclo de vida completo de TPRM.** Do planejamento ao encerramento do fornecedor, cada etapa com dono, evidência e trilha de auditoria.
4. **Perfil de risco do fornecedor como peça central.** Uma página por fornecedor com domínios ponderados, nota final, conceito (A a E) e tendência entre ciclos.
5. **Indicadores (KPI e KRI) desde o início.** Cada etapa grava eventos com data, para o painel mostrar tendência e não só a foto do momento.
6. **IA embarcada, com humano no controle.** A IA sugere; a pessoa decide; tudo fica na trilha de auditoria. O provedor é trocável (Gemini no plano gratuito agora; Claude, Azure OpenAI ou modelo local na empresa).
7. **Plataforma de riscos em módulos, com a marca Centerline · GRC** (só portfólio, sem venda; [proposta](docs/propostas/identidade-centerline.md)). O registro de riscos é o núcleo; TPRM, com escopo **TPCRM** (risco cibernético e de privacidade de terceiros), é o primeiro módulo; privacidade e governança de IA vêm depois, como novas origens do mesmo registro, com a mesma alçada e o mesmo apetite.
8. **Evolução em incrementos pequenos.** Cada incremento cabe em 1 a 3 PRs, termina com algo testável na tela e atualiza o README.

## Ciclo de vida de TPRM coberto

| # | Etapa do ciclo | O que a plataforma faz | Incrementos | Status (08/12/2026) |
|---|---|---|---|---|
| 1 | Planejamento e inventário | Cadastro de fornecedores, categoria do serviço, dono interno, tiering (risco inerente), marca de fornecedor crítico, registro de riscos de terceiros | I1 | Disponível |
| 2 | Due diligence | Envio e acompanhamento dos questionários com portal do fornecedor e lembretes; módulo de privacidade (LGPD); Biblioteca multi-framework (ISO, NIST, CIS, LGPD, BACEN, ANEEL, SOC 2), questionário por tier e por framework, evidências, análise por IA com revisão humana | I2, I2a, I2b, I5, I6 | Disponível (privacidade e IA pendentes) |
| 3 | Avaliação e decisão | Scorecard, risco residual, aprovação ou recusa com justificativa | I3, I6 | Disponível |
| 4 | Contratação | Checklist de cláusulas de segurança e privacidade (DPA, direito de auditoria, notificação de incidente, suboperadores, transferência internacional, devolução e eliminação de dados) | I7 | Em breve |
| 5 | Onboarding | Liberação condicionada: só ativa o fornecedor com scorecard aprovado e cláusulas mínimas | I7 | Em breve |
| 6 | Monitoramento contínuo | Reavaliação periódica por tier, alertas de vencimento, eventos (incidente no fornecedor, mudança de escopo) que disparam reavaliação | I8 | Parcial (reavaliação por tier, rating externo, validade dos aceites; faltam eventos de gatilho e incidentes) |
| 7 | Tratamento de achados | Plano de ação com dono, prazo, status, aceite formal de risco | I8 | Disponível |
| 8 | Offboarding | Checklist de encerramento: revogação de acessos, devolução ou eliminação de dados com evidência, encerramento do contrato | I9 | Em breve |
| — | Gestão e reporte | Painel de KPIs e KRIs, exportação, relatório por fornecedor | I4, I10 | Em breve (indicadores) |

A coluna de status é a mesma que aparece no cartão "Ciclo de vida de TPRM" da tela Visão geral (`components/app/overview.tsx`). A tela também mostra a arquitetura em módulos (item 7 acima): Riscos como núcleo, TPRM como origem disponível e Privacidade (LGPD) parcial, que hoje entra pelo TPRM (tiering pelo tipo de dado, nota de privacidade, bloqueios do art. 33 e de dado sensível sem criptografia) e vira origem própria com o I2b. Ao entregar uma etapa, atualize os dois juntos.

## Já entregue (v0.1)

| Item | PR |
|---|---|
| SPEC v1 | #1 |
| Tabelas base com RLS, MFA obrigatório nas escritas e auditoria append-only | #2 |
| Login com MFA (TOTP) e painel protegido | #3 |
| Bloqueio de build com chave secreta em variável pública (pós-incidente 2026-12-05-01) | #3 |

## Incrementos

Cada um tem: **entrega** (o que aparece na tela), **critério de aceite** e, quando útil, **evidência para o portfólio**.

### I0 — Design system e login caprichado (primeiro, porque é vitrine)
- **Entrega:** Tailwind CSS + componentes shadcn/ui; identidade visual sóbria de GRC (cores neutras, uma cor de destaque, tipografia legível, modo claro e escuro); layout base com menu lateral e cabeçalho; telas de login e MFA redesenhadas (cartão centralizado, campo de código em 6 caixas, mensagens de erro claras, estado de carregamento); página inicial com apresentação do projeto.
- **Acessibilidade:** contraste WCAG 2.2 AA, navegação por teclado, foco visível, `label` em todo campo, mensagens com `aria-live`; textos em português.
- **Aceite:** Lighthouse ≥ 90 em acessibilidade e boas práticas nas telas de login e MFA; nenhuma regressão de segurança (cabeçalhos, MFA, RLS).
- **Evidência:** prints antes e depois no README.

### I1 — Inventário, tiering, fornecedores críticos e registro de riscos · *Planejamento e inventário*
- **Entrega:** lista, cadastro e edição de fornecedores sintéticos, com dono interno e categoria do serviço; formulário de tiering (SPEC 5.1) que calcula o tier e a data da próxima reavaliação; status do ciclo de vida (`planejado`, `em_due_diligence`, `em_contratacao`, `ativo`, `em_offboarding`, `encerrado`); histórico de mudanças lido do `audit_log`.
- **Aceite:** o tier é calculado no banco (função SQL), não no navegador; mudar o tier ou o status gera linha de auditoria com antes e depois.
- **Fornecedor crítico (separado do tier):** o tier mede o **risco** do fornecedor; a marca de **crítico** mede o quanto a empresa **depende** dele. Critérios (SPEC 5.1b): suporta processo essencial, difícil de substituir, sem alternativa ou plano de saída, parada acima do tempo tolerável, trata dado sensível em escala, exigência regulatória (por exemplo "serviço relevante" da CMN 4.893). A marca é sugerida pelo sistema e **confirmada por uma pessoa com justificativa**. Fornecedor crítico exige **plano de saída** (alternativa, prazo de transição, devolução de dados) e **dono executivo**.
- **Registro de riscos de terceiros** (desde a 020, parte do núcleo; ver "Núcleo de riscos"): cada fornecedor tem uma lista de riscos (título, categoria: segurança, privacidade, continuidade, concentração, regulatório; financeiro e reputação ficaram fora do escopo TPCRM na 025), **probabilidade × impacto** (1 a 5) = risco inerente, controles existentes, risco residual, **resposta** (tratar, aceitar, evitar, transferir), dono, prazo e status. Achados da avaliação podem virar risco com um clique.
- **Aceite de risco com governança:** aceitar risco alto ou crítico exige justificativa, **aprovador diferente de quem registrou** (segregação de funções) e data de validade; ao vencer, o risco volta para revisão.
- **Matriz de calor** 5×5 da carteira e visão "críticos × risco residual" (crítico com risco alto aparece no topo).
- **Aceite (I1):** marca de crítico, confirmação, aceite de risco e mudança de resposta geram linha no `audit_log` com antes e depois; quem registrou o risco não consegue aprová-lo (regra no banco, testada).

### I2 — Biblioteca unificada de controles (multi-framework) e questionário · *Due diligence*
- **Ideia central:** um **controle interno** (texto próprio, por exemplo "O fornecedor exige MFA para acesso administrativo") é mapeado para **vários frameworks ao mesmo tempo** (crosswalk). Uma resposta do fornecedor vale para todos os frameworks mapeados.
- **Modelo de dados:** `frameworks` (nome, versão, tipo: norma, regulação ou boa prática, jurisdição, setor) → `framework_requirements` (só o **ID de referência** e um título curto próprio) → `control_mappings` (N:N entre controle interno e requisitos) → `controls` (texto próprio, domínio, peso, origem: `biblioteca` ou `customizado`).
- **Frameworks iniciais (V1 da biblioteca):**

| Framework | Tipo | Por que entra |
|---|---|---|
| ISO/IEC 27001:2022 Anexo A e 27002:2022 | Norma | Base de SGSI mais pedida em TPRM |
| ISO/IEC 27036 (segurança em relação com fornecedores) | Norma | Específica de terceiros |
| ISO/IEC 27701:2025 (gestão da informação de privacidade) | Norma | Controles de privacidade: Anexo A, tabela A.1 (controlador) e A.2 (operador) |
| NIST Privacy Framework 1.1 | Boa prática | Espinha do módulo de Privacidade e da matriz de conformidade; no questionário, só as Subcategorias que um controle responde |
| NIST CSF 2.0 (incluindo GV.SC, gestão de risco da cadeia de suprimentos) | Boa prática | Referência global, linguagem de governança |
| CIS Controls v8.1 (Controle 15, provedores de serviço) | Boa prática | Controles práticos e priorizados |
| LGPD (Lei 13.709/2018) + guias e regulamentos da ANPD (incidentes, transferência internacional, agentes de tratamento) | Regulação (BR) | Obrigatória para dados pessoais |
| Resolução CMN 4.893/2021 (BACEN) | Regulação (BR, financeiro) | Contratação de processamento, dados e nuvem |
| Resolução Normativa ANEEL 964/2021 e rotina ONS de segurança cibernética | Regulação (BR, energia) | Setor elétrico |
| SOC 2 (Trust Services Criteria, AICPA) | Boa prática / atestação | Muito usado por fornecedores SaaS |
| NIST AI RMF 1.0 e ISO/IEC 42001 | Boa prática / norma | Avaliação de **fornecedores de IA**: uso de dados do cliente para treinar modelos, opt-out, retenção, transparência, licenciamento |
| DORA (UE 2022/2554) e NIS2 (UE 2022/2555) | Regulação (UE) | **Opcional**, para empresas com operação na Europa |

- **Montar o questionário:** o analista escolhe **um ou vários frameworks** (por exemplo "ISO 27001 + LGPD + CMN 4.893") ou um **perfil pronto** (Financeiro, Energia, SaaS, Dados pessoais). O sistema junta os controles internos mapeados, **sem perguntas duplicadas**, e filtra pelo tier.
- **Customização:** admin cria **controles próprios** (políticas internas da empresa), ajusta pesos, desativa controles e cria perfis. Tudo pela tela e por **CSV modelo** (`templates/controles.csv`, `templates/mapeamentos.csv`), sem mexer no código.
- **Cobertura por framework:** cada avaliação mostra a % de requisitos de cada framework selecionado que foram cobertos e atendidos. Isso alimenta o scorecard (I3) e os indicadores (I4).
- **Licenciamento (importante):** ISO, SOC 2 (AICPA) e outros textos são protegidos por direitos autorais. O repositório guarda **só o texto próprio dos controles e os IDs de referência** (por exemplo `ISO27001:2022 A.5.19`, `NIST CSF 2.0 GV.SC-05`), **nunca** o texto das normas. Regulações públicas (LGPD, CMN, ANEEL, DORA, NIS2) podem ser citadas com fonte.
- **Aceite:** um controle aparece uma vez só no questionário mesmo que esteja em 3 frameworks; importar o CSV de novo não duplica nada; a cobertura por framework bate com uma consulta SQL de conferência; um teste automatizado falha se algum arquivo do repositório tiver um trecho longo copiado de norma protegida (verificação por lista de frases-chave).

### I2a — Envio e acompanhamento dos questionários (follow-up) · *Due diligence*
- **Entrega:** tela **"Acompanhamento"** com cada questionário enviado: fornecedor, contato, data de envio, **prazo**, % respondido, status (`não enviado`, `enviado`, `aberto`, `em andamento`, `respondido`, `vencido`, `em revisão`) e dias de atraso; filtros por status e tier; ações **reenviar convite**, **prorrogar prazo** (com justificativa) e **cancelar**.
- **Convite por e-mail:** modelo editável de convite (assunto, prazo, link, contato do analista, aviso de que o link é pessoal e expira, orientação sobre evidências). Na demo, só para endereços sintéticos.
- **Formulário alternativo:** exportar o mesmo questionário em **DOCX/PDF** para fornecedores que, por política interna, não podem usar portais externos; o analista importa as respostas depois. As regras de evidência são as mesmas.
- **Regras do formulário:** resposta **Sim ou Parcial exige evidência** anexada; **N/A exige justificativa técnica**; campos obrigatórios bloqueiam o envio; evidência de preferência em PDF; nome do arquivo ligado à pergunta.
- **Dados gerais do serviço** (primeira seção): contato técnico, **URL técnica** do serviço (não o site institucional), modelo (SaaS, PaaS, IaaS, on-premise, híbrido), quem administra, necessidade de VPN, subcontratados, dados tratados e sensíveis, resumo da integração, endpoints, portas e protocolos, **localização dos dados**. O sistema alerta quando a URL técnica está fora do domínio principal informado.
- **Questionário por tipo de solução:** modelos para SaaS, integração (API, banco de dados, ERP), conectividade (VPN), on-premise e **soluções de IA**; o tipo é escolhido no tiering.
- **Revisão de arquitetura e fluxo de dados** (para fornecedor com integração): o fornecedor envia o diagrama ou o analista desenha um simples na tela (sistemas, setas e o que passa em cada seta). Cada integração vira um registro com **cenário**, sentido, dados trafegados e classificação (público, interno, confidencial, pessoal, sensível), volume e frequência.
- **Cenários de integração e perguntas específicas:**

| Cenário | Exemplo sintético | Perguntas-chave |
|---|---|---|
| API direta (REST, SOAP, GraphQL) | "Fornecedor Alfa" lê pedidos do ERP via API | Como autentica (OAuth 2.0 client credentials, mTLS, chave estática)? Rotação e validade da credencial? Escopos mínimos? TLS 1.2+? Limite de chamadas? Lista de IPs? Logs de acesso e retenção? |
| Conector de mercado ou iPaaS | conector pronto entre um ERP (por exemplo SAP) e um SaaS, via plataforma de integração | Quem mantém o conector (fabricante, fornecedor, terceiro)? Onde ele roda e onde guarda credenciais? Usa usuário técnico com perfil mínimo no ERP? Os dados passam ou ficam armazenados na plataforma? Subcontratado entra no ROPA? |
| SaaS isolado | "Beta Analytics" recebe uploads de planilhas | Onde ficam os dados (país e região)? SSO e MFA para nossos usuários? Isolamento entre clientes? Exportação e eliminação no fim do contrato? |
| Add-on ou plugin dentro de um sistema nosso | extensão instalada no ERP ou no pacote de escritório | Que permissões pede na instalação? Roda com o usuário logado ou com conta de serviço? Envia dados para fora? Como recebe atualizações e quem aprova? Tem assinatura de código? |
| Troca de arquivos (SFTP, bucket) | arquivo diário de folha sintética | Chave SSH ou certificado (não senha)? Arquivo criptografado? Quem apaga e quando? |
| Acesso de rede (VPN site-to-site ou acesso remoto) | suporte do fornecedor ao servidor on-premise | **Precisa mesmo de VPN?** Acesso por usuário nominal com MFA, sem conta compartilhada? Segmentação (só os IPs e portas necessários)? Janela de acesso e gravação de sessão? Revogação no offboarding? |
| Agente instalado on-premise | agente de coleta no servidor | Roda com qual privilégio? Abre porta de entrada ou só conexão de saída? Atualização automática assinada? |

- **Regras automáticas:** dado sensível + chave estática sem rotação → achado alto; VPN com conta compartilhada → achado alto; add-on que envia dados para fora sem constar no contrato → achado e tarefa de atualizar o ROPA; integração com dado pessoal alimenta o ROPA e a triagem de RIPD.
- **IA (I5):** lê o diagrama e aponta lacunas (por exemplo "a seta com CPF não indica criptografia"); o analista confirma.
- **Portal do fornecedor:** o fornecedor responde por um **link mágico** só daquele questionário, sem criar conta. O token é aleatório, guardado só como hash, expira no prazo e pode ser revogado; tentativas têm limite.
- **Lembretes:** automáticos em D-7, D-3, D-1 e no vencimento, por e-mail (serviço com plano gratuito, por exemplo Resend), com cópia ao dono interno. Tudo registrado na trilha de auditoria (enviado, aberto, lembrado, reenviado, prorrogado).
- **Aceite:** um link vencido ou revogado não abre o questionário; cada reenvio gera um token novo e invalida o anterior; os e-mails de demonstração vão só para endereços sintéticos (`@exemplo.com`) ou para a caixa de teste do serviço.
- **Custo e risco:** o plano gratuito de e-mail tem limite mensal; e-mail para endereço real só na versão da empresa (guia I10).

### Biblioteca v3 — Regulação por setor · *Due diligence* (entregue)
- Setor da empresa (admin, com motivo auditado) liga um pacote de normas; marcações do fornecedor (cartão, OT, saúde, nuvem relevante) puxam o restante; o questionário vem com as normas sugeridas marcadas.
- Normas: BCB 85/2021 + 448/2025, PCI DSS 4.0.1 (só IDs), ANEEL 964/2021, ONS RO-CB.BR.01, SUSEP 638/2021 + Res. Susep 90/2026, ANATEL 740/2020 + 767/2024, CFM 1.821/2007, HIPAA (referência).
- Risco: normas mudam (ex.: CMN 5.274/2025, BCB 448/2025 e Res. Susep 90/2026). Cada framework mostra a data de conferência; revisar a cada 6 meses e quando o ONS publicar a revisão da rotina (prevista para 2026).

### I2c — Portal persistente do fornecedor · *Due diligence e monitoramento*
- **Em andamento:** migração 011 entrega login por código, contatos e painel "O que fazer". Próximos: notificações no portal e e-mail automático. Cofre de evidências e MFA do fornecedor continuam pendentes.
- **Entrega:** área do fornecedor com login próprio (código por e-mail + MFA, sessão que expira), vendo **só os dados da própria empresa** (RLS por `vendor_id`): status das avaliações, achados e planos de ação com prazo (responder e anexar evidência de correção), certificados e evidências vencendo, reavaliações futuras.
- **Cofre de evidências:** cada evidência enviada fica guardada com **validade** (ex.: certificado ISO até a data do certificado, relatório de pentest por 12 meses). Na reavaliação, o fornecedor **reaproveita** a evidência ainda válida em vez de enviar de novo; o analista vê de qual avaliação ela veio. Evidência vencida pede reenvio.
- **Pedido de correção:** o analista devolve uma pergunta específica (não o questionário inteiro) com o motivo; o fornecedor reenvia só aquela resposta ou evidência, e tudo fica na trilha de auditoria.
- **Segurança:** conta de fornecedor separada dos papéis internos; um fornecedor nunca vê outro; desativar o contato revoga o acesso na hora.
- **Aceite:** fornecedor A não consegue ler nada do fornecedor B (teste de RLS); evidência válida aparece para reuso na reavaliação; evidência vencida não é aceita.
- **Reaproveitar respostas válidas e pedir ajuda a um colega** (ideia do mercado). Desenho aprovado em 21/12/2026, página 63 do PDF citado em [`ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).

### I2d — Integrações com o ambiente da empresa e controles obrigatórios · *Due diligence* (em andamento)
Proposta completa em [`docs/propostas/integracoes-requisitos-minimos.md`](docs/propostas/integracoes-requisitos-minimos.md). Escopo escolhido: opção C (integrações + requisitos mínimos + relatório leve).
**Revisão 2 (08/12/2026):** [`docs/propostas/portao-integracao-controles-obrigatorios.md`](docs/propostas/portao-integracao-controles-obrigatorios.md). Muda o que está abaixo em três pontos:
- **Pergunta de integração no cadastro (sem trava):** campo "Integração entre sistemas": "o sistema do fornecedor vai se integrar aos sistemas internos da empresa?" (sim, não, ainda não sei), respondida pelo analista no cadastro ou pelo fornecedor no questionário. Vale a resposta mais conservadora. "Sim" sobe o tier pelo pior cenário e libera o bloco de arquitetura (cenário, sentido, endpoints e portas, autenticação, rotação e privilégio mínimo, dados e classificação, diagrama) com regras ARQ-v1. Em aberto deixa o tier provisório. Concluir não é travado: pergunta em aberto pede motivo auditado, divergência e arquitetura incompleta viram achado.
- **Controles obrigatórios da empresa (guardrails), revisão 3:** marca em controles da biblioteca (herda pergunta, evidência e mapeamento ISO/NIST), com filtros por tipo de solução, tier e dado pessoal. A lista pode ser vazia, registrada como decisão. Dois efeitos: **eliminatório** (raro, não aprova) e **exige aceite** (aceite de risco pela alçada que já existe, com validade). Perguntas obrigatórias no topo do questionário (pré-qualificação, antes do contrato). Evidência validada em Tier 1 e 2; declaração formal em Tier 3. Lista nova não reprova quem já foi aprovado: gera lacuna com prazo. Uma tabela nova (`mandatory_controls`) e uma foto da lista na avaliação.
- **Diferencial:** uma política própria de controles obrigatórios, versionada, com quem propõe separado de quem aprova, trava no banco e exceção formal pela alçada.
- **Entregas da revisão 2:** 030 (pergunta de integração, tier provisório, `integrations`, `data_flows`, `architecture_reviews`, alertas), 031 (controles obrigatórios), 032 (resultado, aprovação e lacunas), telas e relatório. Cada uma em branch própria com PR para a `main`; nada vai para a `release` sem ok de Tanilo.

- **Entregue na `main` e na demo em 08/12/2026** (testado na homologação no mesmo dia; correções nas migrações 032 e 033): migração 030 (pergunta de integração entre sistemas no cadastro e no portal, tier provisório, essencial + lógico ≥ Tier 2, motivo para concluir em aberto, achado INT-v1 na divergência) e 031 (controles obrigatórios como marca na biblioteca, propor/aprovar com segregação, lista vazia como decisão, obrigatórios no topo do questionário, trava em `decide_vendor`, risco para aceite, lacunas). Testes em `supabase/tests/031_mandatory_controls_test.sql`.
- **Seed de demonstração:** `supabase/seed/demo_integracao_obrigatorios.sql` (controle próprio de SSO, 4 obrigatórios, aprovação com aceite, eliminatório, lacuna e divergência). Roteiro de teste em `docs/demo/roteiro-integracao-obrigatorios.md`.
- **Falta no I2d:** bloco de arquitetura (`integrations`, `data_flows`, `architecture_reviews`, regras ARQ-v1), KRIs de lacunas e o relatório do fornecedor.

Texto da revisão 1 (07/12), ainda válido onde as revisões 2 e 3 não mudam:
- **Pergunta de entrada do tiering:** "a solução se integra ao nosso ambiente?", com as opções nenhuma (SaaS isolado), API, sistema corporativo (ERP, CRM, ITSM), banco de dados direto, troca de arquivos, VPN/acesso remoto e agente/add-on. "Nenhuma" também exige justificativa.
- **A integração de maior risco define** o nível de acesso do tier, o modelo de questionário e os requisitos mínimos que se aplicam (SSO, MFA, autenticação forte na API, TLS, credencial em cofre, entre outros).
- **Política de requisitos mínimos versionada:** o CISO propõe e o comitê aprova; quem propõe não aprova e o admin técnico não decide (mesmo padrão do apetite de risco, migração 025).
- **Efeito de cada requisito:** bloqueia, exige exceção (aprovada por outra pessoa, com controle compensatório e validade) ou gera achado com SLA. O gate atua por integração; o fornecedor só vira "vetado" se a integração bloqueada for essencial.
- **Banco de dados direto é proibido por padrão** (só com exceção do comitê). **Integração não declarada vira achado** e pede reavaliação do tier.
- **Relatório do fornecedor imprimível** com snapshot e SHA-256, como a carta de aceite; versão interna e versão para o fornecedor.
- **Entregas previstas:** migração 030 (tipo de integração, `integrations`, `data_flows`), 031 (política de requisitos mínimos), 032 (`evaluate_integration()`, gate e exceção vencida) e a página do relatório.
- **Aceite:** chave estática de API com dado sensível bloqueia; exceção vencida suspende a integração; tipo marcado sem integração cadastrada não deixa concluir a avaliação; hash do relatório confere com o snapshot.

### Núcleo de riscos (entregue: migrações 020, 021, 025 e 026)
- **020:** registro único com origem por módulo; risco não é apagado nem cai com o fornecedor; página Registro de riscos.
- **021:** aceite com validade real (rotina diária), invalidação quando o risco piora, rejeição com justificativa, quem assinou não pode ser apagado.
- **025:** apetite por categoria com declaração, proposto pelo CISO e aprovado pelo comitê, revisão anual; acima do apetite, só o comitê aceita.
- **026:** Aceites de risco dentro do módulo de riscos e carta de aceite congelada com SHA-256.
- **Próximo:** fila de candidatos a risco (aceitar, fundir ou descartar) quando a privacidade virar a segunda origem; tela para registrar risco sem fornecedor.

### I2b — Módulo de privacidade (LGPD): ROPA, triagem de RIPD e incidentes · *Due diligence e contratação*
> Ajuste de 2026-12-06: o I2b deixa de ser só "privacidade que toca o fornecedor" e vira a porta de entrada do módulo de privacidade, que alimenta o núcleo de riscos. A triagem de RIPD passa a usar os critérios do **art. 4º da Resolução CD/ANPD 2/2022**, não os do GDPR/WP248.
> Entregue em 2026-12-09 (migração 034 + carga da biblioteca): papel `dpo` (Encarregado), ISO/IEC 27701 na edição **2025**, NIST PF 1.1 na biblioteca (18 Subcategorias com controle) e a trilha de auditoria documentada em [`docs/trilha-de-auditoria.md`](docs/trilha-de-auditoria.md). Próximo no I2b: matriz de conformidade v0, papel do fornecedor no cadastro, ROPA e triagem de RIPD. Antes de qualquer dado real: corrigir o risco aceito RA-04 (trilha sem minimização nem retenção).
> Análise de 2026-12-09: o **NIST Privacy Framework 1.1** (CSWP 40, final em 08/12/2026) é a espinha proposta para o módulo e para a matriz de conformidade (LGPD, ANPD, GDPR, ISO/IEC 27701, contratos), com ROPA = `ID.IM-P`, triagem de RIPD = `ID.RA-P`, TPRM = `GV.DE-P`, incidente = `CM.AW-P7` e direitos do titular = `CT.PO-P3`. Os crosswalks do NIST para LGPD, GDPR e 27701 são do PF 1.0 e de terceiros: entram como "do autor, sujeito a revisão". Detalhes, primeiro rascunho da matriz e sequência em [`docs/propostas/modulo-privacidade-nist-pf11.md`](docs/propostas/modulo-privacidade-nist-pf11.md). Nada implementado.

> **Sequência aprovada em 09/12/2026, toda na homologação (a demo só muda no passo 6):** 1) matriz de RBAC no papel ([`docs/rbac.md`](docs/rbac.md)); 2) papel do fornecedor no tratamento (operador, suboperador, controlador), **feito e testado na homologação em 09/12/2026 (migração 035)**; 3) ROPA mínimo ligado a fornecedores, fechado por padrão, **feito em 09/12/2026 na migração 036 e testado na homologação; bases legais revisadas em [`docs/lgpd-bases-legais.md`](docs/lgpd-bases-legais.md)** (a ligação com a biblioteca fica para a matriz de conformidade); 4) triagem de RIPD gerando risco no registro, **feito em 09/12/2026 na migração 037 e testado na homologação (triagem de alto risco concluída pelo Encarregado abriu o risco no registro)** (o RIPD completo, com medidas e plano, fica para depois); 5) aplicar a RBAC e revisar os papéis (**em andamento**: contatos do portal na migração 038, contato da avaliação e do cadastro na 039, menu por papel e necessidade de conhecer do dono de risco na 040); 6) levar tudo para a demo com roteiro de teste (**roteiro em [`docs/demo/promocao-i2b.md`](docs/demo/promocao-i2b.md), atualizado em 16/12/2026 para as migrações 034 a 048, com ajuste dos gestores da demo e conferência SQL antes de publicar; execução na demo aguarda ok de Tanilo**); 7) indicadores (**proposta aprovada em 09/12/2026; parte 1 feita na migração 043**, os 10 de Privacidade no banco com teste por papel; **parte 2 feita: a tela `/painel/indicadores` com detalhe por indicador e CSV dos números**; **parte 3 feita na migração 045: TPRM e Riscos do núcleo (RISK-07 aguarda o vínculo risco × controle)**; faltam a carga sintética na demo e o roteiro de teste; 30 indicadores (Privacidade, TPRM e Riscos do núcleo) em fichas no formato da ISO/IEC 27004 e da NIST SP 800-55, mapeados para LGPD, ISO 31000, 27005, 27701, 27557, 27036, 27002, NIST PF, CSF 2.0 `GV.SC` e SP 800-161, em [`docs/propostas/indicadores-privacidade.md`](docs/propostas/indicadores-privacidade.md)).

Aproveita o conteúdo das certificações **EXIN PDPF e PDPP** (GDPR, ISO/IEC 27701, DPIA, violação de dados) e da LGPD para dar à privacidade o mesmo peso da segurança. Escopo: **o que toca o fornecedor**. Ferramentas completas de ROPA, RIPD e SoA ficam como módulos futuros que reaproveitam a mesma base (ver "Suíte GRC" no fim).

**a) ROPA ligado ao fornecedor (art. 37 LGPD; art. 30 GDPR)**
- Tabela de **atividades de tratamento** da empresa (finalidade, base legal, categorias de dados e de titulares, retenção, transferência internacional) e, em cada uma, **quais fornecedores atuam como operador ou suboperador**.
- Na ficha do fornecedor: "participa de N atividades do ROPA" (**feito em 09/12/2026**: lista com link no card do papel no tratamento). Novo fornecedor, mudança de escopo ou offboarding geram a tarefa **"atualizar ROPA"**.
- **Mapa de dados (próximo, ideia de 09/12/2026):** hoje a operação se liga só a fornecedores. Prática comum em data mapping: ligar também a **sistemas e ativos** (onde o dado fica: ERP, CRM, banco, planilha, com hospedagem e país) e ao **processo de negócio** (dono, área). Isso pede uma entidade nova de sistemas/ativos, que também serve à arquitetura do fornecedor (integrações) e ao SGSI. A lista do ROPA passaria a mostrar fornecedores, sistemas e transferência internacional lado a lado.
- **Descoberta de dados assistida por IA (ideia futura, depois de sistemas e ativos; ponte para o módulo de governança de IA):** conectores MCP **só leitura e só metadados** (nomes de tabelas, colunas e pastas, nunca o conteúdo) nos sistemas cadastrados; a IA **sugere** categorias de dados e operações do ROPA, e o **Encarregado aprova** antes de qualquer gravação; cada chamada do agente (ferramenta, sistema, escopo, resultado) vai para a trilha de auditoria. Riscos a tratar antes: dado enviado ao provedor de IA (no plano gratuito o provedor pode usar as entradas para treinar, então só metadados sintéticos na demo), *prompt injection* vinda de nomes e comentários lidos nos sistemas, e tokens dos conectores com **escopo mínimo**, guardados só em variáveis de ambiente e com rotação.
- Regra do curso respeitada: o controlador registra **finalidades**; para o operador, registram-se as **categorias de tratamento por controlador**.

**b) Papel do fornecedor e due diligence de operador (art. 39 LGPD; art. 28(1) GDPR)**
- Papel: operador, suboperador, controlador ou controlador conjunto (art. 26 GDPR).
- A avaliação do operador é **due diligence de "garantias suficientes"**, não uma DPIA; o questionário pergunta sobre medidas técnicas e organizacionais.

**c) Triagem de RIPD/DPIA (art. 38 LGPD; art. 35 GDPR; WP248)**
- Checklist com os **3 casos obrigatórios** (decisão automatizada com efeito jurídico, dado sensível em grande escala, monitoramento de área pública em grande escala) e os **9 critérios do WP248** (pontuação ou perfil, decisão automatizada, monitoramento sistemático, dado sensível, grande escala, combinação de bases, titulares vulneráveis, tecnologia inovadora como IA, impedir exercício de direito).
- **2 ou mais critérios → "RIPD recomendado"**, com dono e prazo. Decidir **não** fazer exige justificativa registrada.
- Modelo de RIPD com o **conteúdo mínimo** (descrição e finalidades, necessidade e proporcionalidade, riscos aos titulares, medidas) e espaço para a consulta ao encarregado (DPO).
- Foco no **risco ao titular** (discriminação, fraude de identidade, perda financeira, perda de controle sobre os dados), não só ao negócio.

**d) Controles de privacidade by design e by default**
- Minimização, pseudonimização, criptografia, retenção e eliminação, **direitos do titular** (art. 18) com SLA, encarregado (art. 41), treinamento, **suboperadores só com autorização por escrito**.
- Mapeados também para a **ISO/IEC 27701** (Anexo A para controlador, Anexo B para operador), que entra na biblioteca do I2. Desde 09/12/2026 a biblioteca usa a **27701:2025** (Anexo A: A.1 controlador, A.2 operador); a correspondência com a 2019 veio de fonte de terceiro e o mapeamento fica "não conferido".

- **Nota de privacidade separada da nota de segurança** no scorecard (I3).
- **Aceite:** fornecedor com 2+ critérios de RIPD e sem RIPD concluído aparece no KRI; a base legal é obrigatória para fechar a avaliação; atividade do ROPA sem operador cadastrado gera alerta.

### I3 — Perfil de risco do fornecedor (antes "scorecard") · *Avaliação e decisão*
- **Nomes (SPEC 5.1f):** *rating externo* = de fora para dentro, automático; *avaliação do questionário* = o que o fornecedor declara; *qualidade da evidência* = o quanto comprova; *perfil de risco* = a tela que cruza tudo e registra a decisão. Entregue nas migrações 017, 018 e 019.
- **Entrega:** página de scorecard por fornecedor com:
  - **duas dimensões, lado a lado:**
    - **quantitativa:** nota por domínio (0–100) com peso, nota final ponderada e conceito;
    - **qualitativa:** **qualidade da evidência** (quanto das respostas foi *comprovado* por evidência e quanto foi só *declarado*), a partir do parecer da IA revisado por humano (I5);
    - as duas juntas formam uma matriz: nota alta com evidência fraca = **"confiança baixa"**, que pede diligência adicional;
  - **nota de segurança** e **nota de privacidade** separadas (I2b);
  - **conceito A a E** (A ≥ 90 · B 80–89 · C 60–79 · D 40–59 · E < 40), configurável;
  - risco inerente (tier) × risco residual (SPEC 5.2), com as regras de bloqueio em destaque;
  - **certificações do fornecedor (ISO 27001, ISO 27701, SOC 2):** organismo certificador, validade, **o escopo cobre o serviço contratado?** e **SoA do fornecedor** solicitada; controle excluído na SoA que é relevante para o serviço vira achado. Certificação válida e com escopo correto pode reduzir perguntas ("comprovado por certificação");
  - **cobertura por framework** selecionado (ex.: ISO 27001 82%, LGPD 90%, CMN 4.893 75%);
  - principais lacunas (os 5 controles com pior nota) e achados abertos;
  - **tendência entre ciclos** (nota do ciclo anterior × atual);
  - **veredito por faixa, configurável** (exemplo de partida: 86–100 aprovado; 71–85 aprovação condicional B; 51–70 aprovação condicional A, com plano de remediação obrigatório; abaixo de 50 vetado), com justificativa e possibilidade de exceção formal registrada;
  - exportação do scorecard em PDF para anexar ao processo de compras.
- **Aceite:** o cálculo fica em função SQL com testes; pesos e faixas de conceito vêm de tabelas editáveis só por admin; a decisão exige MFA e aparece na auditoria.
- **Evidência:** 3 fornecedores sintéticos, um de cada tier, com conceitos diferentes e justificados.
- **Decisão explicável (aprovada por Tanilo em 16/12/2026, não iniciado):** modelo do scorecard configurável e versionado (CISO propõe, comitê aprova, hash da versão em cada decisão, ficha da decisão lida da foto, desconto para "Sim" sem evidência, indicador de revisão do modelo). Fatias 2.1 a 2.7 e 4.1 a 4.2 em "Ordem e dependências". Cortados: contestação pelo fornecedor (**DP-01**) e indicadores de concordância com o veredito (**DP-02**). Base: LGPD art. 20 e art. 6º, ISO/IEC 27036. Detalhes em [`docs/propostas/decisao-explicavel-fornecedor.md`](docs/propostas/decisao-explicavel-fornecedor.md).

### I4 — Painel de KPIs e KRIs · *Gestão e reporte*
- **Andamento (09/12/2026):** a página `/painel/indicadores` já mostra os 10 de Privacidade (PRIV-01 a PRIV-10) em três blocos, com faixa por ícone e texto, meta, recorte crítico, detalhe por indicador (CISO e comitê veem só os números) e CSV dos números. Desde a migração 045, a mesma página traz também TPRM (TPRM-01 a 10) e Riscos do núcleo (RISK-01 a 10), com atalhos por grupo; o CSV traz os 30. Faltam a visão executiva, os filtros e a faixa por idade (30 dias fora da meta). **Redesenho aprovado e feito em 16/12/2026** (resumo no topo, "atenção primeiro", tendência pela foto diária, card mais leve, grade sem buracos; migração 047 fecha a foto ao dono de risco); a migração 048 traz a foto por área e devolve a tendência ao dono de risco, só no escopo dele: [`docs/propostas/indicadores-redesenho.md`](docs/propostas/indicadores-redesenho.md).
- **Entrega:** página `/painel/indicadores` com uma **visão executiva para a diretoria** no topo (velocímetro com a nota média da carteira, rosca com a % de fornecedores em risco crítico ou alto, barras com a distribuição por faixa e os **3 gaps mais frequentes** com o impacto no negócio, exportável em PDF), depois os indicadores abaixo, filtros por tier, conceito e período, e exportação em CSV.
- **Aceite:** cada indicador tem definição, fórmula e fonte documentadas no código e no README; os números batem com uma consulta SQL de conferência.

| Tipo | Indicador | Fórmula | Meta de exemplo |
|---|---|---|---|
| KPI | Cobertura de avaliação | fornecedores Tier 1 e 2 com avaliação válida ÷ total Tier 1 e 2 | ≥ 95% |
| KPI | Reavaliações em dia | fornecedores ativos com `next_review_at` ≥ hoje ÷ ativos | ≥ 90% |
| KPI | Tempo médio de due diligence | média de (`approved_at` − `started_at`) | ≤ 15 dias |
| KPI | Planos de ação no prazo | achados fechados até `due_date` ÷ achados fechados | ≥ 85% |
| KPI | Contratos com cláusulas mínimas | fornecedores ativos com checklist de cláusulas completo ÷ ativos | 100% Tier 1 |
| KPI | Offboarding concluído no prazo | encerramentos com checklist completo em até 30 dias ÷ encerramentos | ≥ 95% |
| KPI | Cobertura por framework | requisitos atendidos ÷ requisitos aplicáveis, por framework selecionado | acompanhar por framework |
| KPI | Questionários respondidos no prazo | respondidos até o prazo ÷ enviados | ≥ 85% |
| KPI | Tempo médio de resposta do fornecedor | média de (respondido − enviado) | ≤ 10 dias |
| KPI | Divergência declarado × externo | avaliações com ao menos uma divergência ÷ avaliações com telemetria | tendência de queda |
| KPI | Qualidade da evidência | respostas "comprova" ÷ respostas com evidência | tendência de alta |
| KPI | Concordância humano × IA | revisões que aceitaram o parecer da IA ÷ total | acompanhar |
| KRI | Distribuição de conceitos | quantidade e % de fornecedores por conceito A–E | tendência para A/B |
| KRI | Fornecedores críticos ou altos | quantidade e % por risco residual | tendência de queda |
| KRI | Críticos sem plano de ação | Tier 1 com risco crítico e sem achado aberto com dono | 0 |
| KRI | Críticos sem plano de saída | fornecedores marcados como críticos sem plano de saída aprovado | 0 |
| KRI | Críticos com risco residual alto | fornecedores críticos com risco residual alto ou crítico | tendência de queda |
| KRI | Riscos aceitos vencidos | aceites de risco com validade expirada e sem revisão | 0 |
| KRI | Concentração | % de processos essenciais que dependem de um único fornecedor | acompanhar |
| KRI | Integrações frágeis | integrações com dado pessoal ou sensível sem autenticação forte (OAuth, mTLS ou certificado) ou sem TLS 1.2+ | 0 |
| KRI | Acessos remotos sem MFA | VPN ou acesso remoto de fornecedor sem usuário nominal com MFA | 0 |
| KRI | Queda no rating externo | fornecedores Tier 1 ou críticos cuja nota externa caiu 10 pontos ou mais em 30 dias | 0 sem análise |
| KRI | Domínio sem proteção de e-mail | fornecedores sem DMARC com política `quarantine` ou `reject` | tendência de queda |
| KRI | Achados vencidos | achados abertos com `due_date` < hoje, por severidade | 0 críticos |
| KRI | Dado sensível sem evidência forte | fornecedores com dado sensível cuja criptografia foi "só declara" ou pior | 0 |
| KRI | Questionários vencidos | enviados sem resposta após o prazo, por tier | 0 Tier 1 |
| KRI | RIPD pendente | operações do ROPA sem triagem concluída (critérios da Res. CD/ANPD nº 2/2022) e triagens de alto risco sem RIPD; detalhe em [`docs/propostas/indicadores-privacidade.md`](docs/propostas/indicadores-privacidade.md) (PRIV-02 e PRIV-03) | 0 em dado sensível ou de criança |
| KRI | Certificação vencida ou fora do escopo | fornecedores cuja certificação venceu ou não cobre o serviço | 0 Tier 1 |
| KRI | Violações de fornecedor sem decisão | incidentes de fornecedor sem decisão de comunicação registrada | 0 |
| KRI | Nota alta com evidência fraca | fornecedores com conceito A/B e qualidade de evidência < 50% | acompanhar |
| KRI | Transferência internacional sem base | fornecedores com transferência e sem mecanismo do art. 33 da LGPD | 0 |
| KRI | Ativo sem avaliação | fornecedores com status `ativo` sem scorecard aprovado | 0 |
| KRI | Acesso não revogado após encerramento | fornecedores `encerrado` sem revogação de acesso comprovada | 0 |
- **Relatório de uma página para a diretoria** (ideia do mercado). Desenho aprovado em 21/12/2026, página 67 do PDF citado em [`ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).

### I5 — Evidências, triangulação e IA embarcada · *Due diligence*
- **Triangulação em três fontes:** (1) **autodeclaração** do fornecedor; (2) **perícia da evidência** (o documento prova o controle?); (3) **telemetria externa** opcional: importação do relatório de um serviço de *security rating* da superfície de ataque (nota geral e por fator, achados por severidade). Nota híbrida configurável (padrão 50% qualitativa + 50% externa; sem telemetria, 100% qualitativa).
- **Rating externo próprio (passivo e gratuito):** a partir do domínio do fornecedor, a plataforma calcula uma nota de 0 a 100 por categoria, só com **checagens passivas** de informação pública: e-mail (SPF, DKIM, DMARC com política), certificado e TLS (validade, versão mínima, HTTPS forçado), cabeçalhos de segurança HTTP (HSTS, CSP, X-Frame-Options, X-Content-Type-Options), superfície exposta (subdomínios em registros públicos de certificados, crt.sh) e DNSSEC. Histórico por data, alerta quando a nota cai, e a nota entra como 3ª fonte da triangulação (ou o relatório de um serviço pago é importado no lugar, se a empresa tiver).
- **Limites do rating externo:** **sem varredura ativa** (portas, vulnerabilidades, força bruta) sem autorização escrita do fornecedor, por risco legal (Lei 12.737/2012) e termos dos provedores; checagem de vazamentos fora por enquanto (as fontes gratuitas exigem provar a posse do domínio); atualização semanal com limite de chamadas para caber no plano gratuito; a tela diz que é uma visão de fora e não substitui a avaliação; cada coleta grava data, fonte e resultado bruto (trilha de auditoria).
- **Detecção de divergência:** o sistema marca quando o declarado conflita com o externo (por exemplo, declara gestão de vulnerabilidades madura, mas a telemetria mostra correções atrasadas).
- **Regras de avaliação da IA:** "política existe" não é controle implementado (exige prova de operação: configuração, log, relatório, teste); evidência genérica, **vencida** ou sem data vale como falha; sem evidência, a IA escreve "não há evidência suficiente"; respostas "Não", "Não informado" e N/A sem justificativa contam como lacuna.
- **Consistência:** temperatura baixa e fixa, **frameworks citados no prompt**, versão do prompt e do modelo gravadas, e opção de escolher o modelo (modelos melhores para ler diagramas de arquitetura e prints).
- **Validade da evidência:** leitura de datas e assinaturas em PDFs e imagens (OCR) para marcar documentos vencidos.
- **Entrega:** upload de evidência sintética (bucket privado); botão "Analisar com IA" que classifica a evidência (comprova / só declara / insuficiente / contradiz) com justificativa; revisão humana obrigatória; o veredito revisado alimenta o scorecard.
- **Segurança:** chave do Gemini só no servidor; limite de chamadas por usuário (SPEC S6); defesa contra prompt injection (S7), com uma evidência sintética "maliciosa" no seed para demonstrar; modelo e versão do prompt gravados em `ai_reviews`.
- **Aceite:** a IA nunca altera a nota sozinha; a divergência entre humano e IA alimenta o KPI de concordância.
- **IA cita o trecho da evidência e a pessoa confirma**: a sugestão nunca muda a nota sozinha, e o arquivo do fornecedor é tratado como conteúdo não confiável. Desenho aprovado em 21/12/2026, página 62 do PDF citado em [`ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).

### I6 — IA de apoio ao analista · *Due diligence e decisão*
- **Entrega:** (a) resumo executivo do scorecard gerado por IA; (b) sugestão de achados e plano de ação (severidade e prazo) para cada controle fraco, que o analista edita antes de salvar.
- **Aceite:** todo texto gerado fica marcado como "sugerido por IA" até ser aprovado por uma pessoa e aparece na trilha de auditoria.

### I7 — Contratação e onboarding · *Contratação e onboarding*
- **Entrega:** checklist de cláusulas por tier (DPA ou cláusulas de tratamento de dados da LGPD, direito de auditoria, notificação de incidente com prazo, confidencialidade, suboperadores, transferência internacional, SLA de segurança, devolução ou eliminação de dados no fim do contrato, **à escolha da empresa contratante**; conteúdo mínimo do contrato com operador inspirado no art. 28(3) do GDPR e no art. 39 da LGPD); campo de evidência por cláusula (trecho do contrato sintético); bloqueio: o status `ativo` só é liberado com scorecard aprovado e cláusulas mínimas do tier marcadas.
- **Reprodutibilidade:** cláusulas em `templates/clausulas.csv`, editáveis pela empresa.
- **Aceite:** tentar ativar sem os requisitos falha no banco (não só na tela) e aparece na auditoria.
- **Checklist de contrato.** Desenho aprovado em 21/12/2026, página 68 do PDF citado em [`ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).

### I8 — Monitoramento contínuo, achados e reavaliação · *Monitoramento e tratamento de achados*
- **Entrega:** achados com dono, **prazo definido pelo SLA da severidade** (configurável por nível de risco), status, evidência de correção validada pelo analista, integração opcional com **Jira** (cria e acompanha o ticket) e **resposta ao risco** em 4 opções: **tratar** (mitigar), **aceitar** (com aceite formal: quem, até quando, justificativa), **evitar** (encerrar a atividade) ou **transferir** (seguro ou contrato, lembrando que a responsabilidade legal perante o titular continua da empresa); alertas no painel para reavaliações que vencem em 30 dias e achados vencidos; registro de **eventos de gatilho** (incidente no fornecedor, mudança de escopo, notícia relevante) que abre reavaliação antecipada; **incidente no fornecedor com régua de decisão**: classificar evento ⊃ incidente ⊃ violação de dados pessoais; sem risco provável → só documentar; com risco → comunicar a ANPD em **3 dias úteis** (Res. CD/ANPD 15/2024); alto risco → ANPD e titulares; o operador avisa o controlador sem demora; **toda violação fica documentada**, mesmo a não comunicada; novo ciclo de avaliação que copia as respostas anteriores para revisão.
- **Aceite:** KRIs de achados vencidos e reavaliações em dia mudam quando os dados mudam; aceite de risco vencido volta a ser achado aberto.
- **Antecipado (migração 008):** achados gerados pelas respostas com SLA por severidade e ligação achado ↔ risco. **Migração 009:** plano de ação com validação por outra pessoa, risco alvo e revisão periódica do risco. **Migração 010:** plano de ação no portal do fornecedor. **Falta no I8:** Jira, eventos de gatilho, incidente no fornecedor e novo ciclo de avaliação.
- **Alertas entre avaliações, consulta aos afetados em um incidente e mapa de concentração** (ideias do mercado). Desenho aprovado em 21/12/2026, páginas 64 a 66 do PDF citado em [`ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).

### I9 — Offboarding · *Offboarding*
- **Feito em 09/12/2026 (migração 041, primeira parte):** o banco recusa encerrar fornecedor com risco aberto ou em tratamento, e fornecedor ativo passa por "Em offboarding"; risco encerrado guarda motivo e evidência (ex.: certificado de destruição). O checklist completo abaixo continua por fazer.
- **Feito em 16/12/2026 (migração 046):** o certificado vai como arquivo (PDF, PNG ou JPG, com SHA-256, imutável) ao encerrar o risco; motivo precisa de duas palavras diferentes. **Validado na homologação em 16/12/2026:** TI sem fornecedor "Sem dono" (Xi Data Center e Lambda IA adotados pelo gestor com aviso "dono transferido"), motivo "TESTE TESTE" recusado e risco encerrado com PDF fictício anexado e aberto pelo link.
- **Entrega:** checklist de encerramento: revogação de acessos lógicos e físicos, devolução **ou** eliminação de dados, conforme escolha da empresa, com certificado (evidência); atualização do ROPA, encerramento de integrações e credenciais, retenção mínima de registros, data de encerramento do contrato; status `encerrado` só após o checklist completo.
- **Aceite:** fornecedor encerrado sai dos KPIs de ativos e entra no KRI de acesso não revogado até a evidência ser anexada.
- **Checklist de saída.** Desenho aprovado em 21/12/2026, página 68 do PDF citado em [`ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).

### I10 — Guia de reprodução ("use na sua empresa")
- **Entrega:** `docs/REPRODUZIR.md` com o passo a passo de fork → Supabase → Vercel → migrações → primeiro admin; modelos (`templates/`) de controles, pesos, faixas de conceito, perguntas de tiering e cláusulas; checklist de segurança para produção (região `sa-east-1`, backups, plano pago, SSO, revisão jurídica do uso de IA com dados reais, DPA com o provedor de IA, RIPD).
- **Aceite:** uma pessoa sem acompanhamento sobe uma cópia limpa seguindo só o guia (teste com uma conta nova).

### I11 — Demo e publicação
- **Status (06/12/2026):** demo **por convite** entregue no lugar da `/demo` anônima (migrações 027 e 028): projeto Supabase e Vercel separados, papel `visitante` só leitura, convite com validade, MFA e `access_log`. Ambientes e promoção `main` → `release` documentados no README.
- **16/12/2026:** tour guiado do visitante (5 passos, pular e rever, estado só no navegador, sem gravação no banco) e seed da história (`supabase/seed/demo_historia.sql`), aprovados por Tanilo. Proposta em [`docs/propostas/tour-visitante.md`](docs/propostas/tour-visitante.md). Vai para a demo junto com o passo 6 do I2b ([`docs/demo/promocao-i2b.md`](docs/demo/promocao-i2b.md)).
- **Entrega restante:** **`docs/SGSI.md` da própria plataforma**: escopo, riscos do app, e uma **SoA da plataforma** (controles da ISO 27001 Anexo A aplicados ou não, com justificativa e ligação para o código e as evidências: MFA, RLS, auditoria, gestão de segredos, incidente 2026-12-05-01); README final com arquitetura, prints, decisões de segurança e o incidente 2026-12-05-01 como estudo de caso; repositório público com ruleset na branch main.
- **Aceite:** varredura de segredos no histórico antes de tornar o repositório público; demo funciona sem login.

### I12 — IAM corporativo: SSO e SCIM · *Próximo passo de IAM (não iniciado)*
- **Entrega:** login único (SSO) por **OIDC** com Microsoft Entra ID e Google Workspace (disponível no Supabase Free); **SAML 2.0** só no plano pago do Supabase, registrado como decisão de custo; papel vindo de grupo do provedor de identidade (sem promoção manual); **SCIM** para criar, mudar de área e desligar pessoas a partir do provedor, substituindo a manutenção manual de "Áreas e pessoas" e disparando o desligamento já existente (transferência de dono, migração 004).
- **Convite automático por e-mail (depois):** hoje o admin envia o convite à mão. A automação fica numa função isolada no servidor, com a chave privilegiada só nela (nunca no app), limite de envio, log de cada envio e o mesmo texto da mensagem copiada; entra junto com SSO e SCIM.
- **Aceite:** login de usuário sintético pelo provedor com MFA do próprio provedor; desativar no provedor corta o acesso e transfere fornecedores e riscos; MFA local continua obrigatório para contas que não vêm do SSO; tudo na trilha de auditoria.

### Melhorias de usabilidade e visual (pedido de 08/12/2026, não iniciado)

- **Paliativo de 09/12/2026 (PR 74):** na Biblioteca, clicar num framework filtra a lista e leva a tela até o resultado, com a faixa "N controles mapeados para X" e o link "Limpar filtro". Antes, a página recarregava no topo e o filtro parecia não fazer nada.
- **Biblioteca por framework (proposta de 09/12/2026, depois):** Tanilo achou a lista de controles confusa: não dá para entender o que cada controle cobre no framework escolhido. Proposta: clicar no card abre uma página do framework (`/painel/biblioteca/[framework]`) com os **requisitos do framework** (código e título curto) e, embaixo de cada um, os controles internos que o atendem; busca por texto; requisito sem controle aparece em destaque como lacuna; versão e data de conferência no topo. Alternativa mais leve: gaveta lateral com o mesmo conteúdo. Recomendação: a página, porque tem link próprio, funciona no celular e serve de matriz de conformidade por framework.
  - **Aceite:** escolher ISO27701 mostra os 11 requisitos A.1/A.2 com seus controles; nenhum requisito sem controle passa despercebido; o filtro atual da lista pode sair.
- **Objetivo:** deixar a plataforma mais prática de usar e mais bonita, sem trocar a stack.
- **A levantar antes de mexer:** os 5 fluxos mais usados (cadastrar fornecedor, tiering, enviar questionário, revisar respostas, decidir) contados em cliques e telas; pontos onde o usuário não sabe o próximo passo; consistência de tabelas, formulários, estados vazios e mensagens de erro; leitura no celular; contraste e acessibilidade (WCAG 2.2 AA).
- **Links e filtros nas listas (pedido de 09/12/2026, a partir do Registro de riscos):** cada campo que aponta para outra entidade vira link: título do risco → detalhe do risco; origem (ex.: RIPD-001, nome do fornecedor) → a triagem ou a ficha de origem; dono → a pessoa e a área em "Áreas e pessoas"; "acima do apetite" → o apetite da categoria. Os filtros aplicam ao escolher a opção, sem clicar em "Filtrar" (o botão fica só para quem navega sem JavaScript), mantendo os filtros na URL para compartilhar e voltar. Vale para todas as listas (riscos, fornecedores, avaliações, ROPA, triagens, aceites).
  - **Aceite:** no Registro de riscos, dá para chegar à triagem, ao dono e ao apetite em um clique; mudar um filtro atualiza a lista sem outro clique, com o filtro anunciado para leitor de tela (`aria-live`).
- **Possíveis entregas:** "próximo passo" destacado na ficha do fornecedor, assistente passo a passo para o tiering (encaixa com a pergunta de integração do I2d), filtros salvos nas listas, componentes padronizados e prints novos para o README.
- **Aceite:** antes e depois com prints e contagem de cliques nos 5 fluxos; nenhuma regressão nos testes E2E.
- **Busca geral com Ctrl K** (ideia do mercado, depois da prioridade 2). Desenho aprovado em 21/12/2026, página 61 do PDF citado em [`ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).
- **Situação em 21/12/2026:** os 5 fluxos foram medidos e as entregas viraram os 41 itens de [`ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md).

### Revisão de UX com base na série ISO 9241 (pedido de 09/12/2026, futuro)

- **Pedido de Tanilo:** pensar depois em UX e boas práticas para a plataforma inteira.
- **Escopo:** revisão de UX da plataforma com base na série ISO 9241 (partes 11, 110, 161, 171 e 210), com **design system** (componentes, estados e tokens documentados), **acessibilidade** (WCAG 2.2 AA como critério verificável) e **métricas de usabilidade** (eficácia, eficiência e satisfação medidas nos fluxos principais).
- **Como começar:** usar o levantamento da seção "Melhorias de usabilidade e visual" (5 fluxos em cliques e telas) como linha de base; o processo centrado no usuário segue a 9241-210 (entender o contexto de uso, definir requisitos, desenhar, avaliar e repetir).
- **Já aplicado em pequeno:** a tela de indicadores (09/12/2026) segue os princípios registrados em [`docs/ux-iso-9241.md`](docs/ux-iso-9241.md), sem criar componente novo de base.
- **Aceite:** design system publicado no repositório; checagem automática de acessibilidade nas telas principais sem erro grave; antes e depois das métricas nos 5 fluxos.

### RBAC: revisão dos papéis e matriz papel × ação (pedido de 09/12/2026, em andamento)

- **09/12/2026:** item 1 em rascunho em [`docs/rbac.md`](docs/rbac.md), aguardando aprovação. Os itens 2 a 5 entram depois do ROPA e do RIPD (passo 5 da sequência do I2b), porque eles mudam a matriz.

Pedido de Tanilo: revisar todos os papéis e definir o controle de acesso (RBAC) da aplicação de forma explícita, na interface e no banco.

- **Achados de 09/12/2026:** papéis só leitura (ex.: Encarregado) viam botões e telas de equipe, como enviar questionário, dar acesso ao portal e montar questionário. O banco recusa essas ações, sem resíduo nem linha na trilha (teste B4 em `supabase/tests/034_privacy_pf11_dpo_test.sql`). Parte dos botões já foi escondida; o restante entra na matriz. "Nova solicitação" continua visível a todo membro **por desenho** (SPEC 5.1).
- **Entrega:**
  1. **Matriz papel × ação** em `docs/rbac.md`: linhas = ações (ver, cadastrar fornecedor, pedir contratação, montar e enviar questionário, revisar resposta, decidir, aceitar risco por nível, apetite, controles obrigatórios, biblioteca, portal do fornecedor, áreas e pessoas, visitantes, trilha); colunas = `admin`, `analyst`, `risk_owner`, `ciso`, `committee`, `dpo`, `visitante`, contato do fornecedor; cada célula diz **permitido / negado / só os próprios** e **onde é aplicado** (política RLS ou função).
  2. **Uma fonte da verdade na interface:** trocar os `role === "admin" || role === "analyst"` espalhados por um helper `can(role, ação)` em `lib/`, gerado da mesma matriz.
  3. **Teste automático da matriz no banco:** um script SQL que, para cada papel, tenta cada ação e compara com a matriz (permitido passa, negado falha sem deixar resíduo nem linha na trilha).
  4. **Revisar o que cada papel enxerga** (menus, botões, abas), não só o que grava. Ex.: o Encarregado deve ver "Modelos de questionário"? E o dono de risco?
  5. Decidir o que o `dpo` ganha quando o ROPA e o RIPD existirem (I2b).
- **Aceite:** matriz aprovada por Tanilo; teste da matriz passando na homologação; nenhum botão visível para quem o banco recusa; SPEC seção 2 aponta para a matriz.
- **Feito em 09/12/2026:** gestor com várias áreas vê todas as que gere (migração 042); troca de gestor só pelo admin, com motivo na trilha; revisão periódica de acessos inclui o gestor de cada área (`docs/rbac.md`, seção 8).
- **Próximo: tela de recertificação de acessos** com o "confirmo" de cada gestor de área (pessoas lotadas, gestor, donos transferidos, contatos do portal), registrada e aprovada pelo CISO.
- **Próximo: papel "membro da área, só leitura"** (decisão de Tanilo em 09/12/2026: fica para depois). O RBAC define o que a pessoa faz e a área define onde ela atua: um papel novo, por exemplo `area_viewer`, lê os fornecedores, riscos, ROPA e triagens de RIPD da área de lotação, sem assinar aceite e sem poder ser dono de fornecedor ou de risco. **Por que depois:** exige uma migração e o reteste de cerca de 15 políticas de leitura (040), do ROPA, do RIPD e de várias telas. **Enquanto isso:** risco aceito RA-05 (SPEC 7.5): quem só precisa ler recebe um papel maior do que precisa.
- **Próximo: delegação temporária com prazo** (férias, ausência). O gestor ou o admin delega a visão de uma área a outra pessoa por um período, com motivo, data de fim obrigatória e expiração automática; a delegação aparece na recertificação de acessos e fica na trilha. Não transfere responsabilidade: aceite e dono continuam com o titular.

### Melhorias de segurança sem custo (opcionais)

- **Checagem de publicação no CI:** um workflow (permissão só leitura) que roda o gitleaks em cada PR e recusa CNPJ ou CPF com dígito verificador **válido** nos seeds e docs, para garantir que nenhum dado sintético coincide com um real. Base: [`docs/publicacao-segura.md`](docs/publicacao-segura.md).
  - **Aceite:** PR com uma chave de teste ou um CNPJ válido falha no check; o check fica obrigatório no ruleset da `main`.

- **Logout por inatividade no próprio app** (trata o risco aceito RA-01, SPEC 7.1, sem o plano Pro): um componente no layout do painel e do portal do fornecedor conta o tempo sem interação (teclado, mouse, toque, rolagem, volta para a aba), sincronizado entre abas. Depois de **X minutos** (padrão 30, em `org_settings`, só o admin altera, auditado) mostra um aviso de 60 segundos com "Continuar conectado"; sem resposta, chama `signOut({ scope: "local" })`, que revoga o refresh token daquela sessão no servidor, e volta para o login com a mensagem "Sessão encerrada por inatividade".
  - **Limite:** o controle roda no navegador. Um refresh token já roubado continua valendo até ser revogado; só o inactivity timeout do Supabase Pro fecha isso no servidor. Por isso o RA-01 continua registrado, com impacto menor.
  - **Aceite:** teste E2E com relógio simulado (aviso aos X−1 minutos, logout aos X, outra aba também sai); depois do logout o refresh token antigo é recusado; nenhuma chave nova nem permissão nova.

- **Captcha no login e no pedido de código** (reduz o risco aceito RA-02, SPEC 7.2): Cloudflare Turnstile (gratuito) ou hCaptcha, ligado em Supabase › Authentication › Attack Protection, com o widget no login da equipe, no `/visitante/entrar` e no portal do fornecedor; o token vai em `options.captchaToken`. A chave secreta fica só no Supabase; o app recebe só a chave pública.
  - **Aceite:** login e pedido de código sem token de captcha são recusados pelo Auth; o fluxo de visitante e fornecedor continua com no máximo um clique a mais; nenhum segredo novo no app.

- **Cancelar convite de visitante:** botão "Cancelar convite" na tela Visitantes da demo para convites com status "Convite enviado". Hoje o convite só some quando vence (7 dias). Uma função `revoke_visitor_invite(email)`, só admin, marca o convite como cancelado (sem apagar), e o cancelamento vai para a trilha de auditoria. Fecha o ciclo conceder, renovar e revogar.
  - **Aceite:** convite cancelado não deixa criar a conta no primeiro código; aparece como "Convite cancelado" na lista; analista e visitante não conseguem cancelar; o registro fica no `audit_log` com quem cancelou e quando.

- **Minimizar dado pessoal na trilha e definir retenção** (corrige o risco aceito RA-04, SPEC 7.4; **obrigatório antes de qualquer uso com dado real**): (1) no gatilho `audit_row_change`, trocar e-mail e nome de contato por hash SHA-256 com sal do projeto (guardado em `org_settings`, só o admin lê) em `vendor_contacts`, `vendors`, `assessments`, `visitor_invites` e `signup_allowlist`; (2) prazo por tipo de registro (proposta: decisões, aceites e cartas 5 anos; demais 2 anos; `access_log` 12 meses), aprovado pelo comitê; (3) expurgo só por função `security definer` chamada por migração ou pg_cron, que grava antes um resumo (quantas linhas, de que período) numa tabela também append-only;
  - **Aceite:** novo contato aparece na trilha só com hash; o id continua rastreável; expurgo de teste numa base descartável apaga só o que venceu e deixa o resumo; ninguém apaga fora da função; RA-04 encerrado no SPEC.

- **Registrar tentativas negadas pela trava** (limitação da trilha, SPEC seção 7): hoje uma aprovação recusada por controle obrigatório não deixa rastro, porque a transação é desfeita. Uma tabela `denied_attempts` (quem, quando, ação, motivo), gravada pelo servidor do app depois do erro, mostraria quem tentou passar por cima da regra.
  - **Aceite:** tentar aprovar a Rô Marketing com o eliminatório aberto grava uma linha com usuário, papel e motivo; ninguém altera nem apaga; aparece num filtro da trilha.

## Suíte GRC (depois do TPRM)

A mesma base (biblioteca de controles, trilha de auditoria, IA com revisão humana) vira outros módulos do portfólio:
- **Gerador de ROPA completo** (modelo do guia gov.br), partindo do ROPA ligado a fornecedores do I2b.
- **RIPD completo**, partindo da triagem e do modelo do I2b.
- **SGSI e SoA**: calculadora de gap da ISO 27001 e 27701 com SoA editável, reaproveitando a biblioteca multi-framework do I2.

## Ordem e dependências

`I0 → I1 → I2 → I2a → I3 (scorecard) → I4 (indicadores)` é o caminho mínimo para ter um produto apresentável. `I2b`, `I5` e `I6` podem começar depois de `I2`. `I7`, `I8` e `I9` completam o ciclo de vida. `I10` e `I11` fecham a versão 1.0 pública.

**Próximas etapas (ordem aprovada por Tanilo em 16/12/2026, revista em 19/12/2026 com a promoção para a demo por último, e em 20/12/2026 com a etapa 1b de correção antes da D1), uma fatia por PR:**

> **Escopo travado até a demo (decisão de Tanilo em 21/12/2026, 23h47):** até a promoção para a demo (etapa 5) entra só o que já está nesta lista (D1, PRIV-01 fase 2, perfis de peso (cancelada em 22/12/2026), fatias UX e promoção). Nada novo entra, **exceto correção de segurança**. Achado das conferências da etapa 5.0 só entra antes da demo se for de segurança ou da lógica de decisão; o resto vai para depois da demo.

1. **Segurança das evidências**
   - 1.1 `can_read_evidence()` passa a usar `can_see_vendor()`: dono de risco de outra área não lê evidência pelo caminho do arquivo. Aceite: teste SQL com a recusa por papel e área. **Feita na migração 049 e homologada em 19/12/2026** ([evidência](docs/homologacao/2026-12-19-049-evidencia-escopo.md)).
1b. **Correção da lógica de decisão** (aprovada por Tanilo em 20/12/2026, antes da D1: versionar um modelo com falha só congelaria a falha). 21 achados de duas revisões, 11 PRs, cada um com teste que falha antes e passa depois. Plano completo em [`docs/propostas/correcao-logica-decisao.md`](docs/propostas/correcao-logica-decisao.md); testes em [`supabase/tests/regressao/`](supabase/tests/regressao/README.md).
   - **Fase 0, contenção e testes**
     - C0.1 Testes automáticos no GitHub (Node e SQL), com os casos da revisão independente como afirmações. **Feita no PR 112 (20/12/2026).**
     - C0.2 Escopo por área nas funções `security definer` (`vendor_scorecard`, `mandatory_status`, `mandatory_gaps`, `questionnaire_coverage`), nas políticas de `questionnaires` e `questionnaire_items`, e teste de catálogo. **Feita na migração 050 (PR 113) e homologada em 20/12/2026** ([evidência](docs/homologacao/2026-12-20-050-escopo-funcoes.md)).
     - C0.3 Contenção do admin: sem `UPDATE` nas tabelas do modelo nem no peso e no "ativo" dos controles; admin fora de `decide_vendor`. **Feita na migração 051 (PR 114) e homologada em 20/12/2026** ([evidência](docs/homologacao/2026-12-20-051-contencao-admin.md)).
     - S1 Convite com login (achado da homologação da 053, decisão do Tanilo em 20/12/2026): o link do e-mail vira só convite e leva ao login por código; anônimo perde `portal_open`, `portal_save`, `portal_submit`, `portal_actions_open` e `portal_action_submit`; toda resposta fica na trilha com a pessoa. **Feita na migração 055 (PR 119) e homologada em 20/12/2026** ([evidência](docs/homologacao/2026-12-20-054-055-tier-e-convite.md)). Depois, U1 e U2 (formulário novo, mockups aprovados em 20/12) antes da demo. **U1 feita (PR 129, sem migração) e homologada em teste de tela em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-u1-questionario.md)): campo conforme a resposta, seções com progresso próprio, itens obrigatórios com selo, salvamento automático por pergunta e etapa "Revisar e enviar" com a lista do que falta e declaração de quem envia. **U2 feita (PR 130, migração 061) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-061-pergunta-condicional.md)): pergunta de entrada e detalhe em texto; 11 (TP-DAD-02) pede países e regiões; 32 (TP-PRI-03) abre com "Há transferência internacional?" e "Não" vira N/A que o analista precisa aceitar (decisão do Tanilo em 21/12). Limite conhecido: `mandatory_status` ainda conta esse N/A como não atende em controle obrigatório (conservador; hoje só a TP-PRI-03, que é bloqueio, tem entrada). **U2.1 feita (PR 131, migração 062) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-062-e-cargas-demo.md)): a carga da demo mostrou que Tier 1 com Privacidade só na TP-PRI-03 que responde "Não" na entrada caía em inconclusivo e só podia ser vetado; agora o N/A de entrada aceito é "não se aplica" (decisão do Tanilo em 21/12: corrigir já). **Ajustes das cargas da demo feitos (PR 132) e aplicados na homologação em 21/12/2026** (mesma evidência): a carga do ciclo completo (Épsilon) voltou a rodar com as regras novas (sem portal anônimo, 13 perguntas, entrada "Não" na transferência, MFA comprovado); carga nova `demo_ciclo_curto.sql` dá ciclo curto real aos fornecedores ativos sem decisão e reavalia decisão com veredito mudado (Eta Telecom na homologação); a conferência da demo ganhou as linhas 30 e 31 (as duas deram 0 na homologação).
   - **Fase 1, nota e bloqueios** (cada fatia sobe a versão da regra, I3-v2.1, v2.2…)
     - C1.1 Piso de tiering: dado sensível em volume médio ou alto, ou acesso lógico, é Tier 1; avaliação de tier inferior fica "desatualizada". **Feita na migração 052 (PR 115) e homologada em 20/12/2026** ([evidência](docs/homologacao/2026-12-20-052-piso-tiering.md)).
     - C1.2 Regra única de falha de controle (`control_fails`) para bloqueio, obrigatório e achado: Não, Parcial, insuficiente, contradiz ou N/A recusado. Bloqueio e obrigatório aplicáveis não aceitam N/A (exceção só pela alçada de CISO ou comitê). Parecer obrigatório em bloqueio e obrigatório em qualquer tier, e em todo Sim/Parcial no Tier 1 e 2. Confiança baixa limita o veredito a condicional B. **Migração 053, aplicada e homologada na tela em 20/12** (`docs/homologacao/2026-12-20-053-regra-unica-falha.md`). Abertos da homologação: pergunta 32 condicional em controle obrigatório (reescrever) e link do fornecedor sem login (decisão do Tanilo). Antes da etapa 5: ajustar as cargas da demo para dar parecer antes de concluir.
     - C1.3 Questionário amarrado ao tier do fornecedor (trava em `assessments_guard`); bloqueios aplicáveis sempre incluídos; bloqueio ausente = "não avaliado". **Feita na migração 054 (PR 117) e homologada em 20/12/2026** ([evidência](docs/homologacao/2026-12-20-054-055-tier-e-convite.md)). Ordem mantida por decisão do Tanilo em 20/12: C1.4 e C1.5 antes de U1 e U2.
     - C1.4 Fórmula: desconto para Sim sem evidência (era a 2.6), piso por domínio crítico (Tier 1 abaixo de 25 veta; 25 a 50, condicional A), cobertura mínima, estado "inconclusivo" e comparação sem arredondar. **Feita na migração 056 (PR 121) e homologada em 20/12/2026** ([evidência](docs/homologacao/2026-12-20-056-formula-nota.md)). Abaixo de 50 também limita a condicional A em Tier 2 e 3 (recomendação A2 da revisão). Antes da etapa 5: a carga da demo decide pelo veredito calculado; se der inconclusivo, precisa registrar vetado ou completar as respostas.
     - C1.5 Transição: versão da regra gravada na avaliação ao concluir e em cada decisão; relatório das decisões vigentes que mudariam pela regra nova, cada uma reavaliada ou confirmada por escrito. **Feita na migração 057 (PR 122) e homologada em 20/12/2026** ([evidência](docs/homologacao/2026-12-20-057-versao-regra.md)): `decisions_rule_drift()` (lista no escopo de quem vê, na tela Modelo do scorecard) e `review_decision_rule()` (analista confirma ou manda reavaliar, no perfil de risco; tabela `decision_rule_reviews`, append-only). A homologação achou 1 decisão afetada (Eta Telecom, carga da demo): entra nos ajustes das cargas antes da etapa 5.
   - **Fase 2, processo e alçadas**
     - C2.1 Residual, inerente, categoria e resposta do risco só por `review_risk`; queda de dois níveis ou mais pede segunda pessoa. **Feita na migração 058 (PR 123) e homologada em 20/12/2026** ([evidência](docs/homologacao/2026-12-20-058-residual-revisao.md)): UPDATE direto só nas colunas de dono; queda de dois níveis ou mais de 8 pontos (no residual ou no inerente) vira pedido em `risk_review_requests` e só vale com CISO ou comitê (com MFA, no escopo, nunca quem pediu); pedido recusado não muda o risco; revisão não troca a resposta para "aceitar" (aceite tem fluxo próprio). De quebra fecha o caso G02 da U16 (sem UPDATE no status, a flag de sessão não libera nada).
     - C2.2 Ciclo da decisão: "ativo" exige decisão vigente; decisão vence na reavaliação; desmarcar crítico e adiar reavaliação com alçada; exceção volta ao comitê quando o fornecedor vira crítico. **Feita na migração 059 (PR 125) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-059-ciclo-decisao.md)): "Em contratação" e "Ativo" exigem decisão vigente, não vetada e na validade; toda decisão vale até a próxima reavaliação (recalculada pelo tier quando a decisão entra em vigor; a exceção vence no que vier antes) e vira "vencida" (pg_cron diário); a data da reavaliação não muda à mão; desmarcar crítico só por CISO ou comitê (`uncheck_vendor_critical`); exceção aprovada sem o comitê volta para pendente quando o fornecedor vira crítico (`approved_role` gravado). Adiar a reavaliação com aprovação fica para depois, se fizer falta: hoje a data só é calculada.
     - C2.3 Achados para N/A recusado, insuficiente e contradiz; bloqueio sempre crítico; rebaixar ou descartar achado de bloqueio pede segunda pessoa. **Feita na migração 060 (PR 127) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-060-achados-falha.md)): regra de achado v2 (regra única de falha da 053), achado de bloqueio crítico e marcado, rebaixar ou descartar achado de bloqueio (e rebaixar mais de um nível) só por CISO ou comitê (`decide_finding_exception`). Avaliações concluídas antes da 060 não ganham achados novos sozinhas: a prova conta quantas ficaram com falha sem achado. Com a C2.3 a suíte de regressão fica sem pendentes.
2. **Decisão explicável (D1)**, detalhes na seção 6 da [proposta](docs/propostas/decisao-explicavel-fornecedor.md)
   - 2.1 Tela Configurações › Modelo do scorecard, só leitura. **Feita em 19/12/2026 (`/painel/modelo-scorecard`, sem migração).** A tela homologou em 19/12; o redesenho com o nome "Metodologia de avaliação" (2.1b) volta depois da Fase 1 da 1b, já com as regras novas.
   - 2.2 Versão (M-2026-01) e hash gravados em cada decisão, com a foto completa (inclui bloqueios e mínimo de evidência). **Feita (PR 135, migração 065) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-065-versao-modelo.md)): tabela `scorecard_models` com M-2026-01 congelada (JSON canônico e SHA-256 de pesos, faixas, vereditos, bloqueios e parâmetros); toda decisão nova grava `model_version`, `config_sha256` e `model_hash_ok` pelo banco, e a foto ganha o modelo inteiro e todas as respostas; decisões antigas ficam "anteriores ao versionamento"; a decisão gravada fica imutável (só mudam situação, aprovação e validade). Modelo mexido direto no banco não trava a decisão ainda (isso é a 2.5), mas a marca e aparece na tela. Teste `r42`.
   - 2.3 Ficha da decisão lida da foto, com quem decidiu e aprovou. **Feita na migração 066 (PR 136) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-066-ficha-decisao.md)): ficha em página própria, ligada ao perfil de risco e ao histórico; nome e papel de quem decidiu e de quem aprovou congelados na data; achados abertos na data na foto (condições); aviso de modelo alterado; cálculo de hoje só como prévia. Teste `r43`.
   - 2.4 Proposta (CISO) e aprovação (comitê) de nova versão; na demo, M-2026-02 com Vulnerabilidades 10 e Privacidade 14. **Feita na migração 067 (PR 137) e homologada em 21/12/2026, com a M-2026-02 aprovada na homologação** ([evidência](docs/homologacao/2026-12-21-067-proposta-modelo.md)): proposta com motivo na tela Modelo do scorecard (pesos dos domínios e faixas de conceito e de veredito, conferidos antes do envio e pelo banco), aprovação ou recusa pelo comitê com parecer, nunca por quem propôs; aprovada, vira a versão vigente M-AAAA-NN e a anterior fica no histórico com data de fim. Teste `r44`. A régua única de conceito e veredito e as faixas por tier (U4 e U9) mudam a regra de cálculo e foram propostas como fatia própria (2.4b).
   - 2.5 Trava no banco contra mudança direta nas tabelas do modelo. **Feita na migração 068 (PR 138) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-068-trava-modelo.md)): gatilho nas tabelas `score_*` e nos parâmetros do modelo em `org_settings` recusa insert, update, delete e truncate fora da aprovação do comitê, para todos os papéis (inclusive o dono do banco); a aprovação liga uma marca de operação só na própria transação. Burla deliberada do dono (desligar o gatilho) segue visível pelo hash, pela marca na decisão e pela trilha. Teste `r45`.
   - 2.4b Régua única de conceito e veredito, sem faixas por tier (U9; U4 na parte de tier fica como está por decisão, DP-03). **Feita na migração 069 (PR 139) e homologada em 21/12/2026, com a M-2026-03 aprovada** ([evidência](docs/homologacao/2026-12-21-069-regua-unica.md)): proposta de versão nova só passa com o conceito A, B e C começando na nota de aprovado, condicional B e condicional A; a tela marca a régua pendente e oferece "Alinhar A, B e C aos vereditos". Na homologação, o CISO propôs a M-2026-03 (A 86, B 71, C 51, D 31) e o comitê aprovou. Teste `r46`.
   - 2.6 Desconto para "Sim" sem evidência como parâmetro da versão do modelo. O desconto em si entrou na C1.4 (migração 056). **Feita na migração 070 (PR 141) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-070-parametros-modelo.md)): a proposta do CISO passa a mudar também o valor do "Sim" sem evidência (0 a 75, para o desconto nunca sumir), o mínimo de evidência e a cobertura mínima (50 a 100 cada). A aprovação do comitê aplica esses valores dentro da trava da 068, e a versão guarda tudo no hash. Teste `r47`.
   - 2.7 Indicador "Modelo do scorecard sem revisão há mais de 12 meses". **Feita na migração 071 (PR 143) e homologada em 22/12/2026** ([evidência](docs/homologacao/2026-12-22-071-revisao-modelo.md)): indicador TPRM-11 (meta 0) na tela de indicadores, na foto diária e no CSV. A revisão conta quando o comitê aprova uma versão nova ou registra "revisado, sem mudança" com parecer (decisão de Tanilo em 21/12/2026). A tela do modelo mostra a última revisão e o prazo da próxima. Teste `r48`. **D1 fechada em 22/12/2026.**
3. **PRIV-01 fase 2**
   - 3.1 Campos `lia_ref` (teste de balanceamento) e `consent_evidence` (coleta e revogação) na operação do ROPA, sem dado de titular. Aceite: campos na tela da operação e na trilha.
   - 3.2 PRIV-01 v2 na tela de indicadores (meta 0). Aceite: número bate com consulta SQL de conferência.
   - **3.1 e 3.2 feitas na migração 074** (conferidas com o mercado em 22/12/2026: guia da ANPD sobre legítimo interesse, LGPD art. 8º e 10): a operação do ROPA ganha a referência ao teste de balanceamento e o registro de coleta e revogação do consentimento, só para a base correspondente (o banco limpa a outra). O PRIV-01 v2 vira percentual com meta 0 e recorte crítico de criança ou dado sensível; o detalhe lista só o que falta. O banco não bloqueia salvar sem a referência: a lacuna aparece no indicador. Teste `r51`; prova `supabase/tests/074_prova_staging.sql`. A homologação da 073 está [registrada](docs/homologacao/2026-12-22-073-recibo-evidencia.md); **etapa 5.0 fechada**. **Homologada em 22/12/2026** ([registro](docs/homologacao/2026-12-22-074-priv01-fase2.md)); **etapa 3 fechada**.
4. ~~**Perfis de peso por tipo de fornecedor**~~ **Cancelada em 22/12/2026 (decisão de Tanilo, depois da conferência com o mercado):** seria redundante. O tipo de solução já escolhe os controles do questionário e os obrigatórios, e o cálculo já tira da conta o domínio sem resposta com nota, espalhando o peso dele entre os outros. ServiceNow ([pesos por pergunta, categoria e área](https://www.servicenow.com/docs/r/governance-risk-compliance/third-party-risk-management/vendor-ratings-scoring.html)), ProcessUnity ([um modelo, rigor por tier](https://www.processunity.com/resources/blogs/how-to-build-a-vendor-risk-tiering-model/)) e OneTrust ([nível pela contagem de riscos por gravidade](https://kb.wisc.edu/security/109830)) não usam pesos por tipo; a [guia interagências dos EUA (2023)](https://www.federalregister.gov/documents/2023/06/09/2023-12340/interagency-guidance-on-third-party-relationships-risk-management) pede rigor proporcional à criticidade e à natureza da relação. Pesos por tipo também abririam a brecha de trocar o tipo para baixar a nota. Ficou só a parte de explicação: a ficha da decisão mostra o **peso que valeu** de cada domínio (só da foto, sem mudar o cálculo).
   - 4.1 Cadastro do perfil dentro da versão do modelo, pelo mesmo fluxo de aprovação.
   - 4.2 Cálculo pelo perfil do tipo de solução; a ficha mostra qual perfil valeu.
5. **Promoção única para a demo** (última etapa do ciclo)
   - 5.0 **Conferências independentes, depois da D1 e antes de qualquer passo da promoção** (decisão de Tanilo em 21/12/2026). **Em andamento desde 22/12/2026 (a D1 fechou).**
     - Revisão do código por outra IA (Gemini), com briefing de escopo (regra de decisão e segurança), riscos aceitos e formato de saída, sem segredos. **Briefing pronto em 22/12/2026** ([briefing](docs/homologacao/2026-12-22-5.0-briefing-revisao-externa.md)); o pacote (banco no estado final, app e contexto) sai de `scripts/pacote-revisao-externa.sh`.
     - Retestagem independente: rodar de novo, sobre a `main` final, os mais de 40 casos da revisão de 19/12/2026 (S, D, R, P, T, A, G e K) e os da regressão (`supabase/tests/regressao/`), para provar que cada achado continua corrigido e que nenhuma migração posterior desfez outra. Só leitura e só dados sintéticos; sai um parecer "pronto para a demo" com a prova de cada caso.
     - Aceite: os dois pareceres registrados em `docs/homologacao/`; achado de segurança ou da lógica de decisão vira fatia com teste antes do 5.1.
     - **Pareceres em 22/12/2026:** [retestagem](docs/homologacao/2026-12-22-5.0-retestagem-independente.md) (todos os casos de 19/12 seguem corrigidos; achado novo: peso e ativo dos controles sem trava para o dono do banco) e [revisão externa](docs/homologacao/2026-12-22-5.0-revisao-externa-parecer.md) (12 achados, 0 críticos, 11 confirmados). Tanilo escolheu corrigir todos os confirmados antes da demo, em duas fatias:
       - 5.0a banco: migração 072 (G-01, G-03, G-04, G-07 a G-12 e a trava dos controles). Teste `r49`; prova `supabase/tests/072_prova_staging.sql`.
       - 5.0a banco **homologada em 22/12/2026** ([registro](docs/homologacao/2026-12-22-072-correcoes-banco.md)).
       - 5.0a aplicação: migração 073 (recibo assinado da evidência, decisão de Tanilo em 22/12/2026: o banco só registra arquivo com tipo e SHA assinados pelo servidor) e app (papel antes do rating externo, IPv6 em qualquer forma, link interno seguro). Teste `r50`; prova `supabase/tests/073_prova_staging.sql`. Segredo novo `EVIDENCE_RECEIPT_KEY` só na homologação (a demo é só leitura).
   - 5.1 Rodar na homologação as migrações das etapas 1 a 3 (a 4 foi cancelada) e conferir o checklist de promoção. Antes: U16 e U19 (visão de auditor) da etapa 1b. **U16 feita (PR 133, migração 063) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-063-travas-sem-flag.md)): nenhuma trava confia mais em flag de sessão (`set_config('app.…')`) nem em "sem usuário = caminho confiável". As 12 flags viram marcas de operação em `private.op_flags`, que só o dono do banco grava e que valem só na transação; o caminho confiável (`private.trusted_backend()`) é só SQL Editor, cron e gancho de cadastro, nunca o papel anônimo. O caso G02 já tinha fechado na C2.1. Teste `r40` ampliado. **U19 feita (PR 134, migração 064, decisão do Tanilo em 21/12: papel novo) e homologada em 21/12/2026** ([evidência](docs/homologacao/2026-12-21-064-papel-auditor.md)): papel `auditor`, independente do programa: lê o mesmo que o visitante e mais a trilha de auditoria, numa tela própria (`/painel/trilha`, com filtros), sempre com MFA, e o banco recusa toda escrita dele. Teste `r41`.
   - 5.2 PR de promoção `main` → `release` listando o que rodou em cada banco; demo conferida com o papel visitante. **No mesmo passo (decisão de Tanilo em 22/12/2026):** a demo ganha o endereço `centerline-grc.vercel.app` (o antigo continua funcionando), o repositório passa a se chamar `centerline-grc`, e o Supabase Auth recebe o novo Site URL e as Redirect URLs, junto com os links dos e-mails. Antes, conferir se o nome está livre na Vercel. Também antes da promoção: tirar o "em breve" que ainda aparece no corpo da Início (ciclo de vida) e nas abas Arquitetura e Contrato da ficha do fornecedor.
   - 5.3 Marca **Centerline · GRC**, menu por módulo e desenho de todas as telas (marca aprovada por Tanilo em 20/12/2026; telas, menu e lista de 41 itens em 21/12/2026). Decisões, riscos e fatias em [`docs/propostas/ux-telas-centerline.md`](docs/propostas/ux-telas-centerline.md); marca em [`docs/propostas/identidade-centerline.md`](docs/propostas/identidade-centerline.md). Os 17 itens de prioridade 1 entram antes da promoção, uma fatia por PR (antes era tudo no PR da promoção):
     - UX-0 Base: tokens, marca, nomes do menu em um arquivo só, componentes de aviso e confirmação, verificador de acessibilidade automático. Em duas partes: **UX-0a (22/12/2026)** marca Centerline (símbolo, nome, ícone, IBM Plex), cores de módulo e de nível de risco, contraste dos selos (item 9, 5,3:1 ou mais), menu por módulo em `lib/nav/menu.ts` sem "em breve" (item 7) e título de cada tela igual ao menu (teste `menu-titulos`); **UX-0b (22/12/2026)** componentes de aviso (atenção e sucesso), confirmação, erro de campo com resumo e tela vazia em `components/ui/`, tela vazia aplicada em Fornecedores, Registro de riscos e Solicitações, e o axe automático em todo PR: o job `acessibilidade` sobe um Supabase local com as migrações, usuários sintéticos com MFA e as cargas da demo, e verifica 62 telas por papel nos temas claro e escuro (WCAG 2.2 A/AA, falha em violação grave). Os 9 achados graves da primeira passada foram corrigidos no mesmo PR. Escolha de Tanilo em 22/12/2026: Supabase local, sem segredo real no GitHub.
     - UX-1 Segurança e trilha (itens 4, 5, 6, 8 e 14). **UX-1a (22/12/2026, migração 075, decisão de Tanilo):** salvar sem mudar nada não grava linha na trilha de auditoria nem muda o `updated_at`, por qualquer caminho, inclusive o SQL Editor. Achado no teste de tela da UX-0b; o mercado (ServiceNow) só registra o campo que mudou. A edição do fornecedor avisa "Nada mudou". Teste `r52`; prova `supabase/tests/075_prova_staging.sql`.
     - UX-2 Não perder trabalho (itens 1, 2, 3, 12 e 13).
     - UX-3 E-mails e avisos (itens 33, 34 e 35).
     - UX-4 Leitura e celular (itens 10 e 11).
     - Depois da demo: prioridades 2 e 3, uma tela por PR.
     - Aceite: o de cada fatia, mais o de 20/12: nome, símbolo e cores trocados; visitante não vê "em breve" nem botões que não pode usar; rotas com carregamento, erro e 404; aviso de privacidade da demo no login; prints refeitos.
   - **Tela nova, desde já:** segue [`docs/padrao-de-telas.md`](docs/padrao-de-telas.md), com desenho aprovado antes do código. O teste `tests/ux-padrao.test.mjs` barra no PR o que foge do padrão.

## Riscos do roadmap

| Risco | Tratamento |
|---|---|
| Cota gratuita do Gemini insuficiente para a demo | Demo com análises pré-processadas; IA ao vivo só para usuários logados |
| Uso com dado real em empresa sem análise jurídica | O guia I10 exige DPA com o provedor de IA, região adequada e RIPD antes de usar com dados reais |
| Escopo crescer e travar a entrega | Cada incremento só começa quando o anterior está juntado no main |
| Design consumir tempo demais | I0 limitado a layout base, login e MFA; telas novas já nascem com os componentes |
| Portal externo aumenta a superfície de ataque | Link mágico com token em hash, expiração, revogação, limite de tentativas, só o questionário daquele fornecedor; upload com as mesmas regras do SPEC S8 |
| Direitos autorais de normas (ISO, AICPA) | Só texto próprio + IDs de referência; teste automatizado contra cópia de texto protegido |
| Mapeamentos entre frameworks imprecisos | Cada mapeamento tem fonte (crosswalk oficial quando existir, como NIST ↔ ISO) ou marca "mapeamento próprio"; revisão por admin |
| Crosswalks do NIST (LGPD, GDPR, ISO 27701) feitos para o PF 1.0 e por terceiros | Traduzir pelo mapeamento oficial PF 1.0 → 1.1, marcar "do autor, sujeito a revisão" e guardar data de conferência por linha (ver `docs/propostas/modulo-privacidade-nist-pf11.md`) |
| Cláusulas contratuais parecerem aconselhamento jurídico | Checklist apresentado como modelo de referência, não como parecer jurídico |
