// UX-17h2: ficha, destino de cada linha e evolução no detalhe do indicador (página 31).
import test from "node:test";
import assert from "node:assert/strict";
import { INDICATOR_GROUPS } from "../lib/indicators/catalog.ts";
import * as d from "../lib/indicators/detalhe.ts";
import { montarNucleo, tituloLista } from "../lib/indicators/tela.ts";

const codes = INDICATOR_GROUPS.flatMap((g) => g.blocks.flatMap((b) => [...b.codes]));

test("todo indicador tem ficha, sem termo técnico", () => {
  assert.deepEqual(codes.filter((c) => !d.FICHA[c]), []);
  for (const f of Object.values(d.FICHA)) assert.doesNotMatch(Object.values(f).join(" "), /sentinela|vínculo|_|\bSQL\b/i);
});

test("situação em palavras", () => {
  assert.equal(d.situacao("Categoria seguranca: residual 15 acima do apetite 9"), "Segurança: nota 15 para um limite de 9");
  assert.equal(d.situacao("Residual 16 acima do apetite 6"), "Nota 16 para um limite de 6");
  assert.equal(d.situacao("Severidade critico; venceu há 1 dias"), "Severidade crítica; venceu há 1 dia");
  assert.equal(d.situacao("Severidade alto; venceu há 11 dias"), "Severidade alta; venceu há 11 dias");
  assert.equal(d.situacao("Sem gestor; 1 operação(ões), 11 fornecedor(es)"), "Sem gestor; 1 operação, 11 fornecedores");
  assert.equal(d.situacao("Sem dono"), "Sem dono");
  assert.equal(d.situacao(null), "");
});

test("cada linha leva para resolver, e na dúvida não leva a lugar nenhum", () => {
  const riscos = [{ id: "aaaaaaaa-1" }, { id: "bbbbbbbb-1" }, { id: "bbbbbbbb-2" }];
  assert.equal(d.destino("RISK-03", { item_ref: "aaaaaaaa", item_name: "x" }, { riscos }).href, "/painel/riscos/aaaaaaaa-1");
  assert.equal(d.destino("RISK-03", { item_ref: "bbbbbbbb", item_name: "x" }, { riscos }), null, "começo de id repetido");
  assert.equal(d.destino("RISK-03", { item_ref: "cccccccc", item_name: "x" }, { riscos }), null, "fora do que a pessoa lê");
  const fornecedores = [{ id: "v1", name: "Alfa" }, { id: "v2", name: "Alfa Cloud" }];
  assert.equal(d.destino("TPRM-01", { item_ref: null, item_name: "Alfa" }, { fornecedores }).href, "/painel/fornecedores/v1");
  assert.equal(d.destino("TPRM-06", { item_ref: "C1", item_name: "Alfa Cloud: sem backup" }, { fornecedores }).href, "/painel/fornecedores/v2#plano");
  assert.equal(d.destino("PRIV-02", { item_ref: "ROPA-001", item_name: "x" }, { operacoes: [{ id: "o1", code: "ROPA-001" }] }).href, "/painel/privacidade/ropa/o1");
  assert.equal(d.destino("RISK-02", { item_ref: "a1", item_name: "x" }, { acoes: [{ id: "a1x", risk_id: null, vendor_id: "v1" }] }).href, "/painel/fornecedores/v1#plano");
  for (const c of codes.filter((c) => c !== "RISK-07")) assert.ok(d.fonteDe(c) || d.destino(c, { item_ref: null, item_name: "" }, {}), `${c} sem destino`);
  assert.equal(d.refVisivel("aaaaaaaa"), null);
  assert.equal(d.refVisivel("ROPA-001"), "ROPA-001");
});

const foto = (ref_date, value, denominator = null) => ({ code: "X", ref_date, value, denominator });

test("evolução por dia, com o número de hoje na última barra", () => {
  const e = d.evolucao("contagem", [foto("2026-12-09", 11), foto("2026-12-22", 9), foto("2026-12-23", 9)], { value: 8, denominator: null, ref_date: "2026-12-23" });
  assert.equal(e.por, "dia");
  assert.deepEqual(e.barras.map((b) => [b.rotulo, b.valor]), [["9/12", 11], ["22/12", 9], ["23/12", 8]]);
  assert.equal(d.fraseAntes("contagem", e), "Eram 11 em 9/12.");
  assert.equal(d.evolucao("contagem", Array.from({ length: 30 }, (_, i) => foto(`2026-11-${String(i + 1).padStart(2, "0")}`, i))).barras.length, d.DIAS_NO_GRAFICO);
});

test("evolução por mês a partir de 60 dias, com a última medida de cada mês", () => {
  const e = d.evolucao("percentual", [foto("2026-10-01", 1, 4), foto("2026-10-31", 2, 4), foto("2026-11-30", 3, 4), foto("2026-12-23", 4, 4)]);
  assert.equal(e.por, "mes");
  assert.deepEqual(e.barras.map((b) => [b.rotulo, b.valor]), [["out", 50], ["nov", 75], ["dez", 100]]);
  assert.equal(d.fraseAntes("percentual", e), "Era 50% em 31/10.");
});

test("sem medida não inventa", () => {
  assert.deepEqual(d.evolucao("percentual", [foto("2026-12-22", 0, 0), foto("2026-12-23", null)]).barras, []);
  assert.equal(d.fraseAntes("contagem", d.evolucao("contagem", [foto("2026-12-23", 3)])), "");
});

test("título da lista", () => {
  assert.equal(tituloLista("RISK-03", 8), "Os 8 riscos");
  assert.equal(tituloLista("PRIV-02", 1), "A operação");
  assert.equal(tituloLista("RISK-03", 0), "A lista");
});

test("empate na maior nota mostra o risco que mais passa do limite", () => {
  const r = (id, appetite) => ({ id, title: id, category: "seguranca", vendor_id: null, residual_score: 15, status: "aberto", appetite, above_appetite: true });
  assert.equal(montarNucleo([r("limite12", 12), r("limite9", 9)], new Set(), {}, {}).maisAlto.id, "limite9");
});

test("dias com número quebrado saem em português (achado do teste de tela da UX-17h2)", () => {
  assert.equal(d.situacao("0.0 dias"), "Menos de 1 dia");
  assert.equal(d.situacao("1.0 dias"), "1 dia");
  assert.equal(d.situacao("12.0 dias"), "12 dias");
  assert.equal(d.situacao("3.5 dias"), "3,5 dias");
});

test("a linha da meta nunca passa pelo número da barra", () => {
  assert.equal(d.lugarDoNumero(85, 95, 100, true).dentro, true);
  assert.deepEqual(d.lugarDoNumero(100, 95, 100, true), { dentro: true, base: 4 });
  for (const topo of [95, 100]) for (let valor = 0; valor <= topo; valor++) for (const meta of [null, 5, 20, 50, 95]) for (const cabe of [true, false]) {
    const { base } = d.lugarDoNumero(valor, meta, topo, cabe);
    const linha = meta === null ? -100 : (d.ALTURA_GRAFICO * meta) / topo;
    assert.ok(linha <= base - 4 || linha >= base + 28, `valor ${valor}, meta ${meta}, topo ${topo}`);
  }
});

test("110: medidas da conta antiga saem da evolução, e os dias sem medida são contados", () => {
  const f = (ref_date, formula_version, value = 1) => ({ code: "RISK-02", ref_date, value, denominator: 2, formula_version });
  const snaps = [f("2026-12-28", 1), f("2027-01-02", 2), f("2027-01-01", 2)];
  assert.deepEqual(d.mesmaConta(snaps, 2, "2027-01-02"), { snaps: snaps.slice(1), desde: "2027-01-01" });
  assert.deepEqual(d.mesmaConta(snaps.slice(1), 2, "2027-01-02").desde, null);
  assert.deepEqual(d.mesmaConta([f("2026-12-28", 1)], 2, "2026-12-31"), { snaps: [], desde: "2026-12-31" });
  const evo = d.evolucao("percentual", [f("2026-12-24", 2), f("2026-12-25", 2), f("2026-12-31", 2)]);
  assert.equal(d.diasSemMedida(evo), 5);
  assert.equal(d.diasSemMedida({ por: "mes", barras: evo.barras }), 0);
});
