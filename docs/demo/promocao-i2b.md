# Promoção para a demo: Privacidade, RBAC e Indicadores (passo 6 do I2b)

Registro de gestão de mudança. O que já roda e foi testado na homologação vai para a demo (`tprm-demo`): migrações 034 a 048, carga da biblioteca, ajuste dos dados sintéticos e o código dos PRs 74 a 107 e do tour do visitante (`main` → `release`). Atualizado em 16/12/2026.

**Só dados sintéticos.** Nada de dado real, alias pessoal ou fornecedor de teste da homologação entra na demo.

## Antes de começar

- **Tudo numa sessão só, de 45 a 60 minutos.** A migração 039 tira das telas a leitura direta das colunas de contato, e o código que está hoje na `release` ainda lê essas colunas (ficha do fornecedor e lista de avaliações). Entre a 039 na demo e o deploy da `release`, essas telas da demo dão erro. Por isso o banco e o merge acontecem na mesma janela, com a Vercel liberada para deploy.
- **Confira a cota da Vercel antes:** abra o projeto `tprm-demo` no [painel da Vercel](https://vercel.com/dashboard) e veja se um deploy novo é aceito. Sem cota, não comece pelo banco.
- **Sem backup no plano Free.** As migrações são idempotentes e os dados da demo são todos reconstruíveis pelos seeds em `supabase/seed`. Esse é o plano de volta para os dados. Para o código, use o Instant Rollback da Vercel ou reverta o PR de promoção.
- **Testes de `supabase/tests` não rodam na demo.** Eles criam registros de teste e são só para base descartável.
- **Não rode cargas antigas da biblioteca** (`carga-biblioteca-v2/v3.sql`). Elas recriariam os refs da ISO 27701:2019.
- **Não tire print dos resultados que mostram e-mail.** A conferência final mostra só contagens.

## Passo 1. Abrir o projeto certo

1. Abra a [lista de projetos do Supabase](https://supabase.com/dashboard/projects) e clique em **tprm-demo**.
2. Confira o nome **tprm-demo** no topo da página. A homologação tem outro nome; salvar no projeto errado já aconteceu uma vez (README, "Lições operacionais").
3. No menu da esquerda, clique em **SQL Editor** e depois em **+ New query**.

## Passo 2. Migração 034 e carga da biblioteca

1. Cole o conteúdo de `supabase/migrations/20261209000034_privacy_pf11_dpo.sql` e clique em **Run**.
   Esperado no resultado: 11 refs da ISO 27701 começando por `A.1.` ou `A.2.`, nenhum `A.7.` ou `B.8.`.
2. Nova query, cole `supabase/library/biblioteca.sql` e clique em **Run**.

## Passo 3. Migrações 035 a 048, uma por vez, na ordem

Para cada arquivo abaixo: **+ New query**, colar, **Run**, conferir que não deu erro. Todas são idempotentes; se uma falhar, corrija e rode de novo a mesma antes de seguir.

| Ordem | Arquivo | O que conferir no resultado |
|---|---|---|
| 1 | `20261209000035_vendor_privacy_role.sql` | Sem erro |
| 2 | `20261209000036_ropa_minimo.sql` | Sem erro |
| 3 | `20261209000037_ripd_triagem.sql` | Sem erro (depende da 036) |
| 4 | `20261209000038_rbac_contatos.sql` | Só a política `vendor_contacts_select` para SELECT |
| 5 | `20261209000039_rbac_contato_avaliacao.sql` | Sem erro. **A partir daqui, a ficha do fornecedor na demo fica com erro até o deploy do passo 7.** |
| 6 | `20261209000040_escopo_dono_risco.sql` | Sem erro |
| 7 | `20261209000041_offboarding_bloqueio.sql` | Lista de fornecedores encerrados com risco aberto: esperado **nenhuma linha** |
| 8 | `20261209000042_gestor_multiarea.sql` | Lista das áreas e gestores (ainda a distribuição antiga; o passo 5 corrige) |
| 9 | `20261209000043_indicadores_privacidade.sql` | Sem erro (depende da 036, 037 e 042) |
| 10 | `20261209000044_papel_nulo_nao_passa.sql` | Sem erro. Correção de segurança: perfil desligado ou visitante vencido deixa de passar nas checagens de papel. Só troca funções, sem dado |
| 11 | `20261209000045_indicadores_tprm_riscos.sql` | Sem erro (depende da 043 e da 044) |
| 12 | `20261209000046_encerramento_evidencia.sql` | Consulta final sem linhas. Usa o bucket privado `evidencias`, que já existe desde a 015 |
| 13 | `20261216000047_foto_indicadores_sem_dono_risco.sql` | Sem erro |
| 14 | `20261216000048_indicadores_foto_por_area.sql` | Sem erro (depende da 043, 045 e 047) |

Os arquivos ficam em `supabase/migrations/` na branch `main`.

## Passo 4. Criar os usuários sintéticos novos

A demo ganha um Encarregado e três gestores fictícios, para que nenhum gestor fique com mais de duas áreas e nenhuma área fique sem gestor:

| E-mail (fictício) | Papel | Áreas |
|---|---|---|
| `encarregado@example.com` | Encarregado (dpo) | nenhuma (lê o programa de privacidade) |
| `dono.ti@example.com` | Dono de risco | TI e Operações |
| `dono.financeiro@example.com` | Dono de risco | Financeiro |
| `dono.juridico@example.com` | Dono de risco | Jurídico |

1. O cadastro é fechado pelo hook da migração 014: libere os e-mails antes. **+ New query**, cole e **Run**:

   ```sql
   insert into public.signup_allowlist (email, reason)
   select x.email, 'Demo: usuário sintético do passo 6 do I2b'
     from (values ('encarregado@example.com'), ('dono.ti@example.com'),
                  ('dono.financeiro@example.com'), ('dono.juridico@example.com')) as x(email)
    where not exists (select 1 from auth.users u where lower(u.email) = x.email)
      and not exists (select 1 from public.signup_allowlist s
                       where s.email = x.email and s.used_at is null and s.expires_at > now());
   ```

   A liberação vale 7 dias e é de uso único. Se um usuário já existir, ele é pulado.
2. No menu da esquerda, clique em **Authentication** › **Users** › **Add user** › **Create new user**.
3. Preencha o e-mail, uma senha forte e única gerada pelo gerenciador de senhas, e marque **Auto Confirm User**. Clique em **Create user**. Repita para os quatro.
   Ninguém precisa entrar com os três gestores; o Encarregado só se você quiser testar o papel (com MFA no primeiro acesso).

`example.com` é domínio reservado: nenhum e-mail é entregue.

## Passo 5. Ajustar os dados sintéticos

Cada script numa query nova, nesta ordem:

1. `supabase/seed/demo_roles.sql`: cria os perfis (papel e nome fictício) dos usuários do passo 4.
2. `supabase/seed/demo_ajuste_gestores.sql`: troca os gestores das áreas com motivo gravado, lota os gestores novos e passa os fornecedores e os riscos em aberto para o novo dono. O fornecedor que estava sem dono (Xi Data Center, Tier 1 crítico) vai para o Gerente de TI marcado como "dono transferido: confirme", o mesmo caminho da migração 046. Esperado no resultado: 8 áreas, nenhuma "(SEM GESTOR)", no máximo 2 em "detalhe" e nenhuma linha "SEM DONO".
   Risco aceito, encerrado ou com aceite pendente não muda de dono: quem assinou continua registrado.
3. `supabase/seed/demo_ropa.sql`: 5 operações fictícias no ROPA e o papel no tratamento de 5 fornecedores.
4. `supabase/seed/demo_historia.sql`: a história da 1ª versão do tour do visitante. Confirma o Gerente de TI como dono do Xi Data Center e cria o risco "Restauração do backup da folha sem teste" em tratamento. Esperado no resultado: as 4 linhas preenchidas, nenhuma "FALTA".

Tudo o que os scripts mudam vai para a trilha de auditoria como "dono do banco (SQL Editor)", com o motivo no próprio registro.

## Passo 6. Conferência antes de publicar

**+ New query**, cole `supabase/seed/demo_conferencia.sql` e **Run**. A consulta só lê. Cada linha mostra o esperado, o encontrado e o resultado; as que precisam de atenção aparecem primeiro como **CONFERIR**.

Publique só com **todas as linhas "ok"**. A conferência cobre:

- migrações 034 a 048 e biblioteca (ISO 27701 = 11 refs A.1/A.2, NIST PF = 18 requisitos, 30 fichas de indicadores);
- Encarregado ativo, nenhuma área sem gestor, nenhum gestor com mais de 2 áreas;
- nenhum fornecedor (Tier 1, crítico ou qualquer outro) sem dono, nenhum risco aberto sem dono, nenhum fornecedor encerrado com risco aberto;
- só dado sintético: nenhum fornecedor ou operação do ROPA fora da demo; nenhum e-mail fora de `@example.com` em contatos do portal, cadastro do fornecedor, avaliações e liberações de cadastro; nenhuma conta fora de `@example.com` além do admin e dos visitantes convidados; nenhum nome de exibição com e-mail.

Se uma linha de e-mail acusar, descubra qual é numa query à parte, sem print, e troque o dado por um `@example.com` (ou apague o registro de teste) antes de seguir.

## Passo 7. Promover o código (`main` → `release`)

1. Abra a [comparação `release...main`](https://github.com/tanilobarbosa-cyber/tprm-platform/compare/release...main) e clique em **Create pull request**.
2. Título: `chore(release): promove Privacidade (I2b), RBAC e Indicadores para a demo`. Na descrição, liste os PRs 74 a 107 e cole a saída do passo 6 (só contagens). Confira antes que o PR 107 já está na `main`.
3. Espere o check da Vercel ficar verde e clique em **Merge pull request**.
4. No [painel da Vercel](https://vercel.com/dashboard), projeto `tprm-demo`, confira que o deploy de Production terminou.

## Passo 8. Teste na demo

Como **admin**:

- [ ] **Áreas e pessoas**: 8 áreas, todas com gestor, ninguém com mais de 2.
- [ ] **Fornecedores** › Xi Data Center S.A.: dono do negócio = Gerente de TI (fictício); cartão "Sem dono ou dono transferido" sem fornecedor ativo sem dono.
- [ ] Ficha de um fornecedor abre sem erro (efeito da 039) e mostra o card "Papel no tratamento de dados pessoais".
- [ ] **Privacidade** › ROPA: 5 operações fictícias, admin só lê.
- [ ] Tentar encerrar um fornecedor ativo com risco aberto: o sistema recusa (041).
- [ ] **Indicadores**: grupos Privacidade, TPRM e Riscos com 10 cards cada; RISK-07 como "Sem dados"; tendência com "Poucos dias" até haver 3 fotos (043, 045, 047 e 048). Abrir a tela como admin grava a primeira foto do dia.
- [ ] **Teta Segurança Ltda** (em offboarding) › Riscos › "Chave de API estática sem rotação" › **Encerrar risco**. Motivo: `Chave revogada e cópias destruídas pelo fornecedor no offboarding (fictício)`; arquivo: `docs/demo/evidencias/certificado-destruicao-teta.pdf`. **Antes de anexar, abra o PDF e confira o título "CERTIFICADO DE DESTRUIÇÃO DE DADOS (FICTÍCIO)":** evidência anexada não se troca nem se apaga (046). Se anexar o arquivo errado, não apague nada: registre uma errata no campo de evidência pelo SQL Editor (a mudança vai para a trilha), como foi feito na homologação em 16/12/2026. Baixe o arquivo pelo link para conferir. Antes, tente o motivo "TESTE TESTE": deve ser recusado (046). Esse encerramento é o passo 4 do tour do visitante.
- [ ] Abra **Indicadores** como admin hoje e em mais dois dias: a tendência sai de "Poucos dias" com fotos reais (sem histórico fabricado).

Como **visitante** (uma conta de visitante que já exista; não convide um e-mail pessoal só para este teste):

- [ ] Lê fornecedores, riscos, ROPA e triagens; não consegue gravar nada.
- [ ] Não vê os contatos do portal do fornecedor nem o e-mail de contato das avaliações (038 e 039).
- [ ] Abre Indicadores e lê os números; abrir a tela não grava foto (visitante não grava).
- [ ] **Tour** (2ª versão, 24/12/2026): numa janela anônima, a Início pergunta "Você aprovaria?" sobre a Épsilon. O palpite abre seis paradas (ficha, avaliação, decisão, ROPA, risco e Indicadores) e o fim compara palpite, cálculo e comitê. "Sair" e Esc fecham; "Rever o tour" volta à pergunta. Nada é gravado no banco (o estado fica no navegador).

Como **Encarregado** (opcional, pede MFA no primeiro acesso):

- [ ] Vê o ROPA e consegue abrir uma triagem de RIPD.

## Passo 9. Registrar

Em `docs/checklist-publicacao.md`, seção "Mudanças promovidas para a demo", marque o item do passo 6 com a data e o número do PR de promoção.
