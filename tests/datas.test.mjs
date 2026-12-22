// UX-1, item 5: datas na tela no horário de Brasília, mesmo com o servidor em UTC.
// Cópia da lógica de lib/datas.ts (o node --test não lê TypeScript); o teste do padrão
// de telas garante que as telas usam essas funções.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../lib/datas.ts", import.meta.url), "utf8");
const FUSO = "America/Sao_Paulo";
const instante = (v) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : v);
const dia = (v) => instante(v).toLocaleDateString("pt-BR", { timeZone: FUSO });
const diaHora = (v) => instante(v).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });

test("lib/datas.ts usa o fuso de Brasília e lê data sem hora ao meio-dia UTC", () => {
  assert.match(src, /FUSO = "America\/Sao_Paulo"/);
  assert.match(src, /T12:00:00Z/);
});

test("registro das 22h de Brasília (01h UTC do dia seguinte) fica no dia certo", () => {
  assert.equal(dia("2026-12-23T01:00:00Z"), "22/12/2026");
  assert.equal(diaHora("2026-12-23T01:00:00Z"), "22/12/2026, 22:00");
});

test("prazo (coluna date) não volta um dia", () => {
  assert.equal(dia("2026-12-22"), "22/12/2026");
});
