// Unit tests for lib/biblioteca/lista.ts (UX-13, Biblioteca de controles). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  libFiltrar,
  libFiltro,
  libHref,
  libNormasLigadas,
  libPagina,
  ordenarNormas,
  valePara,
  EFEITO_SIMPLES,
  SITUACAO_OBRIGATORIO,
} from "../lib/biblioteca/lista.ts";

const ASSUNTOS = ["acesso", "dados", "criptografia"];
const NORMAS = ["ISO27001", "NISTCSF", "CIS", "LGPD"];

const ct = (code, domain, normas, active = true, title = code) => ({
  id: code,
  code,
  domain,
  title,
  question: `Pergunta de ${title}`,
  weight: 3,
  active,
  normas,
});

test("filtro da URL: valor desconhecido vira o padrão e a busca é limitada", () => {
  const f = libFiltro({ aba: "x", assunto: "drop table", norma: "ZZZ", situacao: "tudo'", pagina: "-3", q: "  a  b " + "c".repeat(100) }, ASSUNTOS, NORMAS);
  assert.equal(f.aba, "controles");
  assert.equal(f.assunto, "");
  assert.equal(f.norma, "");
  assert.equal(f.situacao, "ativo");
  assert.equal(f.pagina, 1);
  assert.ok(f.q.length <= 60);
  assert.ok(f.q.startsWith("a b c"));
});

test("filtro da URL: o link antigo ?fw= do cartão da norma continua filtrando", () => {
  assert.equal(libFiltro({ fw: "LGPD" }, ASSUNTOS, NORMAS).norma, "LGPD");
  assert.equal(libFiltro({ aba: "obrigatorios" }, ASSUNTOS, NORMAS).aba, "obrigatorios");
});

test("filtrar: busca sem acento, assunto, norma e situação (padrão só ativos)", () => {
  const lista = [
    ct("TP-IAM-01", "acesso", ["ISO27001", "CIS"], true, "MFA para acesso administrativo"),
    ct("TP-CRI-01", "criptografia", ["ISO27001", "LGPD"], true, "Criptografia em trânsito"),
    ct("TP-DAD-02", "dados", ["LGPD"], false, "Localização dos dados"),
  ];
  const f = libFiltro({}, ASSUNTOS, NORMAS);
  assert.deepEqual(libFiltrar(lista, f).map((c) => c.code), ["TP-IAM-01", "TP-CRI-01"]);
  assert.deepEqual(libFiltrar(lista, { ...f, q: "transito" }).map((c) => c.code), ["TP-CRI-01"]);
  assert.deepEqual(libFiltrar(lista, { ...f, norma: "LGPD", situacao: "todos" }).map((c) => c.code), ["TP-CRI-01", "TP-DAD-02"]);
  assert.deepEqual(libFiltrar(lista, { ...f, situacao: "inativo" }).map((c) => c.code), ["TP-DAD-02"]);
  assert.deepEqual(libFiltrar(lista, { ...f, assunto: "acesso" }).map((c) => c.code), ["TP-IAM-01"]);
});

test("página: uma por vez, e página além do fim cai na última", () => {
  const itens = Array.from({ length: 48 }, (_, i) => i);
  const p1 = libPagina(itens, 1, 20);
  assert.deepEqual([p1.de, p1.ate, p1.total, p1.paginas], [1, 20, 48, 3]);
  const p9 = libPagina(itens, 9, 20);
  assert.deepEqual([p9.atual, p9.de, p9.ate], [3, 41, 48]);
  assert.deepEqual([libPagina([], 1).de, libPagina([], 1).paginas], [0, 1]);
});

test("normas ligadas: nome curto, na ordem da biblioteca, e 'e mais N' depois de três", () => {
  assert.equal(libNormasLigadas(["CIS", "ISO27001", "NISTCSF"], NORMAS), "ISO 27001, NIST CSF, CIS");
  assert.equal(libNormasLigadas(["LGPD", "CIS", "ISO27001", "NISTCSF"], NORMAS), "ISO 27001, NIST CSF, CIS e mais 1");
  assert.equal(libNormasLigadas([], NORMAS), "Nenhuma");
});

test("link: só grava o que difere do padrão", () => {
  assert.equal(libHref({ aba: "controles", situacao: "ativo", pagina: 1 }), "/painel/biblioteca");
  assert.equal(libHref({ aba: "controles", norma: "LGPD", situacao: "todos", pagina: 2 }), "/painel/biblioteca?norma=LGPD&situacao=todos&pagina=2");
});

test("obrigatórios: efeito e situação em palavras simples, 'vale para' legível", () => {
  assert.equal(EFEITO_SIMPLES.eliminatorio, "Não pode ser aprovado");
  assert.equal(EFEITO_SIMPLES.exige_aceite, "Pede aceite de risco");
  assert.equal(SITUACAO_OBRIGATORIO.proposto, "Espera o CISO ou o comitê");
  const tipos = { saas: "SaaS", api: "API" };
  assert.equal(valePara({ solution_types: null, tiers: null, personal_data_only: false, integration_only: false }, tipos), "Todos");
  assert.equal(valePara({ solution_types: ["saas"], tiers: [2, 1], personal_data_only: false, integration_only: false }, tipos), "SaaS, Tier 1 e 2");
  assert.equal(valePara({ solution_types: null, tiers: [1], personal_data_only: true, integration_only: false }, tipos), "Tier 1, com dado pessoal");
});

test("ordem das normas: gerais primeiro, desconhecidas no fim", () => {
  assert.deepEqual(ordenarNormas(["BCB85", "ZZZ", "CIS", "ISO27001"]), ["ISO27001", "CIS", "BCB85", "ZZZ"]);
});
