# Checklist de publicação segura (git e LinkedIn)

Versão genérica, pode entrar no repositório (ex.: `docs/publicacao-segura.md`). Use antes de cada PR, post ou vídeo.

## Antes de cada commit ou PR
- [ ] Só dados sintéticos: nomes e empresas com "(fictício)", e-mails `@example.com`, CNPJ/CPF com dígito verificador **inválido**.
- [ ] Nenhum segredo no código: valores só em variáveis de ambiente; `.env.example` só com nomes.
- [ ] Nenhum identificador de ambiente que não seja público por desenho: ref de projeto Supabase, URL de homologação, IDs internos. Em exemplos, use `https://seu-app.vercel.app`.
- [ ] Commits com e-mail `noreply` do GitHub; push protection ligada.
- [ ] Descrição do PR sem segredo, URL de homologação, nome de empregador ou cliente.
- [ ] Vulnerabilidade **aberta e sem mitigação** não vai para doc, issue ou PR público antes da correção. Use advisory privado. Risco aceito pode ser documentado, com controles compensatórios e sem passo a passo de exploração.
- [ ] Nada sobre onde ficam seus segredos pessoais (pasta, nuvem, arquivo). Registre só "em gerenciador de senhas".
- [ ] Arquivo removido por engano: apagar não basta, ele fica no histórico. Se tinha segredo, **rotacione primeiro**; reescrever histórico só com aprovação.

## Screenshots e vídeos
- [ ] Capture só a área da página (sem barra do navegador, favoritos, abas, notificações, nome do computador).
- [ ] Nenhum QR code de MFA real, token, link mágico ou código de acesso válido na imagem.
- [ ] Conta e dados da imagem são sintéticos; confira cantos, cabeçalho e barra de status.
- [ ] Revise o vídeo quadro a quadro em velocidade reduzida antes de postar.

## LinkedIn e textos públicos
- [ ] Não citar empregador atual ou anterior, clientes, projetos internos, ferramentas internas ou incidentes reais.
- [ ] Não escrever "como fazemos na empresa X"; prefira "é comum em áreas de GRC".
- [ ] Nada que a empresa considere confidencial: processos internos, fornecedores, números, prints de sistemas corporativos.
- [ ] Trabalho no computador pessoal, contas pessoais e dados sintéticos; nunca no notebook ou rede corporativa.
- [ ] Links só para a demo pública; nunca para homologação, painéis da Vercel/Supabase ou sessões privadas.
- [ ] Releia o post como se fosse um atacante: dá para saber onde atacar, quem é o alvo ou o que ainda não foi corrigido?

## Periodicamente (mensal ou antes de divulgar)
- [ ] `gitleaks git --redact` no histórico inteiro e conferência dos alertas de Secret scanning e Code scanning.
- [ ] Apagar branches mescladas; exclusão automática de branch ligada.
- [ ] Conferir que a Vercel não publica URLs de homologação em comentários de PR.
- [ ] Revisar riscos aceitos e itens de segurança pendentes: fechar com data ou atualizar o texto.
