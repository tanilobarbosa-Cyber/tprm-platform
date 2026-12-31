import { test } from "node:test";
import assert from "node:assert/strict";
import { acao, comQuem, motivo, naAba, resultado } from "../lib/privacy/ripd-lista.ts";

const base = { tipo: "triagem", status: "concluida", result: "sem_alto_risco", risk_id: null, g_large_scale: false, g_significant_effect: false, s_new_technology: false, s_public_monitoring: false, s_automated_decision: false, s_sensitive_or_vulnerable: false };
const alto = { ...base, result: "alto_risco", g_large_scale: true, s_sensitive_or_vulnerable: true };
const rasc = { ...alto, status: "rascunho" };
const sem = { tipo: "sem_triagem" };
const analista = { preencher: true, concluir: false };
const dpo = { preencher: true, concluir: true };
const admin = { preencher: false, concluir: false };

test("motivo diz os critérios ou o lado que faltou", () => {
  assert.equal(motivo(alto), "Larga escala e dado sensível ou de vulnerável");
  assert.equal(motivo({ ...base, g_large_scale: true }), "Só critério geral (larga escala)");
  assert.equal(motivo({ ...base, s_new_technology: true, s_automated_decision: true }), "Só critério específico (tecnologia nova e decisão automatizada)");
  assert.equal(motivo(base), "Nenhum critério marcado");
  assert.equal(motivo(sem), "Triagem não iniciada");
});

test("resultado, com quem e ação por papel", () => {
  assert.deepEqual(resultado(rasc), { texto: "Alto risco (rascunho)", forte: true });
  assert.equal(comQuem(rasc, analista), "Encarregado, para concluir");
  assert.equal(comQuem(rasc, dpo), "Você, para concluir");
  assert.equal(comQuem({ ...alto, risk_id: "x" }, admin), "Concluída, risco aberto");
  assert.deepEqual(acao(sem, analista), { rotulo: "Fazer triagem", primario: true });
  assert.deepEqual(acao(sem, admin), { rotulo: "Abrir operação", primario: false });
  assert.equal(acao(rasc, analista).rotulo, "Continuar");
  assert.equal(acao(rasc, dpo).rotulo, "Concluir");
  assert.equal(acao(rasc, admin).rotulo, "Abrir");
  assert.equal(acao(alto, admin).rotulo, "Ver parecer");
});

test("abas: concluir pega rascunho e operação sem triagem; alto risco inclui rascunho", () => {
  assert.deepEqual([sem, rasc, alto, base].map((l) => naAba("concluir", l)), [true, true, false, false]);
  assert.deepEqual([sem, rasc, alto, base].map((l) => naAba("alto", l)), [false, true, true, false]);
});

import { altoRisco, explicacao } from "../lib/privacy/ripd-lista.ts";
test("resultado na hora igual à coluna gerada da 037", () => {
  assert.equal(altoRisco(alto), true);
  assert.equal(altoRisco({ ...base, g_large_scale: true }), false);
  assert.equal(explicacao({ ...base, s_new_technology: true }).texto.startsWith("Falta um critério geral."), true);
  assert.equal(explicacao(alto).passos.length, 2);
});

import { esperaResposta, mesmaPessoa } from "../lib/privacy/ripd-lista.ts";
test("104: devolvida, substituída, mesma pessoa e risco que já existe", () => {
  const dev = { ...rasc, devolvida: true };
  assert.equal(comQuem(dev, dpo), "Quem preencheu, para responder");
  assert.equal(acao(dev, analista).rotulo, "Responder");
  assert.equal(acao(dev, dpo).rotulo, "Abrir");
  const velha = { ...alto, risk_id: "x", trocadaPor: "RIPD-009" };
  assert.equal(comQuem(velha, admin), "Substituída por RIPD-009");
  assert.deepEqual([naAba("alto", velha), naAba("todas", velha)], [false, true]);
  assert.equal(esperaResposta({ status: "rascunho", returned_at: "2026-12-30", answered_at: null }), true);
  assert.equal(esperaResposta({ status: "rascunho", returned_at: "2026-12-30", answered_at: "2026-12-31" }), false);
  assert.equal(mesmaPessoa({ filled_by: "a", created_by: "b", concluded_by: "a" }), true);
  assert.equal(mesmaPessoa({ filled_by: null, created_by: "b", concluded_by: "b" }), true);
  assert.equal(mesmaPessoa({ filled_by: "b", created_by: "a", concluded_by: "a" }), false);
  assert.match(explicacao(alto, true).passos[1], /já tem aberto/);
  assert.match(explicacao(base, true).passos[1], /continua aberto/);
});
