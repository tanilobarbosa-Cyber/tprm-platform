import { test } from "node:test";
import assert from "node:assert/strict";
import { proximoPassoRopa, proximaRevisao, revisaoVencida, textoRevisao, acaoDaLinha, naAba } from "../lib/privacy/ropa-lista.ts";

const fmt = (iso) => iso.split("-").reverse().join("/");
const op = (x) => ({ status: "ativa", reviewed_at: "2026-01-10", has_sensitive: false, has_children: false, triagem: "concluida", ...x });

test("revisão anual igual ao PRIV-07", () => {
  assert.equal(proximaRevisao("2026-01-10"), "2027-01-10");
  assert.equal(proximaRevisao("2024-02-29"), "2025-02-28");
  assert.equal(revisaoVencida(op({ reviewed_at: null }), "2026-12-23"), true);
  assert.equal(revisaoVencida(op({ reviewed_at: "2025-12-23" }), "2026-12-23"), true);
  assert.equal(revisaoVencida(op({ reviewed_at: "2025-12-24" }), "2026-12-23"), false);
  assert.equal(revisaoVencida(op({ reviewed_at: null, status: "encerrada" }), "2026-12-23"), false);
});

test("texto da coluna Revisão", () => {
  assert.deepEqual(textoRevisao(op({}), "2026-12-23", fmt), { texto: "10/01/2027", alerta: false });
  assert.deepEqual(textoRevisao(op({ reviewed_at: "2025-12-18" }), "2026-12-23", fmt), { texto: "Venceu há 5 dias", alerta: true });
  assert.equal(textoRevisao(op({ triagem: "nenhuma" }), "2026-12-23", fmt).texto, "Falta a triagem de RIPD");
  assert.equal(textoRevisao(op({ triagem: null, reviewed_at: null }), "2026-12-23", fmt).texto, "Nunca revisada");
  assert.equal(textoRevisao(op({ status: "encerrada" }), "2026-12-23", fmt).texto, "Encerrada");
});

test("botão da linha e abas", () => {
  const pode = { editar: true, triagem: true };
  assert.deepEqual(acaoDaLinha(op({ triagem: "nenhuma", reviewed_at: null }), "2026-12-23", pode), { rotulo: "Fazer triagem", ancora: "?triagem=1#ripd" });
  assert.deepEqual(acaoDaLinha(op({ reviewed_at: null }), "2026-12-23", pode), { rotulo: "Revisar", ancora: "?editar=1#editar" });
  assert.equal(acaoDaLinha(op({ reviewed_at: null }), "2026-12-23", { editar: false, triagem: false }).rotulo, "Abrir");
  assert.equal(naAba("sensivel", op({ has_children: true }), "2026-12-23"), true);
  assert.equal(naAba("revisar", op({}), "2026-12-23"), false);
});

test("próximo passo da ficha", () => {
  const pode = { editar: true, triagem: true };
  const base = { legal_basis: "obrigacao_legal", lia_ref: null, consent_evidence: null };
  assert.equal(proximoPassoRopa(op({ ...base, triagem: "nenhuma" }), "2026-12-23", pode, fmt).titulo, "Fazer a triagem de RIPD");
  const rev = proximoPassoRopa(op({ ...base, reviewed_at: "2025-12-18" }), "2026-12-23", pode, fmt);
  assert.equal(rev.texto, "A revisão anual venceu há 5 dias. Confira se algo mudou.");
  assert.equal(rev.acao.href, "?editar=1#editar");
  assert.equal(proximoPassoRopa(op({ ...base, reviewed_at: null }), "2026-12-23", { editar: false, triagem: false }, fmt).acao, undefined);
  assert.equal(proximoPassoRopa(op({ ...base, legal_basis: "legitimo_interesse" }), "2026-12-23", pode, fmt).titulo, "Registrar o teste de balanceamento");
  assert.equal(proximoPassoRopa(op(base), "2026-12-23", pode, fmt).texto, "Próxima revisão até 10/01/2027.");
  assert.equal(proximoPassoRopa(op({ ...base, status: "encerrada" }), "2026-12-23", pode, fmt), null);
});
