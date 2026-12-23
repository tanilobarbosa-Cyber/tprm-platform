// UX-17b: abas e textos da tela de Solicitações (páginas 11 e 12 do desenho).
import { test } from "node:test";
import assert from "node:assert/strict";
import { abasDe, abaInicial, daAba, aberta, dadosPessoais, dadosPessoaisDoForm } from "../lib/solicitacoes/lista.ts";

const eu = "u1";
const lista = [
  { id: "a", requester_id: "u2", status: "enviada", handles_personal_data: null },
  { id: "b", requester_id: eu, status: "enviada", handles_personal_data: true },
  { id: "c", requester_id: eu, status: "em_avaliacao", handles_personal_data: false },
  { id: "d", requester_id: "u2", status: "recusada", handles_personal_data: false },
];

test("UX-17b: equipe começa em Para triar; quem pede começa em Minhas", () => {
  assert.deepEqual(abasDe(true), ["triar", "minhas", "aceitas", "recusadas"]);
  assert.equal(abasDe(false).includes("triar"), false);
  assert.equal(abaInicial(undefined, true), "triar");
  assert.equal(abaInicial("triar", false), "minhas", "quem não tria não abre a aba da triagem pela URL");
  assert.equal(abaInicial("recusadas", false), "recusadas");
});

test("UX-17b: cada aba mostra as linhas certas e a linha aberta vem da URL", () => {
  assert.deepEqual(daAba(lista, "triar", eu).map((r) => r.id), ["a", "b"]);
  assert.deepEqual(daAba(lista, "minhas", eu).map((r) => r.id), ["b", "c"]);
  assert.deepEqual(daAba(lista, "aceitas", eu).map((r) => r.id), ["c"]);
  assert.deepEqual(daAba(lista, "recusadas", eu).map((r) => r.id), ["d"]);
  assert.equal(aberta(lista, "c")?.id, "c");
  assert.equal(aberta(lista, "zzz")?.id, "a", "id fora da aba abre a primeira");
  assert.equal(aberta([], "a"), undefined);
});

test("UX-17b: \"Não sei\" é resposta válida para dados pessoais", () => {
  assert.equal(dadosPessoais(null), "Não sei");
  assert.equal(dadosPessoais(true), "Sim");
  assert.equal(dadosPessoais(false), "Não");
  assert.equal(dadosPessoaisDoForm("sim"), true);
  assert.equal(dadosPessoaisDoForm("nao"), false);
  assert.equal(dadosPessoaisDoForm("nao_sei"), null);
  assert.equal(dadosPessoaisDoForm(null), null);
});
