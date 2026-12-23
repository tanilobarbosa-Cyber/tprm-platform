// Unit tests for lib/vendors/nota-externa.ts (UX-17e, página 16). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { frasesDaNota, linkCriarAchado, pontosDaLinha } from "../lib/vendors/nota-externa.ts";

test("linha usa escala fixa de 0 a 100 e pula nota ausente", () => {
  const p = pontosDaLinha([0, null, 100], 112, 112, 6);
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { x: 6, y: 106 });
  assert.deepEqual(p[1], { x: 106, y: 6 });
});

test("uma análise só fica no meio", () => {
  assert.deepEqual(pontosDaLinha([50], 100, 100, 0), [{ x: 50, y: 50 }]);
  assert.deepEqual(pontosDaLinha([], 100, 100), []);
});

test("frase da nota com e sem análise anterior", () => {
  assert.equal(frasesDaNota("C", 58, "21/09/2026"), "Conceito C. Eram 58 em 21/09/2026.");
  assert.equal(frasesDaNota("B", null, null), "Conceito B. Primeira análise.");
});

test("criar achado leva fornecedor, título, severidade e o que pedir", () => {
  const u = new URL(linkCriarAchado("11111111-1111-1111-1111-111111111111", "Aceita TLS 1.1", "alto", "Aceitar só TLS 1.2 e 1.3"), "http://x");
  assert.equal(u.pathname, "/painel/achados/novo");
  assert.equal(u.searchParams.get("titulo"), "Aceita TLS 1.1");
  assert.equal(u.searchParams.get("severidade"), "alto");
  assert.equal(u.searchParams.get("descricao"), "Nota externa: Aceitar só TLS 1.2 e 1.3");
});
