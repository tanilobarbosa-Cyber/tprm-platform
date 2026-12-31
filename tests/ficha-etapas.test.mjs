// Unit tests for lib/vendors/etapas.ts (UX-7, ficha do fornecedor). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { etapas, etapaAtual, proximoPasso, passoCurto } from "../lib/vendors/etapas.ts";

const base = {
  vendorId: "v1",
  ultima: null,
  decididaUltima: false,
  vigente: null,
  excecaoPendente: false,
  achadosAbertos: 0,
  proximaReavaliacao: null,
  hoje: "2026-12-22",
  staff: true,
  decide: true,
};
const av = (status, extra = {}) => ({ ultima: { id: "a1", status, due_date: "2026-12-30", submitted_at: "2026-12-20T15:00:00Z", ...extra } });
const estados = (e) => etapas(e).map((x) => x.estado[0]).join("");

test("sem avaliação: questionário é a etapa atual e o botão envia já com o fornecedor", () => {
  assert.equal(estados(base), "faddd");
  const p = proximoPasso(base);
  assert.equal(p.titulo, "Enviar o questionário");
  assert.equal(p.acao.href, "/painel/questionarios/montar?fornecedor=v1");
  assert.equal(proximoPasso({ ...base, staff: false }).acao, undefined);
});

test("fluxo de uma avaliação, etapa por etapa", () => {
  assert.equal(etapaAtual({ ...base, ...av("enviado") }), "questionario");
  assert.equal(proximoPasso({ ...base, ...av("enviado") }).texto, "O fornecedor responde até 30/12/2026.");
  assert.equal(proximoPasso({ ...base, ...av("enviado", { due_date: "2026-12-01" }) }).texto, "O prazo de resposta venceu em 01/12/2026.");
  assert.equal(etapaAtual({ ...base, ...av("respondido") }), "revisao");
  assert.equal(proximoPasso({ ...base, ...av("respondido") }).titulo, "Revisar as respostas");
});

test("concluída sem decisão: registrar a decisão; só o analista vê Decidir agora", () => {
  const e = { ...base, ...av("concluido") };
  assert.equal(etapaAtual(e), "decisao");
  assert.equal(estados(e), "fffad");
  assert.equal(proximoPasso(e).acao.label, "Decidir agora");
  assert.equal(proximoPasso({ ...e, decide: false }).acao.label, "Ver perfil de risco");
});

test("exceção pendente segura a etapa de decisão", () => {
  const e = { ...base, ...av("concluido"), decididaUltima: true, excecaoPendente: true, vigente: null };
  assert.equal(etapaAtual(e), "decisao");
  assert.equal(proximoPasso(e).titulo, "Aguardar a assinatura da decisão");
});

test("decisão vigente: acompanhamento, com achados abertos ou não", () => {
  const e = { ...base, ...av("concluido"), decididaUltima: true, vigente: { verdict: "condicional_b", valid_until: "2027-12-21" }, proximaReavaliacao: "2027-12-01" };
  assert.equal(estados(e), "ffffa");
  assert.equal(proximoPasso(e).titulo, "Acompanhar o fornecedor");
  assert.match(proximoPasso(e).texto, /Condicional B vale até 21\/12\/2027/);
  const f = proximoPasso({ ...e, achadosAbertos: 3 });
  assert.equal(f.titulo, "Acompanhar os achados");
  assert.equal(f.acao.href, "/painel/fornecedores/v1?aba=achados");
});

test("decisão vencida volta para a decisão", () => {
  const e = { ...base, ...av("concluido"), decididaUltima: true, vigente: { verdict: "aprovado", valid_until: "2026-12-01" } };
  assert.equal(etapaAtual(e), "decisao");
  assert.equal(proximoPasso(e).texto, "A decisão deste ciclo venceu.");
  assert.equal(etapaAtual({ ...e, vigente: { verdict: "vetado", valid_until: "2026-12-01" } }), "decisao");
});

test("item 88: vetado e na validade já está decidido, não pede outra decisão", () => {
  const e = { ...base, ...av("concluido"), decididaUltima: true, vigente: { verdict: "vetado", valid_until: "2027-12-01" } };
  assert.equal(etapaAtual(e), "acompanhamento");
  assert.equal(proximoPasso(e).titulo, "Fornecedor vetado");
  assert.match(proximoPasso(e).texto, /até 01\/12\/2027/);
  assert.equal(passoCurto(e).label, "Ver decisão");
  assert.equal(proximoPasso({ ...e, decididaUltima: false }).titulo, "Registrar a decisão", "avaliação nova pede decisão");
});

test("UX-17a: próximo passo curto da lista (página 13)", () => {
  const vig = { vigente: { verdict: "aprovado", valid_until: "2027-12-01" } };
  assert.deepEqual(passoCurto(base), { label: "Enviar questionário", href: "/painel/questionarios/montar?fornecedor=v1" });
  assert.equal(passoCurto({ ...base, ...av("concluido") }).label, "Decidir");
  assert.equal(passoCurto({ ...base, ...av("concluido"), decide: false }).label, "Ver perfil");
  assert.equal(passoCurto({ ...base, ...av("respondido") }).label, "Revisar");
  assert.equal(passoCurto({ ...base, ...av("enviado") }).label, "Ver avaliação");
  assert.deepEqual(passoCurto({ ...base, ...vig, proximaReavaliacao: "2028-01-01" }), { label: "Ver ficha", href: "/painel/fornecedores/v1" });
  assert.equal(passoCurto({ ...base, ...vig, proximaReavaliacao: "2027-02-10" }).label, "Reavaliar");
  assert.equal(passoCurto({ ...base, ...vig, proximaReavaliacao: "2026-12-01" }).label, "Reavaliar", "vencida também reavalia");
  assert.equal(passoCurto({ ...base, ...vig, proximaReavaliacao: "2027-02-10", staff: false }).label, "Ver ficha", "quem não é da equipe não reavalia");
  assert.equal(passoCurto({ ...base, ...vig, achadosAbertos: 2, proximaReavaliacao: "2028-01-01" }).label, "Ver achados");
  assert.equal(passoCurto({ ...base, staff: false }).label, "Ver ficha");
});

test("102: fornecedor sem tier pede a classificação antes do questionário", () => {
  const e = { ...base, semTier: true };
  assert.equal(etapaAtual(e), "cadastro");
  assert.equal(proximoPasso(e).titulo, "Classificar o fornecedor");
  assert.equal(proximoPasso(e).acao.href, "/painel/fornecedores/v1/editar");
  assert.equal(proximoPasso({ ...e, staff: false }).acao, undefined);
  assert.equal(passoCurto(e).label, "Classificar");
  assert.equal(proximoPasso({ ...e, ...av("enviado") }).titulo, "Aguardar o fornecedor", "com questionário em curso, segue o ciclo");
});
