import { test } from "node:test";
import assert from "node:assert/strict";
import { semPlano, aceiteVenceLogo, cartoes, naAba, pedeAcao, proximoPasso, seloRenovado, textoResposta } from "../lib/riscos/lista.ts";

const hoje = "2026-12-23";
const fmt = (iso) => iso.split("-").reverse().join("/");
const base = { status: "aberto", response: "tratar", risk_owner_id: "u1", due_date: "2027-01-10", vendor_id: "v1", acceptance_status: null, acceptance_valid_until: null, last_closed_acceptance_status: null, above_appetite: false };

test("resposta: tratar com prazo, sem prazo e prazo vencido", () => {
  assert.deepEqual(textoResposta(base, hoje, fmt), { texto: "Tratar até 10/01/2027", alerta: false });
  assert.deepEqual(textoResposta({ ...base, due_date: null }, hoje, fmt), { texto: "Tratar, sem prazo", alerta: true });
  assert.equal(textoResposta({ ...base, due_date: "2026-12-01" }, hoje, fmt).alerta, true);
});

test("resposta e passo com aceite aprovado, vencido e invalidado sem novo", () => {
  const aceito = { ...base, status: "aceito", response: "aceitar", acceptance_status: "aprovado", acceptance_valid_until: "2027-06-21" };
  assert.equal(textoResposta(aceito, hoje, fmt).texto, "Aceitar até 21/06/2027");
  assert.equal(proximoPasso(aceito, hoje).label, "Ver aceite");
  const venc = { ...aceito, acceptance_valid_until: "2026-12-01" };
  assert.equal(textoResposta(venc, hoje, fmt).alerta, true);
  assert.equal(proximoPasso(venc, hoje).label, "Revisar aceite");
  const inval = { ...base, last_closed_acceptance_status: "invalidado" };
  assert.equal(textoResposta(inval, hoje, fmt).texto, "Aceite invalidado: revisar");
});

test("abas: acima, aceites em 30 dias e encerrados", () => {
  const acima = { ...base, above_appetite: true };
  const logo = { ...base, acceptance_status: "aprovado", acceptance_valid_until: "2027-01-20" };
  const longe = { ...logo, acceptance_valid_until: "2027-03-01" };
  const fim = { ...base, status: "encerrado", above_appetite: true };
  assert.ok(naAba("acima", acima, hoje) && !naAba("acima", fim, hoje));
  assert.ok(aceiteVenceLogo(logo, hoje) && !aceiteVenceLogo(longe, hoje));
  assert.ok(naAba("aceitos", longe, hoje) && !naAba("aceitos", base, hoje));
  assert.ok(naAba("encerrados", fim, hoje) && !naAba("abertos", fim, hoje));
  assert.equal(proximoPasso({ ...base, risk_owner_id: null }, hoje).label, "Definir dono");
  assert.equal(proximoPasso({ ...base, due_date: null }, hoje).label, "Ver o que falta");
  // Mesma conta do RISK-03 e da Início: aceite valendo sai do "acima"; aceite vencido volta.
  assert.ok(!naAba("acima", { ...longe, above_appetite: true }, hoje));
  assert.ok(naAba("acima", { ...longe, above_appetite: true, acceptance_valid_until: "2026-12-01" }, hoje));
  assert.equal(cartoes([acima, { ...longe, above_appetite: true }, fim], hoje).acima, 1);
});

test("cartões: aceitos, renovados e pedem ação", () => {
  const aceito2 = { ...base, status: "aceito", acceptance_status: "aprovado", acceptance_valid_until: "2027-01-10", vezes_aceito: 2 };
  const aceito1 = { ...aceito2, acceptance_valid_until: "2027-06-01", vezes_aceito: 1 };
  const semDono = { ...base, risk_owner_id: null };
  const revVencida = { ...base, next_review_at: "2026-07-24" };
  const c = cartoes([base, aceito2, aceito1, semDono, revVencida], hoje);
  assert.deepEqual(c, { abertos: 5, acima: 0, aceitos: 2, renovados: 1, vencemLogo: 1, acao: 2 });
  assert.equal(seloRenovado(aceito2), "aceito 2 vezes");
  assert.equal(seloRenovado(aceito1), null);
  assert.ok(pedeAcao({ ...base, due_date: null }, hoje) && !pedeAcao(aceito1, hoje));
});

test("item 9: tratamento com prazo vencido pede ação; com aceite pedido ou valendo, não", () => {
  const vencido = { ...base, due_date: "2026-01-10" };
  assert.ok(pedeAcao(vencido, hoje));
  assert.equal(proximoPasso(vencido, hoje).label, "Ver o que falta");
  assert.ok(!pedeAcao({ ...vencido, acceptance_status: "pendente" }, hoje));
  assert.ok(!pedeAcao({ ...base, due_date: hoje }, hoje), "vence hoje ainda está no prazo");
});

test("item 91: tratar sem nenhuma ação pede ação e o passo é criar o plano", () => {
  const sem = { ...base, has_plan: false };
  assert.ok(semPlano(sem) && pedeAcao(sem, hoje));
  assert.equal(proximoPasso(sem, hoje).label, "Criar plano");
  assert.equal(proximoPasso({ ...sem, has_plan: true }, hoje).label, "Ver plano");
  // Outra resposta, aceite em curso, encerrado, ou quem não pode saber (nulo): não se aplica.
  for (const r of [{ ...sem, response: "transferir" }, { ...sem, acceptance_status: "pendente" }, { ...sem, status: "encerrado" }, { ...sem, has_plan: null }]) assert.ok(!semPlano(r));
});
