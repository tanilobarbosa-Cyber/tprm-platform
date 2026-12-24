// UX-17h1: textos e núcleo de Riscos da tela de Indicadores (página 30).
import test from "node:test";
import assert from "node:assert/strict";
import { INDICATOR_GROUPS } from "../lib/indicators/catalog.ts";
import * as t from "../lib/indicators/tela.ts";

const risco = (id, category, residual_score, appetite, extra = {}) => ({
  id, title: id, category, vendor_id: "v", residual_score, status: "aberto", appetite, above_appetite: residual_score > appetite, ...extra,
});
const ASSUNTOS = { seguranca: "Segurança", privacidade: "Privacidade" };

test("todo indicador do catálogo tem nome de tela, sem código nem termo técnico", () => {
  const codes = INDICATOR_GROUPS.flatMap((g) => g.blocks.flatMap((b) => [...b.codes]));
  assert.deepEqual(codes.filter((c) => !t.NOME_TELA[c]), []);
  assert.equal(Object.keys(t.NOME_TELA).length, codes.length);
  for (const n of Object.values(t.NOME_TELA)) assert.doesNotMatch(n, /Sentinela|mediana|[A-Z]{4}-\d/);
});

test("meta em palavras", () => {
  assert.equal(t.metaCurta({ unit: "contagem", direction: "max", target: 0 }), "Meta: 0");
  assert.equal(t.metaCurta({ unit: "percentual", direction: "max", target: 10 }), "Meta: até 10%");
  assert.equal(t.metaCurta({ unit: "percentual", direction: "min", target: 90 }), "Meta: 90% ou mais");
  assert.equal(t.metaCurta({ unit: "percentual", direction: "min", target: 100 }), "Meta: 100%");
  assert.equal(t.metaCurta({ unit: "dias", direction: "max", target: 15 }), "Meta: até 15 dias");
  assert.equal(t.metaCurta({ unit: "contagem", direction: "info", target: null }), "Só acompanhamento, sem meta");
});

test("link e resumo dizem o que a lista tem", () => {
  assert.equal(t.textoLink("RISK-03", 8), "Ver os 8 riscos");
  assert.equal(t.textoLink("PRIV-02", 5), "Ver as 5 operações");
  assert.equal(t.textoLink("TPRM-01", 1), "Ver o fornecedor");
  assert.equal(t.textoLink("RISK-10", 2), "Ver as 2 áreas");
  assert.equal(t.textoLink("RISK-03", null), "Ver o indicador");
  assert.equal(t.resumoItens(["A", "B", "C", "D"]), "A, B e mais 2.");
  assert.equal(t.resumoItens(["A", "A"]), "A.");
  assert.equal(t.resumoItens(["Xi Data Center S.A."]), "Xi Data Center S.A.");
  assert.equal(t.resumoItens(["A", "Beta S.A."]), "A e Beta S.A.");
  assert.equal(t.resumoItens([]), "");
});

test("núcleo: mesma regra do RISK-03 (aberto, acima do apetite, sem aceite válido)", () => {
  const n = t.montarNucleo(
    [
      risco("a", "privacidade", 16, 6),
      risco("b", "privacidade", 8, 6, { vendor_id: null, status: "em_tratamento" }),
      risco("c", "seguranca", 12, 9),
      risco("aceito-valendo", "seguranca", 20, 9),
      risco("status-aceito", "seguranca", 20, 9, { status: "aceito" }),
      risco("encerrado", "seguranca", 20, 9, { status: "encerrado" }),
      risco("dentro", "seguranca", 9, 9),
    ],
    new Set(["aceito-valendo"]), ASSUNTOS, { seguranca: 9, privacidade: 6 },
  );
  assert.equal(n.abertos, 5);
  assert.equal(n.acima, 3);
  assert.equal(n.privacidade, 2);
  assert.equal(n.terceiros, 2); // "a" conta nos dois módulos: não somam o total
  assert.deepEqual(n.porAssunto.map((x) => [x.id, x.n, x.limite]), [["privacidade", 2, 6], ["seguranca", 1, 9]]);
  assert.deepEqual(n.maisAlto, { id: "a", title: "a", residual: 16, limite: 6 });
  assert.equal(t.nucleoConfere(n, 3), true);
  assert.equal(t.nucleoConfere(n, 4), false);
  assert.equal(t.nucleoConfere(n, null), false);
});

test("frase do núcleo no singular, no plural e no zero", () => {
  const f = (...a) => Object.values(t.fraseNucleo(...a)).join(" ");
  assert.equal(f(4, 8, "privacidade"), "4 dos 8 riscos acima do apetite são de Privacidade");
  assert.equal(f(1, 8, "privacidade"), "1 dos 8 riscos acima do apetite é de Privacidade");
  assert.equal(f(8, 8, "tprm"), "Os 8 riscos acima do apetite vêm de fornecedores");
  assert.equal(f(1, 1, "tprm"), "O único risco acima do apetite vem de um fornecedor");
  assert.equal(f(0, 8, "privacidade"), "Nenhum dos riscos acima do apetite é de Privacidade");
  assert.equal(f(0, 0, "tprm"), "Nenhum risco acima do apetite");
});
