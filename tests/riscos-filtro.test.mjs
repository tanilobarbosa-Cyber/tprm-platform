// Busca, filtros e número do Registro de riscos (itens 39, 92 e 105). Só dados sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ancoraRisco, areaDoRisco, filtrarRiscos, filtroDaUrl, filtroNaUrl, numeroRisco, temFiltro } from "../lib/riscos/filtro.ts";
import { padraoSemAcento, semAcento } from "../lib/texto.ts";
import { aplicarFiltros } from "../lib/vendors/lista.ts";

const A = "00000000-0000-0000-0000-0000000000a1";
const B = "00000000-0000-0000-0000-0000000000b1";
const u1 = "00000000-0000-0000-0000-000000000001";
const u2 = "00000000-0000-0000-0000-000000000002";
const r = (code, o = {}) => ({ code, title: "Senha fraca", category: "seguranca", vendor_name: "Épsilon Ação", source_ref: null, vendor_area_id: A, risk_owner_id: u1, ...o });
const lista = [
  r("RISCO-001"),
  r("RISCO-012", { title: "Retenção sem prazo", category: "privacidade", vendor_name: null, source_ref: "RIPD-002", vendor_area_id: null, risk_owner_id: u2 }),
  r("RISCO-112", { vendor_name: "Beta", risk_owner_id: null, vendor_area_id: null }),
];
const areas = new Map([[u1, A], [u2, B]]);
const assuntos = ["seguranca", "privacidade"];
const acha = (sp) => filtrarRiscos(lista, filtroDaUrl(sp, assuntos), areas).map((x) => x.code);

test("busca sem acento em título, fornecedor e referência", () => {
  assert.deepEqual(acha({ q: "epsilon acao" }), ["RISCO-001"]);
  assert.deepEqual(acha({ q: "RETENCAO" }), ["RISCO-012"]);
  assert.deepEqual(acha({ q: "ripd-002" }), ["RISCO-012"]);
});

test("busca pelo número acha só aquele risco", () => {
  for (const q of ["RISCO-012", "risco-12", "risco 12", "#12"]) assert.deepEqual(acha({ q }), ["RISCO-012"], q);
  assert.equal(numeroRisco("RISCO-012"), "12");
  assert.equal(numeroRisco("RISCO-1000"), "1000");
  assert.equal(ancoraRisco("RISCO-012"), "risco-012");
});

test("dono, assunto e área; sem fornecedor vale a área do dono", () => {
  assert.deepEqual(acha({ dono: u2 }), ["RISCO-012"]);
  assert.deepEqual(acha({ dono: "sem" }), ["RISCO-112"]);
  assert.deepEqual(acha({ assunto: "seguranca" }), ["RISCO-001", "RISCO-112"]);
  assert.deepEqual(acha({ area: B }), ["RISCO-012"]);
  assert.deepEqual(acha({ area: "sem" }), ["RISCO-112"]);
  assert.equal(areaDoRisco(lista[0], areas), A);
});

test("valor desconhecido no endereço é ignorado, e o link leva os filtros", () => {
  const f = filtroDaUrl({ dono: "x", area: "' or 1", assunto: "nada" }, assuntos);
  assert.ok(!temFiltro(f));
  assert.equal(filtroNaUrl(f), "");
  assert.equal(filtroNaUrl(filtroDaUrl({ q: "a b", dono: "sem" }, assuntos), { aba: "acao" }), "?aba=acao&q=a+b&dono=sem");
});

test("busca de fornecedor: a expressão aceita acento e escapa o resto", () => {
  assert.match("Épsilon Ação", new RegExp(padraoSemAcento("epsilon acao"), "i"));
  assert.match("Epsilon", new RegExp(padraoSemAcento("ÉPSILON"), "i"));
  assert.match("Rô (Marketing)+", new RegExp(padraoSemAcento("ro (marketing)+"), "i"));
  assert.doesNotMatch("abc", new RegExp(padraoSemAcento(".*"), "i"));
  assert.equal(semAcento("ÀÇÃO"), "acao");
  const chamadas = [];
  aplicarFiltros({ filter: (...a) => chamadas.push(a) }, { q: " épsilon " }, [], "2026-12-31");
  assert.deepEqual(chamadas, [["name", "imatch", padraoSemAcento("epsilon")]]);
});
