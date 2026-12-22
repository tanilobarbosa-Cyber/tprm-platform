#!/usr/bin/env bash
# Pacote para a revisão externa do código (ROADMAP etapa 5.0).
# Gera, a partir da main, os arquivos que vão para a outra IA: o banco no estado final (todas as
# migrações aplicadas, com permissões), o código do app e o contexto (SPEC, RBAC, trilha, proposta D1).
# Assim quem revisa lê a versão final de cada função, não dezenas de migrações que se sobrescrevem.
#
# Pré-requisito: rodar antes `bash supabase/tests/ci/run.sh`, que monta o banco tprm_ci (Postgres 16
# local com o shim do Supabase, só dados sintéticos).
# Uso: PGHOST=... PGUSER=postgres bash scripts/pacote-revisao-externa.sh <pasta-de-saída>
#
# Nenhum segredo entra no pacote: .env nunca é versionado e o script para se achar algo com cara de
# chave ou token nos arquivos gerados.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:?informe a pasta de saída}
DB=${TPRM_TEST_DB:-tprm_ci}
mkdir -p "$OUT"
SHA=$(git rev-parse --short HEAD)
DATA=$(date -u +%Y-%m-%d)

cabecalho() { printf -- '-- %s\n-- Gerado em %s a partir do commit %s da main (tanilobarbosa-Cyber/tprm-platform).\n\n' "$1" "$DATA" "$SHA"; }

# 1. Banco no estado final: esquemas public e private com GRANTs, e as políticas do storage.
{
  cabecalho "Banco no estado final: todas as migrações aplicadas em ordem. Só estrutura, sem dados."
  echo "-- O esquema auth e o storage vêm de um shim mínimo do Supabase; só as políticas do storage interessam."
  pg_dump -d "$DB" --schema-only -n public -n private --no-owner
  pg_dump -d "$DB" --schema-only -t storage.objects --no-owner | sed -n '/CREATE POLICY/,/;/p'
} > "$OUT/01-banco-estado-final.txt"

# 2. Código do app (Next.js): rotas, ações de servidor, bibliotecas, componentes e configuração.
junta() {
  local f
  for f in "$@"; do printf '\n===== ARQUIVO: %s =====\n' "$f"; cat "$f"; done
}
{
  printf 'Código do app no commit %s (%s). Cada arquivo começa com "===== ARQUIVO: caminho =====".\n' "$SHA" "$DATA"
  # shellcheck disable=SC2046
  junta $(git ls-files proxy.ts next.config.ts vercel.json package.json 'app/**' 'lib/**' 'components/**' | grep -E '\.(ts|tsx|mjs|json)$')
} > "$OUT/02-app.txt"

# 3. Contexto: regras de negócio, papéis, trilha e riscos aceitos.
{
  printf 'Contexto do projeto no commit %s (%s).\n' "$SHA" "$DATA"
  junta SPEC.md docs/rbac.md docs/trilha-de-auditoria.md docs/propostas/decisao-explicavel-fornecedor.md \
        docs/propostas/correcao-logica-decisao.md supabase/tests/regressao/README.md
} > "$OUT/03-contexto.txt"

# 4. O briefing (o texto que se cola no chat).
cp docs/homologacao/2026-12-22-5.0-briefing-revisao-externa.md "$OUT/00-briefing.md"

# Trava contra segredo: chave JWT, chave de serviço, token do GitHub, senha em texto.
if grep -nE 'eyJ[A-Za-z0-9_-]{20,}\.|sb_secret_[A-Za-z0-9]{10,}|service_role_key *=|ghp_[A-Za-z0-9]{20,}|SMTP_PASS *=|-----BEGIN [A-Z ]*PRIVATE KEY' "$OUT"/0*; then
  echo "Parou: algo com cara de segredo no pacote. Confira antes de enviar." >&2
  exit 1
fi
wc -c "$OUT"/0* | sed 's/^/  /'
echo "Pacote pronto em $OUT (commit $SHA)."
