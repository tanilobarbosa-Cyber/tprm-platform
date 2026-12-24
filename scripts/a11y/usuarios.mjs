// Cria os usuários sintéticos no Supabase LOCAL e cadastra o MFA (TOTP) de cada um.
// Só roda contra 127.0.0.1: recusa qualquer outro endereço, para nunca tocar a
// homologação ou a produção. Grava os segredos TOTP em A11Y_STATE (arquivo temporário).
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { CONTATO } from "./portal.mjs";
import { totp } from "./totp.mjs";

const url = process.env.SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anon = process.env.SUPABASE_ANON_KEY;
const out = process.env.A11Y_STATE ?? "/tmp/a11y-usuarios.json";
if (!url || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) {
  throw new Error("SUPABASE_URL precisa ser o Supabase local (http://127.0.0.1:porta).");
}

export const EMAILS = [
  "admin@example.com",
  "analista@example.com",
  "dono.rh@example.com",
  "dono.compras@example.com",
  "dono.ti@example.com",
  "dono.financeiro@example.com",
  "dono.juridico@example.com",
  "ciso@example.com",
  "comite@example.com",
  "encarregado@example.com",
  "auditor@example.com",
  "visitante@example.com",
];

async function call(path, { token = service, method = "POST", body } = {}) {
  const r = await fetch(url + path, {
    method,
    headers: { apikey: anon ?? service, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

const password = randomBytes(18).toString("base64url");
// url e anon: só o endereço e a chave pública do Supabase local, para o login do contato (portal.mjs).
const state = { password, url, anon, users: {} };
for (const email of EMAILS) {
  await call("/auth/v1/admin/users", { body: { email, password, email_confirm: true } });
  const s = await call("/auth/v1/token?grant_type=password", { token: anon, body: { email, password } });
  const f = await call("/auth/v1/factors", { token: s.access_token, body: { factor_type: "totp", friendly_name: "a11y" } });
  const c = await call(`/auth/v1/factors/${f.id}/challenge`, { token: s.access_token, body: {} });
  await call(`/auth/v1/factors/${f.id}/verify`, {
    token: s.access_token,
    body: { challenge_id: c.id, code: totp(f.totp.secret) },
  });
  state.users[email] = { secret: f.totp.secret };
}
// Contato do portal do fornecedor: sem papel e sem MFA, como no app (entra com código por e-mail).
await call("/auth/v1/admin/users", { body: { email: CONTATO, password, email_confirm: true } });
writeFileSync(out, JSON.stringify(state), { mode: 0o600 });
console.log(`${EMAILS.length} usuários sintéticos com MFA criados no Supabase local.`);
