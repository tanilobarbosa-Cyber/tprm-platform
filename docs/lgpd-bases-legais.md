# Bases legais no ROPA: o que o sistema aceita e por quê

Revisão de 09/12/2026, feita a partir do texto da LGPD (Lei nº 13.709/2018, versão compilada do Planalto) e do Enunciado CD/ANPD nº 1/2023. Texto próprio, para uso no portfólio. **Não é parecer jurídico:** numa empresa real, o Encarregado e o jurídico validam cada operação.

## 1. Tabela de bases

| Base | Dado comum (art. 7º) | Dado sensível (art. 11) | Quando usar |
|---|---|---|---|
| Consentimento | I | I (específico e destacado) | Quando o titular pode recusar sem prejuízo. Pode ser revogado (art. 8º §5º). Frágil em relação de emprego |
| Obrigação legal ou regulatória | II | II a | Uma norma obriga a tratar (folha, eSocial, exames ocupacionais). Citar a norma na finalidade |
| Políticas públicas | III | II b | Só administração pública |
| Estudos por órgão de pesquisa | IV | II c | Só órgão de pesquisa, anonimizando quando possível |
| Execução de contrato | V | **não existe** | Contrato do qual o titular é parte, ou etapas antes dele a pedido do titular |
| Exercício regular de direitos | VI: só processo judicial, administrativo ou arbitral | II d: **inclui contrato** e processos | Defesa em processo; para dado sensível, também o cumprimento de contrato (ex.: contrato de trabalho, convenção coletiva) |
| Proteção da vida | VII | II e | Emergência, risco à vida ou à integridade física |
| Tutela da saúde | VIII | II f | **Só** procedimento feito por profissional de saúde, serviço de saúde ou autoridade sanitária |
| Legítimo interesse | IX | **não existe** | Finalidade legítima e concreta, só o necessário, transparência e teste de balanceamento (art. 10) |
| Proteção do crédito | X | **não existe** | Análise e proteção de crédito |
| Prevenção à fraude | **não existe** | II g | Identificação e autenticação de cadastro em sistemas eletrônicos (ex.: biometria no login) |

## 2. O que o banco barra (migrações 036 e 105)

- Dado sensível com execução de contrato, legítimo interesse ou proteção do crédito: o art. 11 não prevê essas bases.
- Prevenção à fraude sem dado sensível: a base só existe no art. 11.
- "Dado sensível" e "criança ou adolescente" são calculados pelo banco a partir das categorias e dos titulares, nunca digitados.

Desde a migração 105, o banco também barra:

- Prazo de guarda sem fim ("para sempre", "indeterminado"): os dados saem quando a finalidade acaba (arts. 15 e 16).
- Operação sem medidas de segurança escritas (art. 46).
- Transferência internacional sem país ou sem mecanismo legal do art. 33. "Não sei ainda" é aceito e fica como pendência.
- Adequação para país fora da decisão da ANPD. Hoje a decisão cobre a União Europeia (Resolução CD/ANPD nº 32/2026). Para Islândia, Liechtenstein e Noruega a tela pede para conferir o alcance, que não foi confirmado nesta revisão.
- Encerramento sem motivo ou sem destino dos dados. Dado guardado pede a norma e até quando (art. 16).

As cláusulas-padrão e os outros mecanismos contratuais seguem a Resolução CD/ANPD nº 19/2024. O sistema guarda qual mecanismo foi escolhido, mas não confere o contrato.

O resto (ex.: tutela da saúde só por serviço de saúde, teste de balanceamento do legítimo interesse) depende de fato que o sistema não enxerga. Fica como orientação na tela, ao escolher a base, e como responsabilidade de quem registra.

## 3. Casos revisados

- **Plano de saúde dos colaboradores (visão do empregador):** exercício regular de direitos em contrato (art. 11 II d), porque o benefício vem do contrato de trabalho ou da convenção coletiva; se uma norma obrigar, obrigação legal (art. 11 II a). **Não** é tutela da saúde (art. 11 II f): o RH não é serviço de saúde. Quem usa essa base é a operadora ou o médico. Cuidados: o RH vê só o necessário (adesão, dependentes, cobrança); a lei proíbe compartilhar dado de saúde para obter vantagem econômica (art. 11 §4º) e proíbe a operadora de usar dado de saúde para selecionar risco na contratação ou na exclusão de beneficiários (art. 11 §5º).
- **Folha de pagamento:** obrigação legal. Atenção: desconto de contribuição a sindicato revela filiação sindical, que é dado sensível (art. 5º II). Nesse caso a base continua obrigação legal ou exercício regular de direitos, mas a operação deve marcar a categoria sensível.
- **Biometria no controle de acesso:** prevenção à fraude (art. 11 II g) quando a digital autentica um cadastro num sistema eletrônico. É uma interpretação comum, não pacífica: registrar a justificativa e avaliar o RIPD.
- **Crianças e adolescentes (art. 14):** sempre no melhor interesse deles. A ANPD admite as bases dos arts. 7º e 11 (Enunciado CD/ANPD nº 1/2023). Quando a base for consentimento para criança, ele vem de um dos pais ou do responsável (art. 14 §1º).

## 4. Fontes

- LGPD, versão compilada: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/L13709compilado.htm
- Enunciado CD/ANPD nº 1/2023 (crianças e adolescentes): https://www.gov.br/anpd
- Transferência internacional, visão da ANPD (Resoluções CD/ANPD nº 19/2024 e nº 32/2026): https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados/international-affairs
