// Unit tests for lib/demo/tour.ts (run: npm test). Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOUR_MODULOS, buildTourSteps, montarCaso, parseTourState, resultado } from "../lib/demo/tour.ts";

const linha = {
  id: "v1",
  vendor_decisions: [
    { id: "velha", assessment_id: "a0", status: "substituida", computed_verdict: "aprovado", final_score: 90, is_exception: false, decided_at: "2026-12-23T10:00:00Z", exception_valid_until: null },
    { id: "d1", assessment_id: "a1", status: "vigente", computed_verdict: "vetado", final_score: 36, is_exception: true, decided_at: "2026-12-22T10:00:00Z", exception_valid_until: "2027-06-20", assessments: { answer_reviews: [{ verdict: "comprova" }, { verdict: "contradiz" }] } },
  ],
  vendor_risks: [
    { id: "r-aberto", status: "aberto", residual_score: 20 },
    { id: "r1", status: "aceito", residual_score: 3 },
    { id: "r2", status: "aceito", residual_score: 12 },
  ],
  processing_activity_vendors: [{ activity_id: "p0", ended_at: "2026-01-01" }, { activity_id: "p1", ended_at: null }],
};
const caso = montarCaso(linha);

test("escolhe a decisão vigente, o risco aceito mais alto e a operação ativa", () => {
  assert.deepEqual(caso, { vendorId: "v1", assessmentId: "a1", decisionId: "d1", riskId: "r2", ropaId: "p1", nota: 36, vetado: true, contradiz: true, mesesExcecao: 6 });
  assert.equal(montarCaso(null), null);
});

test("seis paradas, na ordem aprovada, passando pelos quatro módulos", () => {
  const s = buildTourSteps(caso);
  assert.deepEqual(s.map((x) => x.path), [
    "/painel/fornecedores/v1",
    "/painel/avaliacoes/a1",
    "/painel/fornecedores/v1/decisoes/d1",
    "/painel/privacidade/ropa/p1",
    "/painel/riscos/r2",
    "/painel/indicadores",
  ]);
  assert.deepEqual([...new Set(s.map((x) => x.modulo))], [...TOUR_MODULOS]);
  for (const x of s) {
    assert.ok(!/[#?]/.test(x.path), x.id);
    assert.ok(x.body.split(/\s+/).length <= 30, `${x.id}: texto com mais de 30 palavras`);
  }
  assert.match(s[2].body, /Nota 36 de 100.*6 meses/);
});

test("sem os dados da demo, cada parada abre a lista do módulo e não inventa a exceção", () => {
  const s = buildTourSteps(null);
  assert.deepEqual(s.map((x) => x.path), ["/painel/fornecedores", "/painel/avaliacoes", "/painel/decisoes", "/painel/privacidade/ropa", "/painel/riscos", "/painel/indicadores"]);
  assert.doesNotMatch(s[2].body, /exceção/);
});

test("avaliação sem contradição não conta a história da prova que desmente", () => {
  const comum = { ...linha, vendor_decisions: [{ ...linha.vendor_decisions[1], computed_verdict: "condicional_a", final_score: 79, is_exception: false, exception_valid_until: null, assessments: [{ answer_reviews: [{ verdict: "comprova" }] }] }] };
  const s = buildTourSteps(montarCaso(comum));
  assert.equal(s[1].path, "/painel/avaliacoes/a1");
  assert.doesNotMatch(s[1].title + s[1].body, /prova diz não|Épsilon respondeu/);
  assert.doesNotMatch(s[2].body, /exceção/);
  for (const x of s) assert.ok(x.body.split(/\s+/).length <= 30, x.id);
});

test("o fim compara o palpite com o cálculo e o comitê", () => {
  assert.equal(resultado(caso, "aprovaria").titulo, "O cálculo discordou de você");
  const r = resultado(caso, "nao_aprovaria");
  assert.equal(r.titulo, "O cálculo concordou com você");
  assert.deepEqual(r.linhas.map((l) => l.valor), ["Não aprovaria", "Vetado, nota 36", "Exceção de 6 meses"]);
  assert.equal(resultado(caso, undefined).linhas.length, 2);
  assert.deepEqual(resultado(null, undefined), { titulo: "Você viu o caso inteiro", linhas: [] });
});

test("saved state is validated", () => {
  assert.equal(parseTourState(null, 6), null);
  assert.equal(parseTourState("{bad", 6), null);
  assert.equal(parseTourState('{"status":"active","step":9}', 6), null);
  assert.equal(parseTourState('{"status":"active","step":-1}', 6), null);
  assert.deepEqual(parseTourState('{"status":"active","step":2,"palpite":"aprovaria"}', 6), { status: "active", step: 2, palpite: "aprovaria" });
  assert.deepEqual(parseTourState('{"status":"done","step":3,"palpite":"<b>"}', 6), { status: "done", step: 0 });
});
