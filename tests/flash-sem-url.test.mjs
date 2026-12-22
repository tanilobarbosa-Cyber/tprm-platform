// UX-1, item 6: mensagem de erro nunca vem da URL (content spoofing, OWASP).
// A ação grava o texto com redirectWithError (lib/flash.ts) e a tela mostra com FlashError.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
const all = [...files("app"), ...files("components")].map((p) => [p, readFileSync(p, "utf8")]);

test("nenhuma ação põe texto de erro na URL", () => {
  const bad = all.filter(([, s]) => /[?&]erro=|\$\{kind\}=/.test(s)).map(([p]) => p);
  assert.deepEqual(bad, []);
});

test("nenhuma tela lê o erro da URL", () => {
  const bad = all.filter(([, s]) => /\bsp\.erro\b|one\("erro"\)|searchParams[^;\n]*erro/.test(s)).map(([p]) => p);
  assert.deepEqual(bad, []);
});
