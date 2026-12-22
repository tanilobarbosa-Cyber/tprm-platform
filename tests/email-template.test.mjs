// UX-3, item 35: e-mail com a marca, assunto com prazo e um botão só.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderEmail, emailSubject, shortDay } from "../lib/email/template.ts";

const base = { kind: "questionario_enviado", title: "Novo questionário: Due diligence Beta", body: "Prazo 27/12/2026. Responda pelo portal.", url: "https://app.example/fornecedor", due: "2026-12-27" };

test("assunto traz o prazo, sem prefixo técnico", () => {
  assert.equal(emailSubject(base), "Novo questionário: Due diligence Beta · até 27/12");
  assert.doesNotMatch(renderEmail(base).subject, /\[TPRM\]/);
});

test("não repete o prazo quando o título já diz que vence", () => {
  assert.equal(emailSubject({ title: "Questionário vence em 3 dia(s): Due diligence", due: "2026-12-27" }), "Questionário vence em 3 dia(s): Due diligence");
});

test("prazo é dia do calendário, sem conversão de fuso", () => {
  assert.equal(shortDay("2026-01-05"), "05/01");
  assert.equal(shortDay(null), null);
  assert.equal(shortDay("2026-01-05T03:00:00Z"), null);
});

test("um botão só, com o texto do tipo de aviso", () => {
  const { html } = renderEmail(base);
  assert.equal((html.match(/<a /g) ?? []).length, 1);
  assert.match(html, />Abrir o questionário</);
  assert.match(html, /centerline/);
  assert.match(html, /Mensagem automática/);
});

test("aviso de aprovação diz que a decisão é na plataforma", () => {
  const { html, text } = renderEmail({ ...base, kind: "aprovacao_pendente", title: "Exceção para aprovar: Eta Telecom", due: null });
  assert.match(html, />Ver o pedido</);
  assert.match(text, /Nunca aprove por e-mail ou telefone/);
});

test("texto do aviso é escapado no HTML", () => {
  const { html } = renderEmail({ ...base, title: '<script>alert("x")</script>', body: "a & b <SCRIPT>y</SCRIPT>" });
  // Nenhuma tag do texto chega crua, com qualquer caixa (a página do e-mail não tem script próprio).
  assert.doesNotMatch(html, /<\/?script\b/i);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /a &amp; b/);
});

test("tipo desconhecido ainda tem título e botão", () => {
  const { html } = renderEmail({ ...base, kind: null });
  assert.match(html, />Abrir na plataforma</);
});

test("o envio usa o modelo e não leva mais [TPRM] no assunto", () => {
  const src = readFileSync(new URL("../lib/email/outbox.ts", import.meta.url), "utf8");
  assert.match(src, /renderEmail\(/);
  assert.doesNotMatch(src, /\[TPRM\]/);
});
