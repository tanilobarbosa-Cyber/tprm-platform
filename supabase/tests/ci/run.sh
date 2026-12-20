#!/usr/bin/env bash
# Testes SQL automáticos (etapa 1b, fatia C0.1).
# Monta um banco descartável (Postgres 16 + shim mínimo do Supabase), aplica todas as migrações e a
# biblioteca, carrega os usuários sintéticos e roda cada arquivo de supabase/tests/regressao/ numa cópia
# limpa do banco. Cada arquivo usa ASSERT: se uma afirmação falha, o psql para e o arquivo falha.
#
# Marca "-- pendente: <fatia>" na primeira linha = achado ainda não corrigido. O teste DEVE falhar
# (mostra o problema). Se passar, o runner falha também, para lembrar de tirar a marca na fatia que
# corrige. Assim cada PR de correção mostra o "antes" (pendente, falhando) e o "depois" (passando).
#
# Uso local: PGHOST=... PGUSER=postgres bash supabase/tests/ci/run.sh   (só dados sintéticos)
set -uo pipefail
cd "$(dirname "$0")/../../.."
BASE=${TPRM_TEST_DB:-tprm_ci}
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

"${PSQL[@]}" -d postgres -c "drop database if exists ${BASE}" -c "create database ${BASE}" >/dev/null || exit 1
"${PSQL[@]}" -d "$BASE" -f supabase/tests/ci/shim.sql >/dev/null || { echo "shim falhou"; exit 1; }
for f in supabase/migrations/*.sql; do
  "${PSQL[@]}" -d "$BASE" -f "$f" >/dev/null 2>/tmp/tprm_mig.err || { echo "migração falhou: $f"; cat /tmp/tprm_mig.err; exit 1; }
done
"${PSQL[@]}" -d "$BASE" -f supabase/library/biblioteca.sql >/dev/null || { echo "biblioteca falhou"; exit 1; }
"${PSQL[@]}" -d "$BASE" -f supabase/tests/ci/fixture.sql >/dev/null || { echo "fixture falhou"; exit 1; }

shopt -s nullglob
pass=0; fail=0; xfail=0; xpass=0; problems=()
for t in supabase/tests/regressao/*.sql; do
  name=$(basename "$t" .sql)
  pend=$(head -1 "$t" | sed -n 's/^-- pendente: *//p')
  db="${BASE}_t"
  "${PSQL[@]}" -d postgres -c "drop database if exists ${db}" -c "create database ${db} template ${BASE}" >/dev/null
  if out=$("${PSQL[@]}" -d "$db" -f "$t" 2>&1); then ok=1; else ok=0; fi
  if [ -n "$pend" ]; then
    if [ $ok = 0 ] && echo "$out" | grep -q "AFIRMACAO FALHOU"; then xfail=$((xfail+1)); echo "PENDENTE  $name  (corrige na $pend)"; echo "$out" | grep -o "AFIRMACAO FALHOU: .*" | head -1 | sed 's/^/          /'
    elif [ $ok = 0 ]; then fail=$((fail+1)); problems+=("$name quebrou antes da afirmação"); echo "QUEBROU   $name"; echo "$out" | grep -E "ERROR" | head -3 | sed 's/^/          /'
    else xpass=$((xpass+1)); problems+=("$name passou: tire a marca 'pendente: $pend'"); echo "PASSOU?   $name  (marcado pendente: $pend)"; fi
  else
    if [ $ok = 1 ]; then pass=$((pass+1)); echo "ok        $name"
    else fail=$((fail+1)); problems+=("$name falhou"); echo "FALHOU    $name"; echo "$out" | grep -E "ERROR|ASSERT|asser" | head -5 | sed 's/^/          /'; fi
  fi
done
"${PSQL[@]}" -d postgres -c "drop database if exists ${BASE}_t" >/dev/null
echo
echo "Resumo: $pass ok, $fail falharam, $xfail pendentes (achado aberto), $xpass pendentes que passaram"
if [ ${#problems[@]} -gt 0 ]; then printf ' - %s\n' "${problems[@]}"; exit 1; fi
