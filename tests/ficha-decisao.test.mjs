// Unit tests for lib/vendors/decision-sheet.ts (motivo do veto e fim da validade). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fimDaValidade, motivoDoVeto } from "../lib/vendors/decision-sheet.ts";

const config = { verdicts: { condicional_a: { label: "Aprovação condicional A", min: 51 } } };
const dominio = { criptografia: "Criptografia" };

test("motivo do veto: bloqueio, depois piso de domínio, depois faixa da nota", () => {
  const piso = [{ domain: "criptografia", score: 0, effect: "veta" }];
  assert.match(motivoDoVeto({ computed_verdict: "vetado", blockers: [{ code: "TP-IAM-01" }], domain_floors: piso, config }, 80, dominio), /bloqueio.*TP-IAM-01/);
  assert.match(motivoDoVeto({ computed_verdict: "vetado", domain_floors: piso, config }, 80, dominio), /Criptografia, 0/);
  assert.equal(motivoDoVeto({ computed_verdict: "vetado", domain_floors: [{ ...piso[0], effect: "condicional_a" }], config }, 33, dominio), "nota 33, abaixo de 51, o mínimo para aprovar com condições");
});

test("motivo do veto: sem veto ou sem a faixa na foto, não inventa", () => {
  assert.equal(motivoDoVeto({ computed_verdict: "condicional_a", config }, 33, dominio), null);
  assert.equal(motivoDoVeto({ computed_verdict: "vetado" }, 33, dominio), null);
});

test("vale até: fim da exceção só quando as datas são a mesma", () => {
  assert.equal(fimDaValidade({ valid_until: "2027-06-22", exception_valid_until: "2027-06-22" }), "fim da exceção");
  assert.equal(fimDaValidade({ valid_until: "2027-06-22", exception_valid_until: "2027-12-22" }), "próxima reavaliação");
  assert.equal(fimDaValidade({ valid_until: "2028-12-24", exception_valid_until: null }), "próxima reavaliação");
});

test("101: a causa gravada diz o que acontece na data", () => {
  const d = { valid_until: "2027-03-10", exception_valid_until: null };
  assert.equal(fimDaValidade({ ...d, validity_basis: "plano" }), "último prazo do plano");
  assert.equal(fimDaValidade({ ...d, validity_basis: "aceite" }), "primeiro aceite de risco a vencer");
  assert.equal(fimDaValidade({ ...d, validity_basis: null }), "próxima reavaliação");
});
