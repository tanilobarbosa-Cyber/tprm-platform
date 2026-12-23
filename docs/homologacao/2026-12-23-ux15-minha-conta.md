# Homologação da UX-15 (Minha conta)

Data: 23/12/2026, 09h11 a 09h27 (horário de Brasília). Ambiente: homologação (https://tprm-platform-eta.vercel.app). Só dados sintéticos.
Quem testou: Tanilo, como Administrador, no painel do Supabase e na tela.

| Passo | Resultado |
|---|---|
| Authentication › Sign In / Providers › Email: **Require current password** | Ligado |
| **Minimum password length** | 8 |
| Authentication › Emails: avisos **Password changed**, **MFA method added** e **MFA method removed** | Ligados, com assuntos e textos em português de `supabase/templates/` |
| "Sign-in method removed" | Configurado por engano (é o aviso de desvincular identidade, não de MFA); pedido para voltar ao modelo padrão e desligar |
| Minha conta (`/painel/conta`) | Abriu com Segurança e Meu papel |
| Adicionar o app autenticador reserva | Ok às 09h24; o e-mail "Um app autenticador foi adicionado à sua conta" chegou |
| Retirar o app autenticador reserva | Ok às 09h26; o e-mail de app removido chegou |

**Não testado na homologação:** troca de senha e login pelo app reserva (testados no Supabase local antes do merge).

**Achado de segurança (tratado):** a chave do app reserva apareceu num print durante o teste. O fator reserva foi retirado às 09h26 (a chave deixou de valer) e a entrada foi apagada do app autenticador. Regra mantida: prints de cadastro de app autenticador nunca mostram a chave nem o QR, e nada do projeto fica em conta ou aparelho de empregador.
