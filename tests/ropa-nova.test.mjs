import { test } from "node:test";
import assert from "node:assert/strict";
import { avisosNova, basesPermitidas } from "../lib/privacy/ropa-nova.ts";

const TODAS = ["consentimento", "obrigacao_legal", "execucao_contrato", "legitimo_interesse", "protecao_credito", "prevencao_fraude"];

test("sem dado sensível: some só a prevenção à fraude do art. 11", () => {
  assert.deepEqual(basesPermitidas(TODAS, ["contato"]), ["consentimento", "obrigacao_legal", "execucao_contrato", "legitimo_interesse", "protecao_credito"]);
});

test("com dado sensível: somem contrato, legítimo interesse e crédito", () => {
  assert.deepEqual(basesPermitidas(TODAS, ["contato", "saude"]), ["consentimento", "obrigacao_legal", "prevencao_fraude"]);
});

test("avisos: nada sem sensível nem criança; RIPD com qualquer um dos dois", () => {
  assert.deepEqual(avisosNova(["clientes"], ["contato"]), []);
  assert.deepEqual(avisosNova(["criancas"], ["contato"]).map((a) => a.titulo), ["Tem criança ou adolescente", "Pode pedir RIPD"]);
  assert.deepEqual(avisosNova(["colaboradores"], ["saude"]).map((a) => a.titulo), ["Tem dado sensível", "Pode pedir RIPD"]);
});
