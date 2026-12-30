# PDFs sintéticos das cargas da demo

Todos os arquivos daqui são **documentos fictícios**, com o aviso "DOCUMENTO SINTÉTICO PARA DEMONSTRAÇÃO" no corpo.
Nenhum dado real. Sobem no bucket privado `evidencias` do Supabase **antes** da carga que os registra.

## Carga do ciclo completo (`supabase/seed/demo_ciclo_completo.sql`, fornecedor Épsilon)

A pasta no bucket é `q/de3a0000-0000-4000-8000-000000000001/<posição>/`. Desde a migração 054 o questionário
LGPD Tier 2 tem 13 perguntas (o MFA administrativo entrou na posição 1), então as posições mudaram:

| Arquivo aqui | Suba em (posição) | Pergunta |
|---|---|---|
| `de3e0000-0000-4000-8000-000000000005.pdf` | `1/` | TP-IAM-01, MFA para acesso administrativo |
| `de3e0000-0000-4000-8000-000000000001.pdf` | `2/` | TP-GOV-01, política de segurança |
| `de3e0000-0000-4000-8000-000000000002.pdf` | `3/` | TP-DAD-01, inventário de dados |
| `de3e0000-0000-4000-8000-000000000004.pdf` | `5/` | TP-CRI-01, TLS |
| `de3e0000-0000-4000-8000-000000000009.pdf` | `10/` | TP-PRI-02, aviso de privacidade |

O nome do arquivo não muda; só a pasta. A carga confere o caminho e para se faltar algum.

Se a pasta `q` já existe no bucket, abra a `q` e arraste para dentro dela só a pasta `de3a0000-...`: o Storage não junta pastas de mesmo nome, cria outra chamada "(1).q". Antes da carga, confira no SQL Editor (tem de dar 5):

```sql
select count(*) as pdfs_no_lugar from storage.objects
where bucket_id = 'evidencias'
  and name like 'q/de3a0000-0000-4000-8000-000000000001/%/de3e0000-%.pdf';
```

## Carga do ciclo curto (`supabase/seed/demo_ciclo_curto.sql`)

Os arquivos não ficam no repositório: são o mesmo PDF genérico copiado em cada caminho. Gere a pasta com

```
python3 scripts/demo/gerar-evidencias-ciclo-curto.py
```

e arraste a pasta `q` gerada para a raiz do bucket `evidencias`. Os ids são calculados do nome do fornecedor
(os mesmos que a carga calcula), e o script gera as posições 1 a 40 de cada um, porque a composição do
questionário depende do ambiente; a carga usa só as que precisa.

## Encerramento de risco

`certificado-destruicao-teta.pdf`: anexado pela tela no roteiro da promoção (`docs/demo/promocao-i2b.md`).
