#!/usr/bin/env bash
# Prepara o Supabase LOCAL para o teste de acessibilidade (UX-0b):
# usuários sintéticos com MFA e as cargas da demo, na ordem de docs/demo/promocao-i2b.md.
# Pré-requisito: `npx supabase start` (aplica todas as migrações).
# Só dados sintéticos; as chaves são as de exemplo do Supabase local, não segredos.
set -euo pipefail
cd "$(dirname "$0")/../.."

eval "$(npx -y supabase@3.7.0 status -o env 2>/dev/null | grep -E '^(API_URL|DB_URL|ANON_KEY|SERVICE_ROLE_KEY)=')"
export SUPABASE_URL="$API_URL" SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"

node scripts/a11y/usuarios.mjs

run() { echo "-- $1"; psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$1" > /dev/null; }
psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into public.profiles (user_id, role, display_name)
select id, 'admin', 'Administrador (fictício)' from auth.users where email = 'admin@example.com'
on conflict (user_id) do update set role = 'admin';
SQL
run supabase/library/biblioteca.sql
run supabase/seed/demo_seed.sql
run supabase/seed/demo_roles.sql
run supabase/seed/demo_areas.sql
run supabase/seed/demo_ajuste_gestores.sql
run supabase/seed/demo_ropa.sql
run supabase/seed/demo_historia.sql
# Ciclo completo da Épsilon, o caso do tour do visitante. Os PDFs ficam só registrados no Storage: o teste
# não abre arquivo. De quebra, uma migração que quebre essas cargas aparece aqui, e não na promoção.
psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into storage.objects (bucket_id, name, metadata)
select 'evidencias', format('q/de3a0000-0000-4000-8000-000000000001/%s/de3e0000-0000-4000-8000-%s.pdf', pos, lpad(arq::text, 12, '0')),
       '{"size": 21000, "mimetype": "application/pdf"}'::jsonb
from (values (1, 5), (2, 1), (3, 2), (5, 4), (10, 9)) as x(pos, arq)
on conflict do nothing;
SQL
run supabase/seed/demo_integracao_obrigatorios.sql
run supabase/seed/demo_ciclo_completo.sql
run scripts/a11y/portal.sql
# Visitante da demo (papel só leitura, 027), para o teste de papel na tela (UX-1, item 8).
psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
insert into public.profiles (user_id, role, display_name, access_expires_at)
select id, 'visitante', 'Visitante (fictício)', now() + interval '1 day' from auth.users where email = 'visitante@example.com'
on conflict (user_id) do update set role = 'visitante', access_expires_at = excluded.access_expires_at;
SQL
echo "Supabase local pronto para o teste de acessibilidade."
