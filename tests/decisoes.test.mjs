// Unit tests for lib/vendors/decisoes.ts (UX-8, tela Decisões). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agrupar, comQuem, haQuanto, podeAprovar, prazoVencimento, venceEm } from "../lib/vendors/decisoes.ts";

const d = (id, extra = {}) => ({
  id,
  vendor_id: "v-" + id,
  vendor_name: "Fornecedor " + id,
  is_critical: false,
  tier: 2,
  assessment_id: "a-" + id,
  status: "vigente",
  verdict: "aprovado",
  computed_verdict: "aprovado",
  is_exception: false,
  decided_by: "analista",
  decided_at: "2026-12-01T15:00:00Z",
  valid_until: "2028-12-01",
  exception_valid_until: null,
  ...extra,
});

test("quem aprova: CISO ou comitê, comitê se crítico, nunca quem pediu", () => {
  const p = d("p", { status: "pendente" });
  assert.equal(podeAprovar(p, "ciso", "eu"), true);
  assert.equal(podeAprovar(p, "committee", "eu"), true);
  assert.equal(podeAprovar(p, "analyst", "eu"), false);
  assert.equal(podeAprovar({ ...p, is_critical: true }, "ciso", "eu"), false);
  assert.equal(podeAprovar({ ...p, is_critical: true }, "committee", "eu"), true);
  assert.equal(podeAprovar({ ...p, decided_by: "eu" }, "committee", "eu"), false);
  assert.equal(podeAprovar({ ...p, status: "vigente" }, "committee", "eu"), false);
  assert.equal(comQuem({ ...p, is_critical: true }, "eu"), "Com o comitê");
  assert.equal(comQuem({ ...p, decided_by: "eu" }, "eu"), "Você pediu; com o CISO ou o comitê");
});

test("grupos: esperando, com outros, vigentes, vencem em 60 dias, histórico", () => {
  const linhas = [
    d("p1", { status: "pendente", decided_at: "2026-12-20T10:00:00Z" }),
    d("p2", { status: "pendente", is_critical: true, decided_at: "2026-12-19T10:00:00Z" }),
    d("v1", { valid_until: "2027-01-30" }),
    d("v2", { valid_until: "2028-12-01", exception_valid_until: "2027-02-10", is_exception: true }),
    d("v3", { valid_until: "2028-12-01" }),
    d("h1", { status: "substituida" }),
    d("h2", { status: "recusada", decided_at: "2026-12-10T10:00:00Z" }),
  ];
  const ciso = agrupar(linhas, "ciso", "eu", "2026-12-22");
  assert.deepEqual(ciso.esperando.map((x) => x.id), ["p1"]);
  assert.deepEqual(ciso.comOutros.map((x) => x.id), ["p2"]);
  assert.deepEqual(ciso.vigentes.map((x) => x.id), ["v1", "v2", "v3"]);
  assert.deepEqual(ciso.vencem.map((x) => x.id), ["v1", "v2"]);
  assert.deepEqual(ciso.historico.map((x) => x.id), ["h2", "h1"]);
  const analista = agrupar(linhas, "analyst", "eu", "2026-12-22");
  assert.deepEqual(analista.esperando.map((x) => x.id), ["p2", "p1"]);
  assert.equal(analista.comOutros.length, 0);
});

test("validade que vale é a menor; textos de tempo", () => {
  assert.equal(venceEm({ valid_until: "2028-12-01", exception_valid_until: "2027-06-20" }), "2027-06-20");
  assert.equal(venceEm({ valid_until: null, exception_valid_until: null }), null);
  assert.equal(haQuanto("2026-12-22", "2026-12-22"), "Desde hoje");
  assert.equal(haQuanto("2026-12-21", "2026-12-22"), "Desde ontem");
  assert.equal(haQuanto("2026-12-19", "2026-12-22"), "Há 3 dias");
  assert.equal(prazoVencimento("2026-12-22", "2026-12-22"), "Vence hoje");
  assert.equal(prazoVencimento("2026-12-23", "2026-12-22"), "Vence amanhã");
  assert.equal(prazoVencimento("2027-01-21", "2026-12-22"), "Vence em 30 dias");
  assert.equal(prazoVencimento("2026-12-20", "2026-12-22"), "Venceu há 2 dias");
});

test("marca de crítico tirada depois do pedido: continua com o comitê (R3, item 57)", () => {
  const p = d("p", { status: "pendente", approval_reasons: ["veredito", "critico"] });
  assert.equal(podeAprovar(p, "ciso", "eu"), false);
  assert.equal(podeAprovar(p, "committee", "eu"), true);
  assert.equal(comQuem(p, "eu"), "Com o comitê");
});
