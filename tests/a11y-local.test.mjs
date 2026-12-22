// UX-0b: o modo "Supabase local" do teste de acessibilidade não pode abrir brecha
// na homologação ou na produção, e o TOTP do teste segue a RFC 6238.
import { test } from "node:test";
import assert from "node:assert/strict";
import { supabaseEnv } from "../lib/supabase/env.ts";
import { totp } from "../scripts/a11y/totp.mjs";

function withEnv(vars, fn) {
  const keys = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_TPRM_LOCAL_SUPABASE", "VERCEL"];
  const old = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, vars);
  try {
    return fn();
  } finally {
    for (const k of keys) (old[k] === undefined ? delete process.env[k] : (process.env[k] = old[k]));
  }
}
const KEY = "sb_publishable_teste";

test("Supabase local só vale com a marca, fora da Vercel e em 127.0.0.1", () => {
  const local = { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY };
  assert.throws(() => withEnv(local, supabaseEnv), /must be exactly/);
  assert.equal(withEnv({ ...local, NEXT_PUBLIC_TPRM_LOCAL_SUPABASE: "1" }, supabaseEnv).url, "http://127.0.0.1:54321");
  assert.throws(() => withEnv({ ...local, NEXT_PUBLIC_TPRM_LOCAL_SUPABASE: "1", VERCEL: "1" }, supabaseEnv), /must be exactly/);
  assert.throws(
    () => withEnv({ NEXT_PUBLIC_SUPABASE_URL: "http://evil.example.com:54321", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY, NEXT_PUBLIC_TPRM_LOCAL_SUPABASE: "1" }, supabaseEnv),
    /must be exactly/,
  );
  assert.equal(
    withEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY }, supabaseEnv).url,
    "https://abc.supabase.co",
  );
});

test("TOTP do teste confere com o vetor da RFC 6238 (SHA-1)", () => {
  // Segredo ASCII "12345678901234567890" em base32; T=59 s dá 94287082 (8 dígitos) -> 287082.
  assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59_000), "287082");
  assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1_111_111_109_000), "081804");
});
