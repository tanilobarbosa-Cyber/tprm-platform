// Unit tests for lib/vendors/cadastro.ts (UX-10, cadastro em etapas). Run: npm test. Synthetic data only.
// tierPrevia espelha vendors_compute (072, TIER-v2): se a regra do banco mudar, este teste muda junto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mesmoCnpj, normalizarNome, parecidos, TIER_EXIGE, tierPrevia } from "../lib/vendors/cadastro.ts";

const base = { t_data_type: "nenhum", t_access_level: "nenhum", t_business_crit: "baixa", t_volume: "baixo", integration_answer_analyst: "nao" };

test("sem resposta: sem tier e diz o que falta", () => {
  const p = tierPrevia({});
  assert.equal(p.tier, null);
  assert.deepEqual(p.faltam, ["o dado pessoal", "quantas pessoas são afetadas", "a criticidade para o negócio"]);
  assert.equal(p.provisorio, true); // sem resposta de integração, vale "ainda não sei"
  assert.equal(p.acessoEfetivo, "dados");
});

test("soma: Tier 3, 2 e 1 pelas faixas 0-4, 5-9, 10+", () => {
  assert.equal(tierPrevia(base).tier, 3);
  assert.equal(tierPrevia({ ...base, t_data_type: "pessoal", t_access_level: "dados", t_volume: "medio" }).tier, 2); // 2+2+0+1 = 5
  assert.equal(tierPrevia({ ...base, t_data_type: "sensivel", t_access_level: "dados", t_business_crit: "alta", t_volume: "baixo" }).tier, 1); // 4+2+4+0 = 10
  assert.match(tierPrevia(base).motivo, /soma das respostas \(0 de 14/);
});

test("piso 052: acesso lógico é Tier 1", () => {
  const p = tierPrevia({ ...base, t_access_level: "logico" });
  assert.equal(p.tier, 1);
  assert.equal(p.motivo, "Porque ele acessa nossos sistemas.");
});

test("piso 052 com resposta faltando: o Tier 1 já aparece e diz o que falta", () => {
  const p = tierPrevia({ t_data_type: "pessoal", t_access_level: "logico", t_volume: "baixo", integration_answer_analyst: "nao" });
  assert.equal(p.tier, 1);
  assert.deepEqual(p.faltam, ["a criticidade para o negócio"]);
  assert.equal(tierPrevia({ t_data_type: "pessoal", t_access_level: "dados", t_volume: "baixo", integration_answer_analyst: "nao" }).tier, null);
});

test("piso 052: sensível em volume médio ou alto é Tier 1; em volume baixo, pela soma", () => {
  assert.equal(tierPrevia({ ...base, t_data_type: "sensivel", t_volume: "medio" }).tier, 1);
  assert.equal(tierPrevia({ ...base, t_data_type: "sensivel", t_volume: "baixo" }).tier, 3); // 4+0+0+0
});

test("integração: cenário lógico sobe o acesso; só dados não desce o que o analista marcou", () => {
  const sim = { ...base, integration_answer_analyst: "sim" };
  assert.equal(tierPrevia({ ...sim, integration_scenarios: ["api"] }).acessoEfetivo, "dados");
  assert.equal(tierPrevia({ ...sim, integration_scenarios: ["rede_vpn"] }).tier, 1);
  assert.equal(tierPrevia({ ...sim, t_access_level: "logico", integration_scenarios: ["arquivo"] }).acessoEfetivo, "logico");
});

test("ainda não sei: acesso pelo menos dados e tier provisório", () => {
  const p = tierPrevia({ ...base, integration_answer_analyst: "nao_sei" });
  assert.equal(p.acessoEfetivo, "dados");
  assert.equal(p.provisorio, true);
  assert.equal(p.tier, 3); // 0+2+0+0
});

test("o que cada tier exige: reavaliação 12/24/36 meses", () => {
  assert.match(TIER_EXIGE[1].join(" "), /todo ano/);
  assert.match(TIER_EXIGE[2].join(" "), /2 anos/);
  assert.match(TIER_EXIGE[3].join(" "), /3 anos/);
});

test("nome parecido: acento, caixa, sufixo e erro de digitação", () => {
  const ex = [{ id: "1", name: "Épsilon Analytics Ltda" }, { id: "2", name: "Eta Telecom S.A." }, { id: "3", name: "Beta Folha S.A." }];
  assert.equal(normalizarNome("Épsilon Analytics Ltda (fictício)"), "epsilon analytics");
  assert.deepEqual(parecidos("Epsilon Analitics", ex).map((e) => e.id), ["1"]);
  assert.deepEqual(parecidos("eta telecom", ex).map((e) => e.id), ["2"]);
  assert.deepEqual(parecidos("Eta", ex).map((e) => e.id), ["2"]); // "eta" contido em "eta telecom"
  assert.deepEqual(parecidos("Zeta Seguros", ex), []);
  assert.deepEqual(parecidos("ab", ex), []);
});

test("102: CNPJ repetido avisa, sem contar a pontuação nem o próprio fornecedor", () => {
  const lista = [{ id: "a", synthetic_tax_id: "11.222.333/0001-44" }, { id: "b", synthetic_tax_id: null }];
  assert.deepEqual(mesmoCnpj("11222333000144", lista).map((e) => e.id), ["a"]);
  assert.deepEqual(mesmoCnpj("11.222.333/0001-44", lista, "a"), []);
  assert.deepEqual(mesmoCnpj("11.222", lista), []);
  assert.deepEqual(mesmoCnpj("", lista), []);
});
