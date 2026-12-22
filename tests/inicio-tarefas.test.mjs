// Unit tests for lib/inicio/tarefas.ts (UX-6, Início por papel). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { diasEntre, prazoTexto, ordenar, resumo, desde, vencida } from "../lib/inicio/tarefas.ts";

const t = (key, prazo, titulo = key) => ({ key, titulo, detalhe: "", modulo: "vendors", prazo, acao: "Abrir", href: "/painel" });

test("diasEntre conta dias do calendário, sem fuso", () => {
  assert.equal(diasEntre("2026-12-22", "2026-12-25"), 3);
  assert.equal(diasEntre("2026-12-31", "2027-01-01"), 1);
  assert.equal(diasEntre("2026-12-22", "2026-12-19"), -3);
});

test("prazoTexto segue o desenho (p. 3)", () => {
  const hoje = "2026-12-22";
  assert.equal(prazoTexto("2026-12-19", hoje), "Venceu há 3 dias");
  assert.equal(prazoTexto("2026-12-21", hoje), "Venceu ontem");
  assert.equal(prazoTexto("2026-12-22", hoje), "Hoje");
  assert.equal(prazoTexto("2026-12-23", hoje), "Amanhã");
  assert.equal(prazoTexto("2026-12-27", hoje), "Em 5 dias");
  assert.equal(prazoTexto(null, hoje), "Sem prazo");
});

test("ordenar: vencidas primeiro, sem prazo no fim", () => {
  const out = ordenar([t("c", null), t("b", "2026-12-30"), t("a", "2026-12-01"), t("d", "2026-12-30", "Avaliar")]);
  assert.deepEqual(out.map((x) => x.key), ["a", "d", "b", "c"]);
});

test("resumo do topo", () => {
  const hoje = "2026-12-22";
  assert.equal(resumo([], hoje), "Nenhuma tarefa com você agora.");
  assert.equal(resumo([t("a", "2026-12-30")], hoje), "Você tem 1 tarefa.");
  assert.equal(resumo([t("a", "2026-12-01"), t("b", null), t("c", "2026-12-23"), t("d", "2026-12-24"), t("e", null)], hoje), "Você tem 5 tarefas. Uma está vencida.");
  assert.equal(resumo([t("a", "2026-12-01"), t("b", "2026-12-02")], hoje), "Você tem 2 tarefas. 2 estão vencidas.");
  assert.equal(vencida(t("x", "2026-12-22"), hoje), false);
});

test("desde", () => {
  assert.equal(desde("2026-12-22", "2026-12-22"), "desde hoje");
  assert.equal(desde("2026-12-21", "2026-12-22"), "desde ontem");
  assert.equal(desde("2026-12-18", "2026-12-22"), "há 4 dias");
});
