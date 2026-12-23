// UX-17c: abas, ação de cada linha, filtro de prazo e CSV da lista de Avaliações (página 17).
import { test } from "node:test";
import assert from "node:assert/strict";
import { abaDaAvaliacao, abaInicialAvaliacao, acaoDaLinha, prazoConfere, nomeConfere, csvDe } from "../lib/avaliacoes/lista.ts";

test("UX-17c: separa o que está com a equipe do que está com o fornecedor", () => {
  for (const s of ["rascunho", "respondido", "em_revisao"]) assert.equal(abaDaAvaliacao(s), "comigo", s);
  for (const s of ["enviado", "em_andamento", "vencido"]) assert.equal(abaDaAvaliacao(s), "fornecedor", s);
  assert.equal(abaDaAvaliacao("concluido"), "concluidas");
  assert.equal(abaDaAvaliacao("cancelado"), "canceladas");
  assert.equal(abaInicialAvaliacao(undefined), "comigo");
  assert.equal(abaInicialAvaliacao("xpto"), "comigo");
  assert.equal(abaInicialAvaliacao("fornecedor"), "fornecedor");
});

test("UX-17c: ação da linha (Cobrar só quando o fornecedor já abriu; vencido pede prorrogar)", () => {
  assert.deepEqual(acaoDaLinha("em_andamento", true, true), { tipo: "cobrar", label: "Cobrar" });
  assert.deepEqual(acaoDaLinha("enviado", false, true), { tipo: "reenviar", label: "Reenviar" });
  assert.equal(acaoDaLinha("vencido", true, true).label, "Prorrogar");
  assert.equal(acaoDaLinha("respondido", false, true).label, "Revisar");
  assert.equal(acaoDaLinha("rascunho", false, true).label, "Enviar");
  assert.equal(acaoDaLinha("em_andamento", true, false).tipo, "link", "quem não é da equipe não cobra");
  assert.equal(acaoDaLinha("concluido", true, false).label, "Ver resultado");
});

test("UX-17c: filtro de prazo e busca sem acento", () => {
  const hoje = "2026-12-23";
  assert.equal(prazoConfere("vencido", "vencido", "2026-12-20", hoje), true);
  assert.equal(prazoConfere("vencido", "enviado", "2026-12-30", hoje), false);
  assert.equal(prazoConfere("7", "enviado", "2026-12-30", hoje), true);
  assert.equal(prazoConfere("7", "enviado", "2026-12-31", hoje), false);
  assert.equal(prazoConfere("30", "enviado", "2027-01-22", hoje), true);
  assert.equal(prazoConfere(undefined, "enviado", "2030-01-01", hoje), true);
  assert.equal(nomeConfere("ipsilon", "Ípsilon Treinamentos"), true);
  assert.equal(nomeConfere("beta", "Ípsilon Treinamentos"), false);
});

test("UX-17c: CSV com ';' e proteção contra fórmula", () => {
  const s = csvDe(["a", "b"], [["=SOMA(1)", "x;y"]]);
  assert.equal(s, "a;b\r\n'=SOMA(1);\"x;y\"\r\n");
});
