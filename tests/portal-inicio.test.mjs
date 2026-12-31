// UX-17i1: Início do fornecedor (página 40) e correção do plano de ação (página 45).
import { test } from "node:test";
import assert from "node:assert/strict";
import { destinoDoPortal, entregues, pedidos, proximo, quando } from "../lib/portal/inicio.ts";
import { etapa, linhaHistorico, porQue, separarEntregas } from "../lib/portal/acao.ts";

const HOJE = "2026-12-21";
const q = (o) => ({ id: "q1", name: "Due diligence LGPD", status: "em_andamento", due_date: "2026-12-27", submitted_at: null, answered: 5, total: 13, ...o });
const a = (o) => ({ id: "a1", title: "Corrigir: Política", due_date: "2026-12-28", status: "aberta", evidence_note: null, submitted_at: null, validated_at: null, return_note: null, ...o });
const painel = (questionnaires, actions) => ({ vendor: "Beta (fictício)", contact: "Contato Beta", questionnaires, actions });

test("questionário e plano de ação na mesma lista, por prazo, e o próximo passo com a data", () => {
  const l = pedidos(painel([q()], [a({ due_date: "2026-12-24" }), a({ id: "a2" })]), HOJE);
  assert.deepEqual(l.map((p) => p.key), ["a-a1", "q-q1", "a-a2"]);
  const p = proximo(pedidos(painel([q()], []), HOJE));
  assert.equal(p.passo.titulo, "Continuar o questionário");
  assert.match(p.passo.texto, /Você respondeu 5 de 13 perguntas\. O prazo é 27\/12\/2026, em 6 dias\./);
});

test("questionário vencido não vira próximo passo se houver algo que a pessoa consegue fazer", () => {
  const l = pedidos(painel([q({ due_date: "2026-12-01" })], [a()]), HOJE);
  assert.equal(l[0].travado, true);
  assert.equal(proximo(l).key, "a-a1");
  assert.match(proximo(l.slice(0, 1)).passo.titulo, /Pedir outro prazo/);
});

test("devolução e complemento ganham selo e texto próprio", () => {
  const [c] = pedidos(painel([q({ complement_positions: [2, 3], returned: true })], []), HOJE);
  assert.equal(c.acao, "Complementar");
  assert.match(c.detalhe, /2 perguntas/);
  assert.equal(c.voltou, true);
  assert.equal(pedidos(painel([], [a({ status: "em_andamento", return_note: "Falta a data" })]), HOJE)[0].voltou, true);
});

test("enviado e concluído saem dos pedidos e entram em Já enviado", () => {
  const d = painel([q({ status: "respondido", submitted_at: "2026-12-20T12:00:00Z" })], [a({ status: "aguardando_validacao", submitted_at: "2026-12-21T12:00:00Z" })]);
  assert.equal(pedidos(d, HOJE).length, 0);
  assert.equal(proximo([]), null);
  assert.deepEqual(entregues(d, (v) => v.slice(0, 10)).map((e) => e.key), ["a-a1", "q-q1"]);
});

test("contagem de dias", () => {
  assert.deepEqual(["2026-12-21", "2026-12-22", "2026-12-20", "2026-12-18"].map((d) => quando(d, HOJE)), ["hoje", "amanhã", "venceu ontem", "venceu há 3 dias"]);
});

test("etapas, histórico e motivo da correção", () => {
  assert.deepEqual(["aberta", "em_andamento", "aguardando_validacao", "concluida"].map(etapa), [1, 1, 2, 3]);
  assert.deepEqual(linhaHistorico({ kind: "enviada", at: "", by: "Contato Beta", due_date: null }), { titulo: "Evidência enviada", quem: "Contato Beta" });
  assert.equal(linhaHistorico({ kind: "prazo", at: "", by: null, due_date: "2027-01-10" }).titulo, "Prazo mudou para 10/01/2027");
  assert.match(porQue({ question: "?", answer: "parcial", evidence_hint: null }), /a resposta foi "Parcial"/);
  assert.match(porQue(null), /registrou esta correção/);
});

test("108: cada entrega no lugar certo, e o prazo continua à vista depois do envio", () => {
  const e = (n, o) => ({ n, evidence_note: `texto ${n}`, remaining_note: null, submitted_at: "2026-12-20T12:00:00Z", outcome: null, decided_at: null, return_note: null, file_ids: [], ...o });
  const files = [{ id: "x1" }, { id: "x2" }];
  const devolvida = e(1, { outcome: "devolvida", return_note: "Falta a data", file_ids: ["x1"] });
  const aberta = separarEntregas({ status: "em_andamento", submissions: [devolvida], files });
  assert.equal(aberta.atual, null);
  assert.deepEqual(aberta.anteriores.map((x) => x.n), [1]);
  assert.deepEqual(aberta.soltos.map((f) => f.id), ["x2"], "arquivo anexado e ainda não enviado");
  const enviada = separarEntregas({ status: "aguardando_validacao", submissions: [e(2, { file_ids: ["x2"] }), devolvida], files });
  assert.equal(enviada.atual.n, 2);
  assert.deepEqual(enviada.anteriores.map((x) => x.n), [1]);
  assert.equal(enviada.soltos.length, 0);
  const [d] = entregues(painel([], [a({ status: "aguardando_validacao", submitted_at: "2026-12-21T12:00:00Z" })]), (v) => v.slice(0, 10));
  assert.match(d.detalhe, /Prazo: 28\/12\/2026/);
});

test("109: resultado, gravidade e contestação no portal, e volta para a tela do aviso depois do login", () => {
  const dia = (v) => v.slice(0, 10);
  const r = (o) => ({ outcome: "condicoes", decided_at: "2026-12-20T12:00:00Z", valid_until: "2027-06-20", current: true, ...o });
  const [semResultado] = entregues(painel([q({ status: "concluido", submitted_at: "2026-12-10T12:00:00Z" })], []), dia);
  assert.match(semResultado.detalhe, /resultado em decisão/);
  const [com] = entregues(painel([q({ status: "concluido", submitted_at: "2026-12-10T12:00:00Z", result: r() })], []), dia);
  assert.match(com.detalhe, /resultado: aprovado com condições$/);
  assert.equal(com.acao, "Ver resultado");
  const [velho] = entregues(painel([q({ status: "concluido", result: r({ current: false }) })], []), dia);
  assert.match(velho.detalhe, /não está valendo/);
  const [p] = pedidos(painel([], [a({ severity: "alto", dispute: { status: "pendente" } })]), HOJE);
  assert.equal(p.detalhe, "Plano de ação, gravidade alta, contestação esperando o analista");
  const [c] = entregues(painel([], [a({ status: "cancelada", dispute: { status: "aceita", decided_at: "2026-12-21T12:00:00Z" } })]), dia);
  assert.match(c.detalhe, /não precisa enviar nada/);
  const id = "ea576e39-46bc-479d-86ce-eb6f43662d80";
  assert.equal(destinoDoPortal(`/fornecedor/acao/${id}`), `/fornecedor/acao/${id}`);
  for (const ruim of [undefined, "//mal.example", "https://mal.example", "/painel", `/fornecedor/acao/${id}/../../painel`, `/fornecedor/acao/${id}\n`]) assert.equal(destinoDoPortal(ruim), "/fornecedor");
});
