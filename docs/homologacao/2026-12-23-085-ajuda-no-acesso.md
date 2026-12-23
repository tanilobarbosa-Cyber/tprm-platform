# Homologação da migração 085 (UX-15c, ajuda no acesso)

Data: 23/12/2026, 11h01 a 11h15 (horário de Brasília). Ambiente: homologação (https://tprm-platform-eta.vercel.app). Só dados sintéticos.
Quem testou: Tanilo, como Administrador, no SQL Editor e no painel do Supabase e na tela.

| Passo | Resultado |
|---|---|
| Rodar a migração 085 no SQL Editor | Ok, "Success. No rows returned" (11h01) |
| Prova `supabase/tests/085_prova_staging.sql` | Ok, 5 linhas `true` (11h05): liberações com RLS forçada e na trilha; liberação não é alterada nem apagada; avisos novos aceitos; a função consegue apagar o app e encerrar sessões; fechado para anônimo |
| Authentication › Emails › Templates › Reset password | Ok, assunto "Código para criar uma senha nova na Centerline" e corpo de `supabase/templates/recuperar_senha.html`, com o código no lugar do link (11h11) |
| "Esqueci a senha" como Administrador, em aba anônima | Ok. O código chegou por e-mail (11h13), e a tela pediu o código do app antes da senha nova. Ao repetir a senha atual, a tela recusou: "A senha nova precisa ser diferente da atual." Com uma senha diferente, entrou direto na Início (11h15), já confirmado pelo app |

Observações:
- Os avisos de segurança do Supabase (Password changed, MFA method added e MFA method removed) já estavam ligados desde a homologação da UX-15, então a troca de senha também gera o e-mail de aviso.
- O "Pedir ajuda" e o "Liberar novo app" foram testados de ponta a ponta no Supabase local antes do merge (PR 178). Na homologação, o teste de tela fica para quando houver um caso real de perda de celular de uma conta de teste.
