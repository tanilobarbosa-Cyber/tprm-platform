# Homologação da migração 090: Editar fornecedor e motivo da mudança de tier (UX-17d, 23/12/2026)

PR 185 (merge em 23/12/2026). Passos feitos por Tanilo na homologação, como Administrador (horário de Brasília). Só dados sintéticos.

| Hora | Passo | Resultado |
|---|---|---|
| 14h56 | Migração 090 no SQL Editor | Success |
| 14h57 | Prova `090_prova_staging.sql` | 4 linhas `true` |
| 14h59 | Editar Alfa Cloud Ltda (Tier 3): Sensível e Acessa nossos sistemas | Quadro "O que vai mudar": "Nenhum para Sensível", "Só recebe dados para Acessa nossos sistemas", "Tier 3 para Tier 1" e o que o Tier 1 exige; botão "Salvar e mudar para Tier 1" |
| 14h59 | Salvar com o motivo vazio | Envio barrado no campo Motivo |
| 14h59 | Cancelar | Nada gravado; Alfa Cloud segue Tier 3 |

Achado: o aviso do campo saiu em inglês ("Please fill out this field"), porque é o aviso padrão do navegador e segue o idioma do Edge. Corrigido na UX-17e para o app inteiro (avisos de campo em português).
