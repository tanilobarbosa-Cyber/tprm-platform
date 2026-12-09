# Checklist de segurança antes de tornar o repositório público

Registro de gestão de mudança (06/12/2026). Marque com data ao concluir.

## Repositório
- [x] Histórico do Git varrido: sem chaves (`sb_secret_`, JWT, `AIza`, `sk-`), sem e-mail pessoal nos commits (só `noreply`), sem ref de projeto Supabase.
- [x] Descrições de PR (1 a 39) varridas: sem segredo, sem e-mail pessoal, sem ref de projeto.
- [x] Exemplo de URL de homologação trocado por genérico no código.
- [x] `SECURITY.md` com canal privado de reporte.
- [x] Dependabot configurado (`.github/dependabot.yml`).
- [x] Depois de público: secret scanning e push protection ativos (Settings › Advanced Security).
- [x] Depois de público: Private vulnerability reporting ativo.
- [x] Depois de público: rulesets em `main` e `release` (PR obrigatório, sem force push, sem apagar; exigir o check da Vercel fica como melhoria).
- [x] "Website" do repositório apontando para a demo, não para a homologação.
- [x] CodeQL ligado (08/12/2026). Alerta #1 "Disabling certificate validation" em `lib/external/scan.ts` dispensado como *Won't fix*: é intencional, o rating externo precisa ler o certificado de sites com TLS inválido para registrar o problema, e a conexão não envia nenhum dado.
- [x] GitHub Actions com Workflow permissions **somente leitura** (Settings › Actions › General), conferido em 08/12/2026.
- [x] 09/12/2026: nova varredura de exposição (histórico de todas as branches, PRs e comentários, logs do Actions, screenshots, vídeo e textos do LinkedIn). Sem segredo, e-mail pessoal ou dado de empregador; histórico não precisa ser reescrito. Relatório fora do repositório (é sensível). Checklist para as próximas publicações em [`publicacao-segura.md`](publicacao-segura.md).
- [ ] Secret scanning: ligar *Non-provider patterns* e *Validity checks* (Settings › Advanced Security).
- [ ] Apagar branches já mescladas e ligar *Automatically delete head branches* (Settings › General).
- [ ] Vercel do projeto de homologação sem comentário automático em PR (Settings › Git › Pull Request Comments), para não publicar a URL da homologação.

## Aplicação
- [x] Cabeçalhos: CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy.
- [x] Build bloqueado se uma chave secreta for exposta como variável pública.
- [x] MFA obrigatório, RLS em todas as tabelas, trilha append-only, cadastro fechado por hook.
- [x] Demo isolada (projeto Supabase e Vercel próprios), só variáveis públicas, visitante só leitura.

## Vercel
- [x] Homologação com trava extra: `HML_GATE_PASSWORD` (Sensitive) só no projeto `tprm-platform`; a demo não tem a variável e não muda.
- [x] `GEMINI_API_KEY` e demais segredos do projeto de homologação como **Sensitive** (conferido em 08/12/2026).
- [x] Deployment Protection dos previews ligada: Vercel Authentication (Standard Protection) nos dois projetos (conferido em 08/12/2026).
- [x] Demo sem pausa: `CRON_SECRET` (Sensitive, valor aleatório) no projeto `tprm-demo`, para a rotina diária `/api/cron/keepalive` manter o Supabase Free ativo (ele pausa após ~7 dias sem uso). A rotina só chama `risk_level()`, que o anon já executa e não lê tabela: nenhuma chave ou permissão nova.
- [x] Demo sem e-mail nem gravação agendada: `DEMO_MODE=1` (Production) no projeto `tprm-demo`. Com ela, `/api/cron/emails` e `/api/cron/external` respondem `skipped: "demo"` sem tocar no banco, e nenhuma ação envia e-mail. Conferir também que `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `OUTBOX_KEY` e `SCAN_KEY` não existem na demo. Conferido em 08/12: a variável existe em Production, marcada como Sensitive (existência conferida pelo print, não o valor). Para confirmar o valor, chamar o cron com o segredo e ver `skipped: "demo"`.

## Supabase (homologação e demo)
- [x] Security Advisor sem alertas de nível ERROR.
- [x] Hook **Before user created** ativo na demo (cadastro fechado: só e-mail convidado cria conta), conferido em 08/12/2026.
- [x] Redirect URLs da demo só com o domínio da própria demo (Authentication › URL Configuration), conferido em 08/12/2026.
- [x] Attack Protection (08/12/2026): rate limits de sign-ups/sign-ins e de verificação de token de 30 para 10 a cada 5 min nos dois projetos; código (OTP) com validade de 600 s na demo. Proteção de senha vazada é do plano Pro: risco aceito RA-02 (SPEC 7.2). Captcha fica no ROADMAP.
- [x] Sessão: risco aceito de não ter logout por inatividade (recurso do plano Pro), registrado no SPEC como RA-01, seção 7.1 (08/12/2026). Logout por inatividade no app fica no ROADMAP como melhoria sem custo.

## Mudanças promovidas para a demo
- [x] 08/12/2026: integração entre sistemas e controles obrigatórios (PRs 66 e 67, migrações 030 a 033). Ordem seguida: teste completo na homologação, migrações no Supabase da demo (projeto conferido pelo nome no topo), conferência de tier (0 provisórios), carga sintética, merge `main` → `release`, conferência como admin e teste como visitante (lê tudo, não grava nada). Só dados sintéticos.
- [x] 08/12/2026: Visão geral com o status real do ciclo de vida (etapas disponíveis, parcial e em breve, com links). PR 69 na `main` e PR 70 de promoção para a `release`, com ok de Tanilo. Sem migração. Conferido `/painel` na demo como admin.
- [ ] Base do módulo de Privacidade (migração 034 + `supabase/library/biblioteca.sql`): na homologação, rodar a 034 e depois a carga da biblioteca (o teste `supabase/tests/034_privacy_pf11_dpo_test.sql` é só para base descartável, porque cria registros de teste); conferir ISO27701 = 11 refs A.1/A.2 e NISTPF = 18 requisitos. Na demo, a mesma ordem, com ok de Tanilo. **Não** rodar de novo cargas antigas da biblioteca (`carga-biblioteca-v2/v3.sql`): elas recriariam os refs da 27701:2019.
- [ ] Papel do fornecedor no tratamento (migração 035): na homologação, rodar a 035 (é idempotente); o teste `supabase/tests/035_vendor_privacy_role_test.sql` é só para base descartável. Conferir na ficha de um fornecedor sintético o card "Papel no tratamento de dados pessoais", como analista e como Encarregado. A demo só recebe no passo 6 do I2b.
- [ ] ROPA mínimo (migração 036): na homologação, rodar a 036 (é idempotente) e, se quiser exemplos, `supabase/seed/demo_ropa.sql` (só dado fictício; rodar de novo depois de `demo_seed.sql` e `demo_areas.sql`). O teste `supabase/tests/036_ropa_minimo_test.sql` é só para base descartável. Conferir: Encarregado e analista criam e editam; admin só lê; CISO e comitê não veem o menu nem os dados; dono de risco vê só a própria área. A demo só recebe no passo 6 do I2b.
- [ ] Gestor com várias áreas (migração 042): na homologação, rodar a 042 (idempotente; depende da 040). A consulta final mostra, por área, o gestor e os donos de risco lotados nela, ou seja, quem vê aquela área. O teste `supabase/tests/042_gestor_multiarea_test.sql` é só para base descartável. Conferir: como `dono.rh@example.com` (gestor de RH e Marketing), Cadastro de fornecedores mostra RH e Marketing; como `dono.compras@example.com`, continua só o que é dele. Em Áreas e pessoas, trocar o gestor pede motivo, e o motivo aparece embaixo do nome.
- [ ] Offboarding com risco aberto (migração 041): na homologação, rodar a 041 (idempotente). A consulta final lista fornecedores já encerrados com risco aberto: encerre cada risco pela ficha (**Encerrar risco**, com motivo e evidência) até voltar 0 linhas. O teste `supabase/tests/041_offboarding_bloqueio_test.sql` é só para base descartável. Conferir: um fornecedor ativo não vai direto para Encerrado; em offboarding com risco aberto o banco recusa e a ficha mostra o aviso; depois de encerrar os riscos, encerra. Na demo, rodar de novo `demo_seed.sql` depois da 041 (a Sigma fica em offboarding com um risco, para mostrar o bloqueio).
- [ ] **Antes de cada promoção para a demo:** nenhum e-mail pessoal real em seed, teste ou código (`git grep -niE '@(gmail|hotmail|outlook|yahoo)\.'` só pode achar os endereços fictícios dos testes 011 e 014) e nenhum fornecedor de teste de homologação no banco da demo. Dado da demo é só sintético, com `@example.com`.
- [ ] RBAC, necessidade de conhecer do dono de risco (migração 040): na homologação, rodar a 040 (idempotente; depende da 039). A consulta final deve voltar 0 linhas. O teste `supabase/tests/040_escopo_dono_risco_test.sql` é só para base descartável. Conferir: como `dono.rh@example.com`, Cadastro de fornecedores e Registro de riscos mostram só o RH e os riscos dele; como CISO, a carteira inteira. **Antes, confira que cada fornecedor tem área**: fornecedor sem área some para todo dono de risco que não seja dono do negócio nem de um risco dele.
- [ ] RBAC, contato da avaliação e do cadastro (migração 039): na homologação, rodar a 039 (idempotente; depende da 038). A consulta final deve voltar 0 linhas. O teste `supabase/tests/039_rbac_contato_avaliacao_test.sql` é só para base descartável. Conferir: como Encarregado, Acompanhamento mostra a coluna Contato; como dono de risco a coluna some e a ficha e a edição do fornecedor abrem sem erro. **Migração futura que criar coluna em `vendors` ou `assessments` segue a regra de `docs/rbac.md`, seção 7 (decisão de leitura explícita e checklist).**
- [ ] RBAC, contatos do portal (migração 038): na homologação, rodar a 038 (idempotente). O teste `supabase/tests/038_rbac_contatos_test.sql` é só para base descartável. Conferir: como Encarregado a ficha do fornecedor mostra "Acesso ao portal"; como dono de risco, CISO ou comitê o bloco e o card de contatos somem.
- [ ] Triagem de RIPD e vínculo encerrado com motivo (migração 037): na homologação, rodar a 037 (é idempotente; depende da 036). O teste `supabase/tests/037_ripd_triagem_test.sql` é só para base descartável. Conferir: dono de risco abre triagem da própria área; só o Encarregado conclui; alto risco aparece no Registro de riscos com o gestor da área como dono; retirar fornecedor pede motivo. A área da operação precisa ter gestor antes de concluir com alto risco.
- [ ] Visão geral com Riscos como núcleo, TPRM e Privacidade (LGPD) como origens, e página inicial pública com due diligence disponível e privacidade parcial. Promover para a `release` com ok de Tanilo e conferir `/` e `/painel` na demo.
