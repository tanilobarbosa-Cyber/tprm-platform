import { test } from "node:test";
import assert from "node:assert/strict";
import { acimaDoLimite, efeitoProposta, textoAcima, verbo } from "../lib/riscos/apetite.ts";

const r = (category, residual_score, status = "aberto") => ({ category, residual_score, status });
const riscos = [r("privacidade", 8), r("privacidade", 12), r("privacidade", 6), r("privacidade", 20, "encerrado"), r("seguranca", 15)];

test("acima do limite conta só risco não encerrado da categoria, com residual maior", () => {
  assert.equal(acimaDoLimite(riscos, "privacidade", 8), 1);
  assert.equal(acimaDoLimite(riscos, "privacidade", 6), 2);
  assert.equal(acimaDoLimite(riscos, "privacidade", null), 0);
  assert.equal(textoAcima(0), "Nenhum");
  assert.equal(textoAcima(1), "1 risco");
});

test("efeito da proposta na frase do topo", () => {
  assert.equal(efeitoProposta(riscos, "privacidade", 8, 6), "Com isso, mais 1 risco ficaria acima do limite.");
  assert.equal(efeitoProposta(riscos, "privacidade", 6, 12), "Com isso, 2 riscos deixariam de ficar acima do limite.");
  assert.equal(efeitoProposta(riscos, "privacidade", 6, 6), "O limite não muda: a proposta troca a declaração ou a data de revisão.");
  assert.equal(efeitoProposta(riscos, "privacidade", 6, 7), "Nenhum risco aberto muda de situação.");
  assert.equal(verbo(8, 6), "reduzir");
  assert.equal(verbo(6, 9), "subir");
});
