# Testes de regressão (etapa 1b)

Rodam sozinhos no GitHub Actions (`.github/workflows/testes.yml`) em todo PR, num Postgres 16 descartável com o shim de `supabase/tests/ci/shim.sql`. Só dados sintéticos.

- Cada arquivo roda numa cópia limpa do banco, com todas as migrações, a biblioteca e os usuários de `supabase/tests/ci/fixture.sql` (admin, analista, analista 2, CISO, comitê, dono de risco e dono sem área, todos com MFA simulado).
- `select t_ok(condição, 'mensagem')` é a afirmação. `t_err('comando')` diz se o comando foi recusado.
- Primeira linha `-- pendente: <fatia>` = achado ainda aberto: o teste **precisa** falhar numa afirmação. Se passar, o CI falha para lembrar de tirar a marca. O PR que corrige tira a marca: é o "antes e depois".

Rodar localmente: `PGHOST=... PGUSER=postgres bash supabase/tests/ci/run.sh`.

| Arquivo | Fatia | Casos |
|---|---|---|
| `r00_fluxo_correto.sql` | sempre | S00, S11, D02, D04, D07, A01, A02 |
| `r10_c02_escopo_funcoes.sql` | C0.2 (feita, migração 050) | P01 a P07 (negativos e positivos) |
| `r11_c02_catalogo_funcoes.sql` | C0.2 (feita, migração 050) | catálogo de funções |
| `r12_c03_contencao_admin.sql` | C0.3 (feita, migração 051) | D06, K01, D03 |
| `r14_s1_convite_login.sql` | S1 (feita, migração 055) | anônimo sem abrir/responder/enviar; convite mínimo; contato logado responde e fica na trilha |
| `r20_c11_piso_tiering.sql` | C1.1 (feita, migração 052) | T01 a T01f, T05 (desatualizada) |
| `r21_c12_regra_unica_bloqueio.sql` | C1.2 (feita, migração 053) | S12, S13, S14, D01, N/A com parecer, confiança, portal sem N/A em bloqueio |
| `r22_c13_questionario_tier.sql` | C1.3 (feita, migração 054) | S03, S03b (não avaliado), S07, S07b (genérico), S08 |
| `r23_c14_formula_nota.sql` | C1.4 | S17, piso entre 25 e 50, S15 (veio da C1.2), inconclusivo, desconto, sem arredondar, decisão de inconclusivo |
| `r24_c15_versao_regra.sql` | C1.5 | Versão da regra na avaliação e na decisão, lista de decisões afetadas no escopo, revisão por escrito (analista, uma por versão, append-only, na trilha) |
| `r30_c21_residual.sql` | C2.1 (migração 058) | R02 (sem UPDATE direto), R03 (queda grande pendente, CISO aprova, comitê recusa, analista e CISO sem MFA não aprovam), positivos (queda pequena direta, troca de dono) |
| `r31_c22_ciclo_decisao.sql` | C2.2 (migração 059) | T02, T03, T04, D05, D09 (validade e vencimento), positivos (ativo com decisão, comitê aprova de novo, CISO desmarca crítico) |
| `r32_c23_achados.sql` | C2.3 (migração 060) | S10 (insuficiente e contradiz geram achado), bloqueio crítico e marcado, analista não rebaixa nem descarta bloqueio nem rebaixa dois níveis, CISO rebaixa e comitê descarta com justificativa, escopo e trilha |
| `r33_u2_pergunta_condicional.sql` | U2 (migração 061) | entrada e detalhe copiados para o item; salvar pelo contato (entrada obrigatória, "Não" vira N/A automático, "Sim" com N/A recusado, detalhe só onde o controle pede); bloqueio sem entrada segue sem N/A; trilha com o autor; envio cobra entrada e detalhe; N/A da entrada sem parecer não conclui, recusado veta e aceito não bloqueia |
| `r34_u21_dominio_entrada.sql` | U2.1 (migração 062) | Tier 1 on-premise com Privacidade só na TP-PRI-03: entrada "Não" aceita aprova (antes, inconclusivo) e sai do total da cobertura; recusada veta; N/A comum, sem entrada, não ganha a saída |
| `r40_u16_flags_sessao.sql` | U16 (migração 063; G02 já fechado pela 058) | G02 com flag de sessão e local; encerrar risco com `app.risk_close` forjada; as 12 flags antigas não ligam a marca nova; API não executa `private.op_set` nem grava em `private.op_flags`; anônimo e autenticado não são caminho confiável, o SQL Editor é |
| `r41_u19_auditor.sql` | U19 (migração 064) | B2: auditor lê a trilha e os fornecedores só com MFA; analista e CISO seguem sem ler a trilha; auditor não cadastra, não altera, não apaga a trilha, não grava pedido de revisão, não decide; indicadores abertos por ele não gravam foto |
| `r42_d1_22_versao_modelo.sql` | D1 2.2 (migração 065) | versão vigente M-2026-01 com hash que confere; decisão nova grava versão, hash, modelo inteiro e todas as respostas; API não grava versão nem muda a decisão; nem o dono do banco muda a foto ou a versão gravada; modelo mexido fora do fluxo marca a decisão e a tela; contagem no escopo; versão na trilha |
| `r43_d1_23_ficha_decisao.sql` | D1 2.3 (migração 066) | decisão e aprovação congelam nome e papel; foto com achados abertos e quem decidiu; renomear a pessoa não muda a ficha; ficha com foto e prévia à parte; fora do escopo e sem MFA não lê; ninguém troca o nome gravado; peso mudado depois gera aviso sem mudar a foto |
| `r44_d1_24_proposta_modelo.sql` | D1 2.4 (migração 067) | só o CISO com MFA propõe; o banco confere soma 100, peso de 0 a 50, domínio crítico com peso, faixas em ordem e que algo muda; uma proposta pendente por vez; só o comitê com MFA decide, nunca quem propôs, com parecer; aprovada vira a versão vigente e a anterior fica com data de fim; decisão nova grava a versão nova; recusa e cancelamento não mudam o modelo; modelo mexido depois da proposta não é aprovado; proposta não muda nem some |
| `r45_d1_25_trava_modelo.sql` | D1 2.5 (migração 068) | nem o dono do banco muda pesos, faixas, vereditos, bloqueios (inclusive insert, delete e truncate) ou parâmetros do modelo direto; outras colunas da empresa seguem; marca de outra transação não vale; a aprovação do comitê aplica e a marca não sobra; burla deliberada aparece no hash e na trilha |
| `r46_d1_24b_regua_unica.sql` | D1 2.4b (migração 069) | proposta com conceito fora da régua do veredito é recusada com os números; a M-2026-03 (A 86, B 71, C 51, D 31) aprovada não muda os vereditos; letra e veredito mudando juntos passam |
| `r47_d1_26_parametros_modelo.sql` | D1 2.6 (migração 070) | parâmetros fora do limite são recusados ("Sim" sem evidência acima de 75, mínimo de evidência abaixo de 50, cobertura acima de 100, chave desconhecida); a aprovação aplica em `org_settings`, a versão confere com o hash e guarda o parâmetro; mudança direta segue recusada |
| `r48_d1_27_revisao_modelo.sql` | D1 2.7 (migração 071) | versão nova em dia (TPRM-11 = 0); 13 meses sem revisão acende o indicador e o detalhe; só o comitê registra revisão, com parecer; revisão sem mudança zera o prazo; registro não muda nem some e vai para a trilha; modelo mexido por fora não pode ser revisado; os 20 indicadores antigos continuam |
| `r49_50a_revisao_externa.sql` | Etapa 5.0a (migração 072) | Tier 3 com N/A de pergunta de entrada não conclui sem parecer; queda do residual e da severidade em degraus pede CISO ou comitê (linha de base); troca de categoria acima do apetite vira pedido; papéis da API sem TRUNCATE e RLS forçado na Privacidade; funções internas fora da API; mudança de tier não adia reavaliação; `decide_vendor` sem MFA recusa na entrada; trilha da meta com o código; dono do banco não muda peso nem desativa controle de bloqueio |
| `r50_50a_recibo_evidencia.sql` | Etapa 5.0a aplicação (migração 073) | HMAC igual à RFC 4231; sem chave o envio fica fechado; chave só pelo SQL Editor e fora da trilha; SHA inventado, recibo ausente ou tipo declarado diferente recusam; versão antiga fora da API; com recibo válido encerra com o SHA do servidor; link de notificação com "//" ou "/\\" recusado |
| `r52_trilha_sem_mudanca.sql` | UX-1a, trilha sem ruído (migração 075) | Salvar com os mesmos valores não grava linha em `audit_log` nem muda o `updated_at`; mudança real grava antes e depois |
| `r56_sino_lido_e_aviso_resolvido.sql` | UX-3b, sino (migração 079) | Abrir o aviso marca só ele e devolve o link do banco; outra pessoa não marca nem lê o link; pedido decidido deixa o aviso lido sem apagar; título do apetite com o nome da categoria; anônimo não chama |
| `r55_avisos_de_aprovacao.sql` | UX-3, aviso de aprovação pendente (migração 078) | Exceção avisa CISO e comitê (crítico: só comitê); apetite avisa só o comitê; quem pediu e pessoa inativa não recebem; a fila de e-mail devolve tipo e prazo; o app não chama a função de aviso |
| `r54_pareceres_em_lote.sql` | UX-2, pareceres em lote e lista do que falta (migração 077) | Lote com um parecer inválido não grava nenhum e diz a pergunta; lote válido grava e vai para a trilha; a lista do que falta tem o tamanho da contagem que trava o Concluir; dono e anônimo não chamam |
| `r53_devolver_com_motivo.sql` | UX-1b, devolver com motivo (migração 076) | Devolver sem motivo ou com menos de 10 caracteres é recusado; o motivo fica em `assessments` e na trilha; o fornecedor recebe o aviso; dono do negócio e anônimo não devolvem |
| `r51_priv01_fase2.sql` | Etapa 3, PRIV-01 fase 2 (migração 074) | PRIV-01 v2 = (sem prova, com LI ou consentimento, críticos) = (2, 2, 1); ficha percentual com meta 0 e fórmula 2; detalhe lista só o que falta e some ao preencher; limite de 200 caracteres; trocar a base apaga a referência antiga; preenchimento vai para a trilha |

Os casos vêm da revisão independente de 19/12/2026 (pasta `casos-de-teste/` nos arquivos do projeto), convertidos de "imprime" para "afirma". Os testes manuais antigos (`supabase/tests/0xx_*.sql`) continuam valendo como documentação de cada migração.
