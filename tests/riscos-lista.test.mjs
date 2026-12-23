import { test } from "node:test";
import assert from "node:assert/strict";
import { aceiteVenceLogo, naAba, proximoPasso, resumo, textoResposta } from "../lib/riscos/lista.ts";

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
  assert.ok(naAba("encerrados", fim, hoje) && !naAba("abertos", fim, hoje));
  assert.equal(proximoPasso({ ...base, risk_owner_id: null }, hoje).label, "Definir dono");
  assert.equal(resumo([base, acima, fim]), "2 riscos abertos, 1 acima do apetite");
  assert.equal(resumo([acima]), "1 risco aberto, 1 acima do apetite");
});
