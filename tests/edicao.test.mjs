// Unit tests for lib/vendors/edicao.ts (UX-17d, editar fornecedor, página 14). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mudancas, tierDaEdicao } from "../lib/vendors/edicao.ts";
import { tierPrevia } from "../lib/vendors/cadastro.ts";

const hoje = { t_data_type: "pessoal", t_access_level: "dados", t_business_crit: "media", t_volume: "medio", integration_answer_analyst: "nao", integration_scenarios: [] };

test("sem mudança: lista vazia e tier igual", () => {
  assert.deepEqual(mudancas(hoje, { ...hoje }), []);
  const t = tierDaEdicao(2, tierPrevia(hoje).tier, tierPrevia({ ...hoje }).tier);
  assert.deepEqual(t, { atual: 2, novo: 2, muda: false });
});

test("dado sensível em volume médio sobe para Tier 1 e pede motivo", () => {
  const depois = { ...hoje, t_data_type: "sensivel" };
  assert.deepEqual(mudancas(hoje, depois), [{ campo: "Tipo de dado", de: "Comum", para: "Sensível" }]);
  const t = tierDaEdicao(2, tierPrevia(hoje).tier, tierPrevia(depois).tier);
  assert.equal(t.muda, true);
  assert.equal(t.novo, 1);
});

test("mudança que não mexe no tier aparece na lista sem pedir motivo", () => {
  const depois = { ...hoje, t_business_crit: "baixa" };
  assert.equal(mudancas(hoje, depois)[0].campo, "Dependência do negócio");
  assert.equal(tierDaEdicao(2, tierPrevia(hoje).tier, tierPrevia(depois).tier).muda, tierPrevia(depois).tier !== tierPrevia(hoje).tier);
});

test("fornecedor sem tier gravado nunca pede motivo", () => {
  assert.equal(tierDaEdicao(null, 2, 1).muda, false);
});

test("resposta apagada aparece como sem resposta", () => {
  assert.deepEqual(mudancas(hoje, { ...hoje, t_volume: null })[0], { campo: "Quantas pessoas", de: "Mil a 100 mil", para: "Sem resposta" });
});
