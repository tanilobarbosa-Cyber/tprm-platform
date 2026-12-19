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
- [x] Checklist para as próximas publicações (git, prints, vídeos e LinkedIn) em [`publicacao-segura.md`](publicacao-segura.md), 09/12/2026.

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
- [x] 09/12/2026: Gestor com várias áreas (migração 042) aplicada e validada no ambiente de teste. Promoção para a demo segue a ordem de sempre, com ok de Tanilo.
- [x] 09/12/2026: Offboarding com risco aberto (migração 041) aplicada e validada no ambiente de teste. Promoção para a demo segue a ordem de sempre, com ok de Tanilo.
- [ ] **Passo 6 do I2b (privacidade e RBAC para a demo):** roteiro em [`demo/promocao-i2b.md`](demo/promocao-i2b.md), 09/12/2026, atualizado em 16/12/2026. Migrações 034 a 048 + biblioteca, 4 usuários sintéticos novos (Encarregado e gestores de TI, Financeiro e Jurídico), `supabase/seed/demo_ajuste_gestores.sql` (no máximo 2 áreas por gestor, nenhuma área ou fornecedor sem dono) e `supabase/seed/demo_conferencia.sql` com todas as linhas "ok" antes do merge para a `release` (PRs 74 a 107). Banco e merge na mesma janela: a 039 quebra a ficha do fornecedor no código antigo da `release`. Executar com ok de Tanilo.
- [ ] **Tour guiado do visitante (aprovado em 16/12/2026):** vai na mesma promoção do passo 6. Rodar `supabase/seed/demo_historia.sql` depois do ajuste, encerrar pela tela o risco da Teta com o PDF fictício e testar o tour numa janela anônima como visitante. O tour não grava nada no banco.
- [ ] **Antes de cada promoção para a demo:** nenhum e-mail pessoal real em seed, teste ou código (`git grep -niE '@(gmail|hotmail|outlook|yahoo)\.'` só pode achar os endereços fictícios dos testes 011 e 014) e nenhum fornecedor de teste de homologação no banco da demo. Dado da demo é só sintético, com `@example.com`.
- [x] 09/12/2026: RBAC, necessidade de conhecer do dono de risco (migração 040) aplicada e validada no ambiente de teste. Promoção para a demo segue a ordem de sempre, com ok de Tanilo.
- [x] 09/12/2026: RBAC, contato da avaliação e do cadastro (migração 039) aplicada e validada no ambiente de teste. Promoção para a demo segue a ordem de sempre, com ok de Tanilo.
- [x] 09/12/2026: RBAC, contatos do portal (migração 038) aplicada e validada no ambiente de teste. Promoção para a demo segue a ordem de sempre, com ok de Tanilo.
- [ ] Triagem de RIPD e vínculo encerrado com motivo (migração 037): na homologação, rodar a 037 (é idempotente; depende da 036). O teste `supabase/tests/037_ripd_triagem_test.sql` é só para base descartável. Conferir: dono de risco abre triagem da própria área; só o Encarregado conclui; alto risco aparece no Registro de riscos com o gestor da área como dono; retirar fornecedor pede motivo. A área da operação precisa ter gestor antes de concluir com alto risco.
- [ ] **Segurança, perfil desligado (migração 044), antes de qualquer outra:** na homologação, rodar a 044 (é idempotente; troca só funções, sem dado). O teste `supabase/tests/044_papel_nulo_nao_passa_test.sql` é só para base descartável. Conferir: um usuário de teste desligado em Áreas e pessoas, ainda logado, recebe erro ao tentar qualquer ação; os papéis ativos seguem funcionando. Na demo, rodar a 044 logo depois, com ok de Tanilo, porque o visitante vencido também é afetado.
- [ ] Indicadores de Privacidade (migração 043): na homologação, rodar a 043 (é idempotente; depende da 036, 037 e 042). O teste `supabase/tests/043_indicadores_privacidade_test.sql` é só para base descartável. Conferir no SQL Editor, logado como Encarregado na tela e chamando pelo app depois da parte 2: `select * from public.privacy_indicators();` devolve 10 linhas e grava 10 fotos do dia em `indicator_snapshots`. A demo só recebe com a tela (passo 2).
- [ ] Tela de indicadores (sem migração): na homologação, entrar como Encarregado e abrir **Indicadores** no menu; conferir os 10 cards, a faixa com ícone e texto, "Ver itens" abrindo a lista e **Exportar CSV dos números** baixando o arquivo. Entrar como CISO (ou comitê): os números aparecem e "Ver itens" não. Dono de risco: números e lista só das próprias áreas. A demo recebe a 043 e a tela juntas, só com o ok de Tanilo.
- [ ] Foto diária sem dono de risco (migração 047): rodar depois da 045 e da 046 do PR 102 (é idempotente). Conferir como dono de risco: `select count(*) from indicator_snapshots` feito pela API devolve 0. Como Encarregado ou CISO, a tendência aparece ("Poucos dias" até haver 3 fotos).
- [ ] Foto diária por área (migração 048): rodar depois da 047 (é idempotente). Conferir: `select count(*) from indicator_area_snapshots` no SQL Editor volta maior que 0 depois de abrir a tela de Indicadores como admin; como dono de risco, a tendência aparece ("Poucos dias" até haver 3 fotos) e a nota diz que soma as suas áreas.
- [ ] Indicadores de TPRM e Riscos (migração 045): na homologação, rodar a 045 depois da 043 e da 044 (é idempotente). O teste `supabase/tests/045_indicadores_tprm_riscos_test.sql` é só para base descartável (desliga gatilhos para simular desvio). Conferir: `select count(*) from public.indicator_targets;` devolve 30. Na tela, como Encarregado: grupos TPRM e Riscos com 10 cards cada, RISK-07 como "Sem dados". Como CISO: "Ver itens" aparece em TPRM e Riscos e não aparece em Privacidade. Sentinela TPRM-08 ou RISK-06 acima de 0 na homologação: abrir a linha da `audit_log` e investigar antes de seguir.
- [x] (16/12/2026) Ajustes dos testes de 16/12 (migração 046): na homologação, rodar a 046 (idempotente; depende da 041 e da 042). A consulta final deve voltar 0 linhas (área com gestor e fornecedor sem dono). O teste `supabase/tests/046_encerramento_evidencia_test.sql` é só para base descartável. Conferir: TI sem "Sem dono" em Áreas e pessoas; Xi Data Center com "dono transferido: confirme"; encerrar um risco com um PDF fictício e baixar o arquivo pelo link; motivo "TESTE TESTE" recusado; lista de fornecedores com coluna e filtro de Área. Resultado na homologação: 046 aplicada, TI com 0 "Sem dono", Xi Data Center e Lambda IA com "dono transferido", "TESTE TESTE" recusado, risco da Rô Marketing encerrado com PDF e link do arquivo visível, filtro de Área usado no teste da TI. PDF aberto pelo link (URL assinada de 60 s), confirmado em 19/12/2026.
- [ ] Visão geral com Riscos como núcleo, TPRM e Privacidade (LGPD) como origens, e página inicial pública com due diligence disponível e privacidade parcial. Promover para a `release` com ok de Tanilo e conferir `/` e `/painel` na demo.
