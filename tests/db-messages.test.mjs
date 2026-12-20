// Confere que toda mensagem de erro levantada pelas migrações da correção da lógica
// de decisão (050 em diante) aparece na tela, em vez do genérico "Não foi possível salvar".
// Lê lib/vendors/session.ts como texto (o módulo importa Next e não roda no node --test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const src = readFileSync(new URL("../lib/vendors/session.ts", import.meta.url), "utf8");
const body = src.slice(src.indexOf("export function friendlyDbError"));
const list = body.slice(body.indexOf("const ours = ["), body.indexOf("];"));
const ours = [...list.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\"/g, '"'));

const dir = new URL("../supabase/migrations/", import.meta.url);
const FIRST = "20261220000050";

test("mensagens das migrações 050+ aparecem na tela", () => {
  const missing = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql") && f >= FIRST)) {
    const sql = readFileSync(new URL(f, dir), "utf8");
    for (const m of sql.matchAll(/raise exception '((?:[^']|'')*)'/g)) {
      const msg = m[1].replace(/''/g, "'");
      if (!ours.some((p) => msg.startsWith(p))) missing.push(`${f.slice(0, 17)}: ${msg.slice(0, 70)}`);
    }
  }
  assert.deepEqual(missing, [], "adicione o prefixo em friendlyDbError (lib/vendors/session.ts)");
});

test("o parecer pendente (053) chega inteiro à tela", () => {
  assert.ok(ours.some((p) => "Faltam 2 parecer(es) de evidência".startsWith(p)));
});
