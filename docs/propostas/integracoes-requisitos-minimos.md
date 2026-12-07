# Proposta: integrações, requisitos mínimos e relatório do fornecedor (TPRM)

Status: proposta registrada no ROADMAP (I2d) em 07/12/2026. Nada implementado.

## 1. O que você pediu (minha leitura)

1. **Registrar na avaliação se a solução se integra ao ambiente da empresa avaliadora, e como:** só SaaS isolado (sem integração), API, integração com sistema corporativo (SAP, ServiceNow, ERP), conexão direta com banco de dados, VPN, add-on etc. O tipo de integração **pesa na avaliação** (tier, perguntas e requisitos mínimos). Também: se a integração é **essencial** e o que trafega (dados, acessos, credenciais).
2. **Requisitos mínimos definidos pela empresa avaliadora:** por exemplo "SaaS com dado pessoal precisa de SSO", "API precisa de autenticação forte", "acesso remoto precisa de MFA". Quem não atende fica **bloqueado** ou precisa de **exceção** formal.
3. **Talvez** um **relatório exportável do fornecedor**.

## 2. O que já existe no repo (e o que falta)

- **Já desenhado, não implementado:** o SPEC (seção 4) já tem as tabelas `integrations` e `data_flows`, e o ROADMAP (I2a, v1.7) já tem os 7 cenários de integração com perguntas e 3 regras automáticas. Nenhuma migração cria essas tabelas ainda (a última é a 029).
- **Já pronto e reaproveitável:** biblioteca de controles com crosswalk (005), `score_blockers` (018), decisão com exceção governada e validade de até 12 meses (019), achados com SLA (008), apetite versionado com CISO propõe e comitê aprova (025), carta de aceite congelada com SHA-256 (026).
- **Novo de verdade:** a **política de requisitos mínimos configurável** e o **portão (gate) por integração**. Hoje o bloqueio só olha a resposta de 3 controles fixos; falta uma regra que a empresa configure por cenário, tier e classificação de dado.
- **Relatório:** o I3 já promete "exportação do scorecard em PDF". A proposta amplia para um dossiê do fornecedor.

## 3. Arquitetura proposta

### 3.0 Pergunta de entrada: "a solução se integra ao nosso ambiente?"

Vira a **primeira pergunta do tiering**, de múltipla escolha, respondida pelo analista (e confirmada depois pelo que o fornecedor declara):

| Tipo de integração | Exemplo sintético | Pontos no tiering (nível de acesso) | Questionário extra | Requisitos mínimos que acionam |
|---|---|---|---|---|
| **Nenhuma** (SaaS isolado, sem ligação com nossos sistemas) | ferramenta web onde o time sobe planilhas | 0 a 2 (só pelo dado que recebe) | SaaS: SSO, MFA, local dos dados, isolamento | MIN-IAM-01, MIN-PRI-01 |
| **API** (nossa ou dele, REST/SOAP/GraphQL) | fornecedor lê pedidos via API | 2 | API: autenticação, escopos, rotação, TLS, IPs, logs | MIN-API-01/02/03, MIN-NET-01/02 |
| **Sistema corporativo** (SAP, ServiceNow, ERP, ITSM, via conector ou iPaaS) | conector entre o ERP e o SaaS | 3 | conector: quem mantém, usuário técnico com perfil mínimo, onde guarda credencial | MIN-API-01/02, MIN-IAM-03 (usuário técnico com perfil mínimo e revisado) |
| **Banco de dados direto** | leitura direta numa base nossa | 4 | banco: conta dedicada, só leitura, só as tabelas necessárias, rede restrita | MIN-DB-01 (proibido por padrão; só com exceção do comitê) |
| **Troca de arquivos** (SFTP, bucket) | arquivo diário sintético | 2 | arquivo: chave ou certificado, criptografia, eliminação | MIN-API-02, MIN-NET-01 |
| **Rede ou acesso remoto** (VPN, suporte remoto) | suporte ao servidor on-premise | 4 | VPN: usuário nominal com MFA, segmentação, gravação | MIN-IAM-02, MIN-NET-02 |
| **Agente ou add-on instalado** | agente de coleta, plugin no ERP | 4 | agente: privilégio, porta de entrada, atualização assinada | MIN-IAM-03, MIN-OFF-01 |

- Vale o **pior tipo** marcado: a pergunta "nível de acesso" do tiering (SPEC 5.1) deixa de ser livre e passa a ser calculada daqui, então solução com banco direto ou VPN já cai em tier mais alto.
- O tipo escolhe o **modelo de questionário** (o ROADMAP já prevê "questionário por tipo de solução"; aqui ele passa a ser obrigatório).
- **"Nenhuma" também é uma resposta registrada**, com justificativa. Se depois aparecer uma integração não declarada (no questionário, no diagrama ou no contrato), o sistema gera achado e pede reavaliação do tier.
- Cada tipo marcado diferente de "nenhuma" exige ao menos um registro em `integrations` (3.1) antes de concluir a avaliação.

Mudança no SPEC: incluir os cenários `banco_dados` e `sistema_corporativo` (com campo `target_system`: SAP, ServiceNow, outro) na lista de `integrations.scenario`, que hoje não tem banco direto.

### 3.1 Integrações e fluxos (implementar o que o SPEC já descreve, com 4 campos a mais)

`integrations` como está no SPEC, mais:

| Campo novo | Por quê |
|---|---|
| `is_essential` + `essential_reason` | Integração essencial alimenta a pergunta "processo essencial" do fornecedor crítico (5.1b) e muda quem aprova exceção |
| `responsibility` (`fornecedor`/`interno`/`compartilhada`) | Parte dos controles é nossa (ex.: validar o que a API do fornecedor devolve, OWASP API10:2023). Achado interno não vai para o portal |
| `status` (`proposta`/`liberada`/`ativa`/`suspensa`/`encerrada`) | É aqui que o gate atua |
| `scopes` (texto), `credential_vault` (bool) | Escopo mínimo e onde mora o segredo |

`data_flows` como está no SPEC (fonte, destino, categorias, classificação, volume, frequência, `ropa_activity_id`), pronto para ligar no módulo de privacidade.

O **nível de acesso do tiering** (5.1) passa a ser sugerido pela pior integração cadastrada, e uma pessoa confirma. Assim o tier deixa de depender só da declaração.

### 3.2 Política de requisitos mínimos (o núcleo novo)

Mesmo padrão do apetite de risco: **versionada, CISO propõe, comitê aprova, admin técnico não decide.**

| Tabela | Conteúdo |
|---|---|
| `min_req_policies` | versão, status (`rascunho`/`aprovada`/`substituida`), proposta por, aprovada por (≠ quem propôs), revisão anual |
| `min_requirements` | código (`MIN-IAM-01`…), texto próprio, `control_id` (liga na biblioteca e herda o crosswalk), regra de aplicação (`scenarios[]`, `tier_max`, `min_classification`, `essential_only`), forma de checar (`atributo` da integração, `resposta` de controle ou `evidencia`), **efeito** (`bloqueia` / `exige_excecao` / `gera_achado`) e severidade |
| `integration_checks` | resultado por integração × requisito: `atende`/`nao_atende`/`pendente_evidencia`/`na`, evidência, versão da política usada. Calculado pela função `evaluate_integration()`, nunca digitado |

**Efeitos, do mais duro ao mais leve:**

- `bloqueia`: a integração não passa para `liberada` e o veredito do fornecedor é forçado a "vetado" se ela for essencial (estende a lógica do `score_blockers`).
- `exige_excecao`: libera só com exceção aprovada por outra pessoa, com controle compensatório e validade (reusa a governança da 019: CISO ou comitê; integração essencial ou fornecedor crítico só o comitê). Exceção vencida volta a integração para `suspensa` na rotina diária.
- `gera_achado`: vira achado com SLA (regra `INT-v1`), sem travar.

**Política inicial sintética (exemplo, texto próprio):**

| Código | Requisito | Aplica a | Efeito |
|---|---|---|---|
| MIN-IAM-01 | SSO (SAML 2.0 ou OIDC) para os nossos usuários | SaaS com dado pessoal ou Tier 1–2 | exige exceção |
| MIN-IAM-02 | MFA em todo acesso humano administrativo ou remoto, com usuário nominal (sem conta compartilhada) | VPN, acesso remoto, console SaaS | bloqueia |
| MIN-API-01 | Autenticação forte na API: OAuth 2.0 com escopos mínimos ou mTLS; chave estática só com exceção | API, conector | bloqueia se dado sensível; senão exige exceção |
| MIN-API-02 | Credencial em cofre e rotação em até 90 dias (Tier 1) ou 180 (Tier 2–3) | API, conector, arquivo, agente | gera achado alto |
| MIN-NET-01 | TLS 1.2 ou superior em todo tráfego | todos | bloqueia |
| MIN-NET-02 | Lista de IPs ou rede privada | API com dado sensível | exige exceção |
| MIN-LOG-01 | Logs de acesso da integração com retenção mínima definida | Tier 1–2 | gera achado |
| MIN-API-03 | Validar e limitar o que recebemos da API do fornecedor (responsabilidade interna) | API, conector | gera achado interno |
| MIN-PRI-01 | Local dos dados informado; fora do Brasil exige mecanismo do art. 33 da LGPD | fluxo com dado pessoal | bloqueia |
| MIN-IAM-03 | Conta técnica ou de serviço dedicada, com perfil mínimo e revisão periódica (nada de usuário pessoal ou admin) | sistema corporativo, agente, add-on | exige exceção |
| MIN-DB-01 | Sem acesso direto a banco de dados; se inevitável, só leitura, conta dedicada, rede restrita | banco de dados direto | exige exceção do comitê |
| MIN-OFF-01 | Plano de revogação de credenciais no encerramento | todos | gera achado |

Regras ficam **no banco** (como já é o padrão do projeto), com testes SQL, trigger de visitante só leitura em cada tabela nova e tudo no `audit_log`. Na decisão do fornecedor, o resultado dos checks é **congelado** junto com o perfil de risco.

### 3.3 Relatório do fornecedor ("dossiê")

- **Conteúdo:** identificação e tier/crítico; integrações e fluxos com classificação; conformidade com requisitos mínimos (tabela atende/não atende/exceção); scorecard e qualidade da evidência; rating externo ao lado; achados e ações abertas; exceções e aceites vigentes com validade; quem decidiu e quando.
- **Integridade:** igual à carta de aceite: snapshot JSON + SHA-256 gravado; o PDF mostra o hash e a versão da política.
- **Duas versões:** interna (completa) e para o fornecedor (só os requisitos dele que não atende e as ações dele, sem notas internas, mesma regra do portal).
- **Como gerar sem custo:** página `/fornecedores/[id]/relatorio` com CSS de impressão ("Salvar como PDF" do navegador). Biblioteca de PDF no servidor fica para depois, se precisar.

## 4. Opções de escopo

| Opção | O que entra | Tamanho | Vitrine no portfólio |
|---|---|---|---|
| **A. Só documentar** | Atualizar SPEC e ROADMAP com 3.1–3.3 | 1 PR de texto | Baixa: mostra método, sem tela |
| **B. Integrações + requisitos mínimos** | 3.1 e 3.2 completos, com gate, exceção e achados | 3 PRs | Alta: regra configurável no banco, SoD e exceção governada |
| **C. B + relatório leve** ⭐ **recomendada** | B + dossiê imprimível com hash (3.3) | 4 PRs | Muito alta: recrutador vê o resultado num PDF |
| **D. Completo** | C + fornecedor declara integrações no portal, IA lê o diagrama, ligação com ROPA/RIPD, KRIs de integrações | 6+ PRs | Alta, mas depende do módulo de privacidade |

**Por que C:** B já é o que muda o produto; o relatório reaproveita os dados de B e é a peça mais fácil de mostrar no LinkedIn. D espera o módulo de privacidade, que já é o próximo da fila.

## 5. Backlog (opção C)

| # | PR | Entrega | Aceite |
|---|---|---|---|
| 1 | Migração 030 — tipo de integração e integrações | pergunta de entrada no tiering (3.0), `integrations` (com `banco_dados` e `sistema_corporativo`), `data_flows`, RLS, trigger de visitante, auditoria; tela na ficha do fornecedor | "Nenhuma" exige justificativa; tipo marcado sem integração cadastrada não deixa concluir; nível de acesso do tier vem do pior tipo |
| 2 | Migração 031 — política de requisitos mínimos | `min_req_policies`, `min_requirements`, aprovação CISO→comitê, seed sintético da tabela 3.2 | Quem propõe não aprova; admin não aprova; versão anterior vira "substituída" |
| 3 | Migração 032 — avaliação e gate | `evaluate_integration()`, `integration_checks`, efeitos bloqueia/exceção/achado, rotina diária de exceção vencida, congelamento na decisão | Testes SQL: chave estática + dado sensível bloqueia; exceção vencida suspende; achado sai com SLA |
| 4 | Relatório do fornecedor | Página imprimível interna e versão do fornecedor, snapshot com SHA-256 | Hash confere com o snapshot; versão do fornecedor sem nota interna |
| depois | Opção D | Portal, IA no diagrama, ROPA, KRIs "integrações frágeis" e "acesso remoto sem MFA" (já previstos no I4) | — |

## 6. Pontos para você decidir

1. **Onde o gate atua:** proponho **por integração** (o fornecedor pode ser aprovado para um SaaS simples e ter a API bloqueada). O veredito do fornecedor só vira "vetado" se a integração bloqueada for essencial.
2. **Rotação de credencial:** 90/180 dias é ponto de partida sintético; você ajusta na política.
3. **Relatório:** começar com impressão do navegador (grátis) ou já usar biblioteca de PDF.

## 7. Referências (oficiais, conferidas em 07/12/2026)

- ISO/IEC 27036-1:2021, 27036-2:2022 e 27036-3:2023 (relações com fornecedores): [parte 1](https://webstore.iec.ch/publication/71243), [parte 2](https://webstore.iec.ch/publication/76858), [parte 3](https://webstore.iec.ch/publication/86436). ISO/IEC 27001:2022, A.5.19 a A.5.23 e A.8.5, já na biblioteca.
- NIST SP 800-161 Rev. 1, atualização de 01/11/2024 (C-SCRM): [csrc.nist.gov](https://csrc.nist.gov/pubs/sp/800/161/r1/upd1/final)
- NIST SP 800-228, Guidelines for API Protection for Cloud-Native Systems (jun/2025, atualizada em 13/03/2026): [csrc.nist.gov](https://csrc.nist.gov/pubs/sp/800/228/upd1/final)
- OWASP API Security Top 10 – 2023 (API2 autenticação, API5 autorização por função, API9 inventário, API10 consumo inseguro de APIs): [owasp.org](https://owasp.org/www-project-api-security/)
- CSA Cloud Controls Matrix v4.1 (jan/2026; domínios STA e IAM; v4.0 retirada em jan/2028): [cloudsecurityalliance.org](https://cloudsecurityalliance.org/artifacts/cloud-controls-matrix-v4-1)
- LGPD, arts. 33 e 46, e NIST CSF 2.0 (GV.SC), já mapeados no repo.

Tudo com dados sintéticos e texto próprio, sem nada de empregador.
