// Unit tests for lib/riscos/ficha.ts (UX-11, ficha do risco). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { celulas, controlesDaFicha, historico, RESPOSTA_EXPLICADA, situacaoApetite } from "../lib/riscos/ficha.ts";

const dia = (iso) => iso.slice(0, 10).split("-").reverse().join("/");

test("matriz: 25 células de cima para baixo, com Antes, Hoje e Alvo", () => {
  const c = celulas({ likelihood: 5, impact: 4, residual_likelihood: 3, residual_impact: 4, target_likelihood: 2, target_impact: 3 });
  assert.equal(c.length, 25);
  assert.deepEqual([c[0].p, c[0].i], [5, 1]);
  assert.deepEqual(c.find((x) => x.p === 5 && x.i === 4).marcas, ["Antes"]);
  assert.deepEqual(c.find((x) => x.p === 3 && x.i === 4).marcas, ["Hoje"]);
  assert.deepEqual(c.find((x) => x.p === 2 && x.i === 3).marcas, ["Alvo"]);
  assert.equal(c.filter((x) => x.marcas.length).length, 3);
});

test("matriz: sem controle, Antes e Hoje caem na mesma célula; sem alvo, não marca", () => {
  const c = celulas({ likelihood: 4, impact: 4, residual_likelihood: 4, residual_impact: 4, target_likelihood: null, target_impact: null });
  assert.deepEqual(c.find((x) => x.p === 4 && x.i === 4).marcas, ["Antes", "Hoje"]);
  assert.equal(c.filter((x) => x.marcas.length).length, 1);
});

test("apetite: acima, dentro (igual ao limite) e sem limite", () => {
  assert.equal(situacaoApetite(12, 9), "Acima do limite");
  assert.equal(situacaoApetite(9, 9), "Dentro do limite");
  assert.equal(situacaoApetite(9, null), "Sem limite aprovado para a categoria");
});

test("quatro respostas explicadas", () => {
  assert.deepEqual(Object.keys(RESPOSTA_EXPLICADA).sort(), ["aceitar", "evitar", "transferir", "tratar"]);
});

test("histórico: mais novo primeiro, queda aprovada e aceite recusado com os nomes de status do banco", () => {
  const r = { created_at: "2026-12-01T10:00:00Z", created_by: "u1", last_reviewed_at: "2026-12-18T10:00:00Z", last_reviewed_by: "u2", last_review_note: "controle novo", closed_at: null, closed_by: null, status: "aberto" };
  const ev = historico(
    r,
    [{ status: "rejeitado", created_at: "2026-12-10T10:00:00Z", decided_at: "2026-12-11T10:00:00Z", decided_by: "u3", requested_by: "u2", valid_until: "2027-03-01", closed_at: null }],
    [{ status: "aprovada", requested_at: "2026-12-15T10:00:00Z", requested_by: "u2", decided_at: "2026-12-16T10:00:00Z", decided_by: "u3", before_residual: 16, res_likelihood: 3, res_impact: 4 }],
    dia,
  );
  assert.deepEqual(ev.map((e) => e.titulo), [
    "Revisão: controle novo",
    "Risco caiu de 16 para 12",
    "Pedida a queda do residual de 16 para 12",
    "Aceite recusado",
    "Aceite pedido até 01/03/2027",
    "Risco registrado",
  ]);
});

test("histórico: aceite vencido e risco encerrado", () => {
  const r = { created_at: "2026-12-01T10:00:00Z", created_by: null, last_reviewed_at: null, last_reviewed_by: null, last_review_note: null, closed_at: "2026-12-20T10:00:00Z", closed_by: "u1", status: "encerrado" };
  const ev = historico(r, [{ status: "vencido", created_at: "2026-12-02T10:00:00Z", decided_at: "2026-12-03T10:00:00Z", decided_by: "u3", requested_by: "u2", valid_until: "2026-12-10", closed_at: "2026-12-11T03:00:00Z" }], [], dia);
  assert.equal(ev[0].titulo, "Risco encerrado");
  assert.ok(ev.some((e) => e.titulo === "Aceite venceu"));
  assert.ok(ev.some((e) => e.titulo === "Aceite aprovado"));
});

test("controles: a frase automática some quando a revisão baixou a nota; texto escrito fica", () => {
  const auto = "Residual igual ao inerente até a correção do achado.";
  assert.equal(controlesDaFicha({ existing_controls: auto, inherent_score: 16, residual_score: 16 }), auto);
  assert.equal(controlesDaFicha({ existing_controls: auto, inherent_score: 16, residual_score: 12 }), null);
  assert.equal(controlesDaFicha({ existing_controls: "VPN com MFA", inherent_score: 16, residual_score: 12 }), "VPN com MFA");
  assert.equal(controlesDaFicha({ existing_controls: null, inherent_score: 16, residual_score: 12 }), null);
});

test("a assinatura do dono aparece enquanto falta a do comitê (item 66)", () => {
  const r = { created_at: "2026-12-01T10:00:00Z", created_by: "u1", last_reviewed_at: null, last_reviewed_by: null, last_review_note: null, closed_at: null, closed_by: null, status: "aberto" };
  const base = { created_at: "2026-12-02T10:00:00Z", decided_at: null, decided_by: null, requested_by: "u2", valid_until: "2027-01-10", closed_at: null };
  const ev = historico(r, [{ ...base, status: "pendente",
    acceptance_approvals: [{ level: "owner", approver_id: "u3", decision: "aprovado", decided_at: "2026-12-03T10:00:00Z" }],
    acceptance_opinions: { author_id: "u4", created_at: "2026-12-03T11:00:00Z" } }], [], (x) => x);
  assert.deepEqual(ev.slice(0, 2).map((e) => [e.titulo, e.quem]), [["Parecer do CISO sobre o aceite", "u4"], ["Aceite assinado pelo dono do risco", "u3"]]);
  const recusado = historico(r, [{ ...base, status: "rejeitado", decided_at: "2026-12-04T10:00:00Z", decided_by: "u5",
    acceptance_approvals: [{ level: "committee", approver_id: "u5", decision: "rejeitado", decided_at: "2026-12-04T10:00:00Z" }] }], [], (x) => x);
  assert.equal(recusado.filter((e) => e.quando === "2026-12-04T10:00:00Z").length, 1, "a recusa aparece uma vez");
});

test("item 59: o histórico mostra o motivo de cada recusa, e só da recusa", () => {
  const r = { created_at: "2026-12-01T10:00:00Z", created_by: "u1", last_reviewed_at: null, last_reviewed_by: null, last_review_note: null, closed_at: null, closed_by: null, status: "aberto" };
  const q = { requested_at: "2026-12-02T10:00:00Z", requested_by: "u2", decided_at: "2026-12-03T10:00:00Z", decided_by: "u3", before_residual: 16, res_likelihood: 2, res_impact: 4 };
  const ev = historico(
    r,
    [{ status: "rejeitado", created_at: "2026-12-04T10:00:00Z", decided_at: "2026-12-05T10:00:00Z", decided_by: "u3", requested_by: "u2", valid_until: "2027-03-01", closed_at: null, decision_note: null, acceptance_approvals: [{ level: "ciso", approver_id: "u3", decision: "rejeitado", decided_at: "2026-12-05T10:00:00Z", note: "Falta prova" }] }],
    [{ ...q, status: "recusada", decision_note: " Controle sem teste " }, { ...q, status: "aprovada", decision_note: "ok" }],
    dia,
    [{ status: "recusado", requested_at: "2026-12-06T10:00:00Z", requested_by: "u2", decided_at: "2026-12-07T10:00:00Z", decided_by: "u3", decision_note: "Prova vencida" }],
  );
  assert.deepEqual(ev.filter((e) => e.nota).map((e) => [e.titulo, e.nota]), [
    ["Encerramento recusado", "Prova vencida"],
    ["Aceite recusado", "Falta prova"],
    ["Queda de 16 para 8 recusada", "Controle sem teste"],
  ]);
});
