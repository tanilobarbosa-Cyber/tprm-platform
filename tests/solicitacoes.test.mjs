// UX-17b: abas e textos da tela de Solicitações (páginas 11 e 12 do desenho).
import { test } from "node:test";
import assert from "node:assert/strict";
import { abasDe, abaInicial, abaLabel, ACESSO, daAba, daLista, aberta, dadosPessoais, dadosPessoaisDoForm, motivoSemTriagem, sinaisDeDadoPessoal } from "../lib/solicitacoes/lista.ts";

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

test("102: o auditor vê as solicitações sem resposta, sem a aba de pedidos próprios", () => {
  assert.deepEqual(abasDe(false, true), ["triar", "aceitas", "recusadas"]);
  assert.equal(abaInicial(undefined, false, true), "triar");
  assert.equal(abaLabel("triar", true), "Sem resposta");
  assert.equal(abaLabel("triar"), "Para triar");
});

test("102: só o analista tria, e nunca o próprio pedido", () => {
  assert.equal(motivoSemTriagem("analyst", "u2", eu), null);
  assert.match(motivoSemTriagem("analyst", eu, eu), /Outro analista/);
  assert.match(motivoSemTriagem("admin", "u2", eu), /é o analista/);
});

test("102: \"Não\" para dados pessoais com texto que cita CPF e holerite gera aviso", () => {
  assert.deepEqual(sinaisDeDadoPessoal("Emite holerites e guarda o CPF", null), ["CPF", "holerite"]);
  assert.deepEqual(sinaisDeDadoPessoal("Lista de funcionários com salário"), ["salário", "dados de clientes ou colaboradores"]);
  assert.deepEqual(sinaisDeDadoPessoal("Conector entre o portal de cotações e o ERP", "Organograma e cargas"), []);
});

test("102: resposta fora da lista vira \"Não sei\"", () => {
  assert.equal(daLista("logico", ACESSO), "logico");
  assert.equal(daLista("", ACESSO), null);
  assert.equal(daLista("toString", ACESSO), null);
});
