// UX-17i2: "O que aconteceu por último" na Início do visitante (página 50).
import { test } from "node:test";
import assert from "node:assert/strict";
import { acontecimentos } from "../lib/inicio/visitante.ts";

test("junta as fontes, do mais novo para o mais antigo, e leva à tela certa", () => {
  const v = { name: "Beta (fictício)" };
  const l = acontecimentos({
    decisoes: [{ id: "d1", vendor_id: "v1", decided_at: "2026-12-20T10:00:00+00:00", vendors: v }],
    respostas: [{ id: "a1", submitted_at: "2026-12-21T10:00:00+00:00", vendors: [v] }],
    enviadas: [{ id: "r1", vendor_id: "v1", submitted_at: null, vendors: v }],
    validadas: [{ id: "r2", vendor_id: "v1", validated_at: "2026-12-19T10:00:00+00:00", vendors: null }],
  });
  assert.deepEqual(l.map((x) => x.texto), ["Respostas enviadas", "Decisão registrada", "Correção aprovada"]);
  assert.equal(l[1].href, "/painel/fornecedores/v1/decisoes/d1");
  assert.equal(l[0].fornecedor, "Beta (fictício)");
  assert.equal(l[2].fornecedor, "Fornecedor");
  assert.equal(acontecimentos({ decisoes: [], respostas: [], enviadas: [], validadas: [] }).length, 0);
});
