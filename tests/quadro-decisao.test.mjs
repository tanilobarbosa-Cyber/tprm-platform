// Unit tests for lib/vendors/quadro-decisao.ts (migração 099, regra R2). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { conflitoTexto, ehExcecao, motivos, motivosTexto, quadroDaFoto, seloVeredito, situacaoDoRisco, validadePrevista } from "../lib/vendors/quadro-decisao.ts";

const base = { veredito: "aprovado", maisBrando: false, riscosAcima: 0, tier: 3, critico: false };

test("quem assina: Tier 1 e crítico pedem assinatura; risco acima do limite é exceção; vetar não espera", () => {
  assert.deepEqual(motivos(base), []);
  assert.deepEqual(motivos({ ...base, tier: 1 }), ["tier1"]);
  assert.equal(ehExcecao(["tier1", "critico"]), false);
  assert.deepEqual(motivos({ ...base, riscosAcima: 2, critico: true }), ["risco_acima", "critico"]);
  assert.equal(ehExcecao(["risco_acima"]), true);
  assert.deepEqual(motivos({ ...base, veredito: "vetado", maisBrando: true, riscosAcima: 1, tier: 1, critico: true }), []);
});

test("motivos em uma frase", () => {
  assert.equal(motivosTexto([]), "");
  assert.equal(motivosTexto(["tier1"]), "o fornecedor é Tier 1");
  assert.equal(motivosTexto(["veredito", "risco_acima", "critico"]), "é mais brando que o calculado, há risco aberto acima do limite e o fornecedor é crítico");
});

test("pedido e recusa nunca aparecem como aprovado em verde", () => {
  assert.deepEqual(seloVeredito("recusada", "Aprovado"), { texto: "Pedido recusado: Aprovado", neutro: true });
  assert.deepEqual(seloVeredito("pendente", "Aprovado"), { texto: "Pedido: Aprovado", neutro: true });
  assert.deepEqual(seloVeredito("vigente", "Aprovado"), { texto: "Aprovado", neutro: false });
});

test("foto antiga não tem quadro; contradição e aceite em frase clara", () => {
  assert.equal(quadroDaFoto({ findings_open: [] }), null);
  assert.equal(quadroDaFoto({ vendor_findings: [] }).refusals.length, 0);
  assert.match(conflitoTexto({ code: "transferencia_ropa_sim", activities: 1 }), /não há transferência.*1 operação/);
  const fmt = (d) => d.split("-").reverse().join("/");
  assert.equal(situacaoDoRisco({ status: "aceito", accepted_until: "2027-03-01" }, fmt), "Aceito até 01/03/2027.");
  assert.equal(situacaoDoRisco({ status: "aberto", accepted_until: null }, fmt), "Sem aceite em vigor.");
});

test("101: a decisão vale até a data que chega primeiro", () => {
  const v = { cycle: "2029-12-30", plan: "2027-03-10", acceptance: "2027-02-08" };
  const h = "2026-12-30";
  assert.deepEqual(validadePrevista(v, { exigePlano: true, vetado: false }, h), { ate: "2027-02-08", causa: "aceite" });
  assert.deepEqual(validadePrevista({ ...v, acceptance: null }, { exigePlano: true, vetado: false }, h), { ate: "2027-03-10", causa: "plano" });
  assert.deepEqual(validadePrevista({ ...v, acceptance: null }, { exigePlano: false, vetado: false }, h), { ate: "2029-12-30", causa: "ciclo" });
  assert.deepEqual(validadePrevista(v, { exigePlano: false, vetado: true }, h), { ate: "2029-12-30", causa: "ciclo" }, "veto não encurta");
  assert.deepEqual(validadePrevista(v, { exigePlano: true, vetado: false, excecaoAte: "2027-02-08" }, h), { ate: "2027-02-08", causa: "excecao" }, "no empate, a exceção");
  assert.deepEqual(validadePrevista({ ...v, plan: "2026-12-01", acceptance: null }, { exigePlano: true, vetado: false }, h), { ate: h, causa: "plano" }, "plano vencido: vale só hoje");
  assert.equal(validadePrevista({ cycle: null, plan: null, acceptance: null }, { exigePlano: true, vetado: false }, h), null);
});

test("106: a foto guarda o risco de privacidade; foto antiga fica sem ele", () => {
  const r = [{ id: "a", activity: "ROPA-004", residual: 20 }];
  assert.deepEqual(quadroDaFoto({ vendor_findings: [], privacy_risks: r }).privacy_risks, r);
  assert.equal(quadroDaFoto({ vendor_findings: [] }).privacy_risks, undefined);
});
