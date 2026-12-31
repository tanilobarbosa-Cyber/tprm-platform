import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ADEQUADOS, PAISES } from "../lib/privacy/paises.ts";
import { TRANSFER_MECHANISMS, DATA_DESTINATIONS, ROPA_STATUS } from "../lib/privacy/ropa.ts";
import { guardaSemFim } from "../lib/privacy/ropa-nova.ts";
import { naAba, acaoDaLinha, proximoPassoRopa, situacaoTriagem, textoRevisao, transferenciaPendente } from "../lib/privacy/ropa-lista.ts";

const sql = readFileSync(new URL("../supabase/migrations/20261231000105_operacoes_ropa.sql", import.meta.url), "utf8");
const lista = (nome) => sql.match(new RegExp(`${nome} constant text\\[\\] := string_to_array\\('([^']+)'`))[1].split(",").sort();
const check = (nome) => [...sql.match(new RegExp(`add constraint ${nome}[\\s\\S]*?;`))[0].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();

test("países, mecanismos, destinos e status da tela são os do banco", () => {
  assert.deepEqual(Object.keys(PAISES).sort(), lista("c_countries"));
  assert.deepEqual([...ADEQUADOS].sort(), lista("c_adequate"));
  assert.deepEqual(Object.keys(TRANSFER_MECHANISMS).sort(), check("processing_activities_mechanism_check"));
  assert.deepEqual(Object.keys(DATA_DESTINATIONS).sort(), check("processing_activities_destination_check"));
  assert.deepEqual(Object.keys(ROPA_STATUS).sort(), check("processing_activities_status_check"));
  assert.ok(!("BR" in PAISES));
});

test("guarda precisa de um fim", () => {
  for (const t of ["Para sempre", "indeterminado.", "por prazo indeterminado", "Permanente", "não sei"]) assert.equal(guardaSemFim(t), true, t);
  for (const t of ["5 anos após o fim do contrato", "Enquanto durar o contrato por prazo indeterminado e mais 5 anos", "6 meses"]) assert.equal(guardaSemFim(t), false, t);
});

test("não sei é pendência, não é diferente", () => {
  const t = (x) => transferenciaPendente({ international_transfer: true, transfer_country_codes: ["US"], transfer_mechanism: "clausulas_padrao", ...x });
  assert.equal(t({}), false);
  assert.equal(t({ international_transfer: null }), true);
  assert.equal(t({ international_transfer: false, transfer_country_codes: null, transfer_mechanism: null }), false);
  assert.equal(t({ transfer_mechanism: "nao_sei" }), true);
  assert.equal(t({ transfer_country_codes: null }), true);
});

test("triagem anterior à mudança não vale mais", () => {
  const c = (d) => ({ status: "concluida", concluded_at: d });
  assert.equal(situacaoTriagem(null, []), "nenhuma");
  assert.equal(situacaoTriagem(null, [c("2026-12-01T10:00:00Z")]), "concluida");
  assert.equal(situacaoTriagem("2026-12-02T10:00:00Z", [c("2026-12-01T10:00:00Z")]), "mudou");
  assert.equal(situacaoTriagem("2026-12-02T10:00:00Z", [c("2026-12-01T10:00:00Z"), { status: "rascunho", concluded_at: null }]), "rascunho");
  assert.equal(situacaoTriagem("2026-12-02T10:00:00Z", [c("2026-12-01T10:00:00Z"), c("2026-12-03T10:00:00Z")]), "concluida");
});

test("lista e próximo passo: mudança, transferência, risco e planejada", () => {
  const hoje = "2026-12-31";
  const fmt = (x) => x;
  const pode = { editar: true, triagem: true };
  const o = (x) => ({ status: "ativa", reviewed_at: "2026-12-01", has_sensitive: false, has_children: false, triagem: "concluida", legal_basis: "obrigacao_legal", lia_ref: null, consent_evidence: null, ...x });
  assert.equal(textoRevisao(o({ triagem: "mudou" }), hoje, fmt).texto, "Mudou, pede nova triagem");
  assert.match(proximoPassoRopa(o({ triagem: "mudou", mudanca: "base legal" }), hoje, pode, fmt).texto, /base legal/);
  assert.equal(naAba("revisar", o({ transferenciaPendente: true }), hoje), true);
  assert.equal(acaoDaLinha(o({ transferenciaPendente: true }), hoje, pode).ancora, "?editar=1#transferencia");
  assert.equal(proximoPassoRopa(o({ transferenciaPendente: true }), hoje, pode, fmt).titulo, "Definir a transferência internacional");
  const risco = { id: "r1", nivel: "Crítico", nota: 20 };
  assert.equal(proximoPassoRopa(o({ risco }), hoje, pode, fmt).titulo, "Tratar o risco crítico aberto");
  assert.equal(proximoPassoRopa(o({}), hoje, pode, fmt).titulo, "Em dia");
  assert.equal(proximoPassoRopa(o({ status: "planejada", triagem: "nenhuma" }), hoje, pode, fmt).titulo, "Fazer a triagem de RIPD");
  assert.equal(proximoPassoRopa(o({ status: "planejada", reviewed_at: null }), hoje, pode, fmt).titulo, "Avisar quando o uso começar");
  assert.equal(textoRevisao(o({ status: "encerrada", transferenciaPendente: true, triagem: "mudou" }), hoje, fmt).texto, "Encerrada");
});
