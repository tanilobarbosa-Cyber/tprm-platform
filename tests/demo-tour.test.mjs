// Unit tests for lib/demo/tour.ts (run: npm test). Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTourSteps, parseTourState } from "../lib/demo/tour.ts";

test("tour has 5 steps in the approved order", () => {
  const s = buildTourSteps({ xi: "x1", offboarding: "o1" });
  assert.deepEqual(s.map((x) => x.id), ["visao-geral", "fornecedor-critico", "registro-riscos", "risco-encerrado", "indicadores"]);
  assert.equal(s[1].path, "/painel/fornecedores/x1");
  assert.equal(s[3].href, "/painel/fornecedores/o1#riscos");
  assert.equal(s[3].path, "/painel/fornecedores/o1");
  for (const x of s) assert.ok(!x.path.includes("#") && !x.path.includes("?"), x.id);
});

test("missing demo vendors fall back to the vendor list and say so", () => {
  const s = buildTourSteps({ xi: null, offboarding: null });
  assert.equal(s[1].href, "/painel/fornecedores");
  assert.match(s[1].body, /não encontrado/);
  assert.match(s[3].body, /não encontrado/);
});

test("saved state is validated", () => {
  assert.equal(parseTourState(null, 5), null);
  assert.equal(parseTourState("{bad", 5), null);
  assert.equal(parseTourState('{"status":"active","step":9}', 5), null);
  assert.equal(parseTourState('{"status":"active","step":-1}', 5), null);
  assert.deepEqual(parseTourState('{"status":"active","step":2}', 5), { status: "active", step: 2 });
  assert.deepEqual(parseTourState('{"status":"done","step":3}', 5), { status: "done", step: 0 });
});
