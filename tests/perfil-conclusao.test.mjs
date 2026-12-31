// Unit tests for lib/vendors/conclusao.ts and somarMeses (UX-7b, perfil de risco). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { conclusao, resumoNota, viraExcecao } from "../lib/vendors/conclusao.ts";
import { somarMeses } from "../lib/datas.ts";

const base = {
  calculado: "Condicional B",
  nota: 78,
  conceito: "C",
  bloqueios: 0,
  achadosAbertos: 3,
  concluida: true,
  avaliacaoHref: "/painel/avaliacoes/a1",
  decisao: null,
  quemAprova: "do CISO ou do comitê",
  decide: true,
  aprova: false,
  revisa: true,
};

test("resumo igual ao desenho (página 15)", () => {
  assert.equal(resumoNota(base), "Nota 78 de 100, conceito C. Nenhum bloqueio. 3 achados abertos.");
  assert.equal(resumoNota({ ...base, bloqueios: 1, achadosAbertos: 0 }), "Nota 78 de 100, conceito C. 1 bloqueio. Nenhum achado aberto.");
  assert.equal(resumoNota({ ...base, nota: null, conceito: null, achadosAbertos: 1 }), "Sem nota. Nenhum bloqueio. 1 achado aberto.");
});

test("sem decisão: só o analista ganha o botão de decidir", () => {
  const a = conclusao(base);
  assert.equal(a.rotulo, "Calculado pela regra");
  assert.equal(a.titulo, "Condicional B");
  assert.deepEqual(a.acao, { label: "Registrar decisão", href: "#decisao" });
  assert.equal(conclusao({ ...base, decide: false }).acao, null);
});

test("em revisão: prévia, e o botão leva à revisão só para quem revisa", () => {
  const p = conclusao({ ...base, concluida: false });
  assert.equal(p.rotulo, "Prévia do cálculo");
  assert.equal(p.acao?.href, "/painel/avaliacoes/a1");
  assert.equal(conclusao({ ...base, concluida: false, revisa: false }).acao, null);
});

test("decisão vigente mostra o decidido, o calculado e a validade", () => {
  const v = conclusao({ ...base, decisao: { veredito: "Aprovado", status: "vigente", excecao: false, valeAte: "22/12/2027", fichaHref: "/f", minha: false } });
  assert.equal(v.titulo, "Aprovado");
  assert.match(v.texto, /^Calculado pela regra: Condicional B\./);
  assert.match(v.texto, /Vale até 22\/12\/2027\.$/);
  assert.equal(v.acao?.label, "Ver a ficha da decisão");
});

test("exceção pendente: quem decidiu não ganha o botão de aprovar", () => {
  const d = { veredito: "Aprovado", status: "pendente", excecao: true, valeAte: null, fichaHref: "/f", minha: false };
  assert.equal(conclusao({ ...base, aprova: true, decisao: d }).acao?.label, "Aprovar ou recusar");
  assert.equal(conclusao({ ...base, aprova: true, decisao: { ...d, minha: true } }).acao, null);
  assert.equal(conclusao({ ...base, aprova: false, decisao: d }).acao, null);
  assert.match(conclusao({ ...base, decisao: d }).texto, /assinatura do CISO ou do comitê\.$/);
});

test("exceção = mais brando que o calculado; inconclusivo conta como o mais restrito", () => {
  assert.equal(viraExcecao(1, 2, 4), true);
  assert.equal(viraExcecao(2, 2, 4), false);
  assert.equal(viraExcecao(4, 2, 4), false);
  assert.equal(viraExcecao(3, undefined, 4), true);
  assert.equal(viraExcecao(4, undefined, 4), false);
});

test("somarMeses igual ao Postgres (fim de mês fica no último dia)", () => {
  assert.equal(somarMeses("2026-12-22", 12), "2027-12-22");
  assert.equal(somarMeses("2026-12-22", 24), "2028-12-22");
  assert.equal(somarMeses("2027-01-31", 1), "2027-02-28");
  assert.equal(somarMeses("2027-02-29".replace("2027", "2028"), 12), "2029-02-28");
  assert.equal(somarMeses("2026-11-30", 3), "2027-02-28");
});
