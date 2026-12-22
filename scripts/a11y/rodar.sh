#!/usr/bin/env bash
# Teste de acessibilidade completo (UX-0b), igual ao do CI:
#   1) npx supabase start (migrações)   2) scripts/a11y/preparar.sh (usuários e cargas)
#   3) este script: build apontado para o Supabase local, sobe o app e roda o axe.
# Só Supabase local e dados sintéticos; nada de homologação ou produção.
set -euo pipefail
cd "$(dirname "$0")/../.."

eval "$(npx -y supabase@3.7.0 status -o env 2>/dev/null | grep -E '^(API_URL|PUBLISHABLE_KEY)=')"
export NEXT_PUBLIC_TPRM_LOCAL_SUPABASE=1 NEXT_PUBLIC_SUPABASE_URL="$API_URL" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY"

npm run -s build
npx next start -p 3000 -H 127.0.0.1 > /tmp/a11y-next.log 2>&1 &
APP=$!
trap 'kill $APP 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:3000/login && break; sleep 1; done

node scripts/a11y/axe.mjs
