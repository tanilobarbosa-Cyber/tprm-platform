import { test } from "node:test";
import assert from "node:assert/strict";
import { abasDoAceite, contar, venceLogo, vigente, passaDoPrazo, esperaParecer, recusaParada } from "../lib/riscos/aceites.ts";

const hoje = "2026-12-23";
const a = (id, status, valid_until) => ({ id, status, valid_until });

test("aceite vai para a aba certa", () => {
  assert.deepEqual(abasDoAceite(a("1", "pendente", "2027-06-01"), hoje), ["espera"]);
  assert.deepEqual(abasDoAceite(a("2", "aprovado", "2027-06-01"), hoje), ["vigentes"]);
  assert.deepEqual(abasDoAceite(a("3", "aprovado", "2027-01-10"), hoje), ["vigentes", "vencem"]);
  assert.deepEqual(abasDoAceite(a("4", "aprovado", "2026-12-01"), hoje), ["historico"]);
  assert.deepEqual(abasDoAceite(a("5", "rejeitado", "2027-06-01"), hoje), ["historico"]);
  assert.equal(vigente(a("6", "aprovado", hoje), hoje), true);
  assert.equal(venceLogo(a("7", "aprovado", "2027-01-22"), hoje), true);
  assert.equal(venceLogo(a("8", "aprovado", "2027-01-23"), hoje), false);
});

test("contador de Esperando você conta só a fila da pessoa", () => {
  const lista = [a("1", "pendente", "2027-06-01"), a("2", "pendente", "2027-06-01"), a("3", "aprovado", "2027-01-10"), a("4", "vencido", "2026-11-01")];
  assert.deepEqual(contar(lista, hoje, new Set(["2"])), { espera: 1, vigentes: 1, vencem: 1, historico: 1 });
});

test("101: aceite que passa do prazo de tratamento avisa", () => {
  assert.equal(passaDoPrazo("2027-03-02", "2027-03-01"), true);
  assert.equal(passaDoPrazo("2027-03-01", "2027-03-01"), false);
  assert.equal(passaDoPrazo("", "2027-03-01"), false);
  assert.equal(passaDoPrazo("2027-03-02", null), false);
});

test("parecer do CISO: só no pedido pendente que pede parecer e ainda não tem (103)", () => {
  const a = { status: "pendente", valid_until: "2027-01-10", needs_ciso_opinion: true };
  assert.equal(esperaParecer(a, false, "2026-12-30"), true);
  assert.equal(esperaParecer(a, true, "2026-12-30"), false);
  assert.equal(esperaParecer({ ...a, needs_ciso_opinion: false }, false, "2026-12-30"), false);
  assert.equal(esperaParecer({ ...a, status: "rejeitado" }, false, "2026-12-30"), false);
  assert.equal(esperaParecer(a, false, "2027-01-11"), false);
});

test("aceite recusado fica na Início até alguém agir sobre o risco (item 73)", () => {
  const risco = { status: "aberto", last_reviewed_at: "2026-12-01T10:00:00Z", acoes: [], aceites: ["2026-12-02T10:00:00Z"] };
  const r = { decided_at: "2026-12-03T10:00:00Z", risco };
  assert.equal(recusaParada(r), true);
  assert.equal(recusaParada({ ...r, risco: { ...risco, acoes: ["2026-12-04T10:00:00Z"] } }), false);
  assert.equal(recusaParada({ ...r, risco: { ...risco, aceites: [...risco.aceites, "2026-12-04T10:00:00Z"] } }), false);
  assert.equal(recusaParada({ ...r, risco: { ...risco, last_reviewed_at: "2026-12-04T10:00:00Z" } }), false);
  assert.equal(recusaParada({ ...r, risco: { ...risco, status: "encerrado" } }), false);
});
