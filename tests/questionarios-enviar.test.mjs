import { test } from "node:test";
import assert from "node:assert/strict";
import { arquivoDaPergunta, prazoSugerido, quemResponde, somarDias } from "../lib/questionarios/enviar.ts";

test("prazo sugerido pelo tier, no fuso de Brasília", () => {
  const hoje = new Date("2026-12-23T15:00:00Z"); // 12h em Brasília
  assert.deepEqual(prazoSugerido(1, hoje), { dias: 15, data: "2027-01-07" });
  assert.deepEqual(prazoSugerido(2, hoje), { dias: 20, data: "2027-01-12" });
  assert.deepEqual(prazoSugerido(3, hoje), { dias: 30, data: "2027-01-22" });
  assert.equal(prazoSugerido(null, hoje).dias, 30);
  // 23h30 de 31/12 em Brasília já é 01/01 em UTC: conta a partir de 31/12.
  assert.equal(somarDias(new Date("2027-01-01T02:30:00Z"), 1), "2027-01-01");
});

test("coluna Arquivo", () => {
  assert.equal(arquivoDaPergunta({ evidence_hint: "política", mandatory_effect: "eliminatorio" }), "Obrigatória");
  assert.equal(arquivoDaPergunta({ evidence_hint: "política", mandatory_effect: null }), "Pede");
  assert.equal(arquivoDaPergunta({ evidence_hint: null, mandatory_effect: null }), "Não pede");
});

test("quem responde: contato cadastrado ou outra pessoa", () => {
  const c = [{ id: "c1", name: "Contato Beta", email: "Seguranca.Beta@example.com" }];
  assert.deepEqual(quemResponde("c1", c, "", ""), { ok: true, nome: "Contato Beta", email: "seguranca.beta@example.com" });
  assert.equal(quemResponde("c9", c, "", "").ok, false);
  assert.deepEqual(quemResponde("outra", c, " Ana ", "ANA@example.com "), { ok: true, nome: "Ana", email: "ana@example.com" });
  assert.equal(quemResponde("outra", c, "A", "ana@example.com").ok, false);
  assert.equal(quemResponde("outra", c, "Ana", "ana@").ok, false);
});
