// UX-17h5: Visitantes da demo (página 38). Dados sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { conviteValeAte, faltam, ultimoAcesso } from "../lib/datas.ts";
import { abaDosVisitantes, separarVisitantes, textoConvite } from "../lib/visitantes.ts";

const v = (status) => ({ email: `${status}@example.com`, display_name: status, status, access_expires_at: null, last_access: null, invited_at: "2026-12-23T12:00:00Z" });
// 23/12/2026, 22h de Brasília (já é 24/12 em UTC).
const agora = new Date("2026-12-24T01:00:00Z");

test("dias que faltam contam no calendário de Brasília", () => {
  assert.equal(faltam("2026-12-24T02:00:00Z", agora), "Termina hoje");
  assert.equal(faltam("2026-12-24T15:00:00Z", agora), "Falta 1 dia");
  assert.equal(faltam("2027-01-22T15:00:00Z", agora), "Faltam 30 dias");
});

test("último acesso: nunca, hoje, ontem ou a data", () => {
  assert.equal(ultimoAcesso(null, agora), "Nunca entrou");
  assert.equal(ultimoAcesso("2026-12-23T12:00:00Z", agora), "Hoje");
  assert.equal(ultimoAcesso("2026-12-23T01:00:00Z", agora), "Ontem");
  assert.equal(ultimoAcesso("2026-12-19T12:00:00Z", agora), "19/12/2026");
});

test("cada visitante cai em uma aba; o convite vencido fica com os abertos", () => {
  const s = separarVisitantes([v("ativo"), v("encerrado"), v("convite_aberto"), v("convite_vencido")]);
  assert.deepEqual([s.acesso.length, s.convites.length, s.encerrados.length], [1, 2, 1]);
  assert.equal(abaDosVisitantes("convites"), "convites");
  assert.equal(abaDosVisitantes("outra"), "acesso");
});

test("mensagem do convite: endereço, prazo e dias de acesso, com a marca atual", () => {
  const t = textoConvite({ nome: "Ana", email: "ana@example.com", dias: 1, valeAte: conviteValeAte("2026-12-23T12:00:00Z"), origem: "https://demo.example.com" });
  assert.equal(conviteValeAte("2026-12-23T12:00:00Z"), "30/12/2026");
  assert.match(t, /https:\/\/demo\.example\.com\/visitante\/entrar/);
  assert.match(t, /vale até 30\/12\/2026/);
  assert.match(t, /você tem 1 dia para/);
  assert.match(t, /Centerline/);
  assert.doesNotMatch(t, /Plataforma TPRM/);
});
