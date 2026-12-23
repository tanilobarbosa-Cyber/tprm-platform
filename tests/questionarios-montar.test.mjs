import { test } from "node:test";
import assert from "node:assert/strict";
import { frasesDosExtras, gruposDeNormas, passoAtual, repetidasUnidas, tempoResposta, totalGravado } from "../lib/questionarios/montar.ts";

test("etapa: começa no fornecedor; com modelo ou fornecedor vai para normas; sem norma não passa da 2", () => {
  assert.equal(passoAtual(undefined, false, false), 1);
  assert.equal(passoAtual(undefined, true, true), 2);
  assert.equal(passoAtual("4", false, true), 2);
  assert.equal(passoAtual("4", true, true), 4);
  assert.equal(passoAtual("9", true, false), 1);
});

test("tempo de resposta", () => {
  assert.equal(tempoResposta(0), "sem perguntas");
  assert.equal(tempoResposta(3), "perto de 10 minutos");
  assert.equal(tempoResposta(15), "perto de 30 minutos");
  assert.equal(tempoResposta(28), "perto de 1 hora");
  assert.equal(tempoResposta(40), "perto de 1 hora e meia");
  assert.equal(tempoResposta(60), "perto de 2 horas");
});

test("repetidas unidas e total gravado", () => {
  assert.equal(repetidasUnidas([{ refs: ["a", "b", "c"] }, { refs: ["d"] }]), 2);
  const extras = [
    { control_id: "1", code: "A", kind: "obrigatoria", in_frameworks: true },
    { control_id: "2", code: "B", kind: "obrigatoria", in_frameworks: false },
    { control_id: "3", code: "C", kind: "bloqueio", in_frameworks: false },
  ];
  assert.equal(totalGravado(28, extras), 30);
  assert.deepEqual(frasesDosExtras(extras), ["2 obrigatórias da empresa já estão incluídas.", "1 controle de bloqueio do tier entra junto."]);
  assert.deepEqual(frasesDosExtras([]), []);
});

test("normas sugeridas primeiro", () => {
  const g = gruposDeNormas([{ id: "a" }, { id: "b" }, { id: "c" }], ["c"]);
  assert.deepEqual(g.sugeridas.map((x) => x.id), ["c"]);
  assert.deepEqual(g.outras.map((x) => x.id), ["a", "b"]);
});
