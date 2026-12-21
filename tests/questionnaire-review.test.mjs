// Unit tests for lib/vendors/questionnaire-review.ts (run: npm test). Synthetic data only.
// Confere também que os mínimos de texto batem com assessment_submit_check (migração 023).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EVIDENCE_NOTE_MIN,
  NA_JUSTIFICATION_MIN,
  buildSections,
  missingFor,
  pendingList,
  sectionProgress,
} from "../lib/vendors/questionnaire-review.ts";

const DOMAIN = { governanca: "Governança", acesso: "Identidade e acesso", dados: "Dados" };
const items = [
  { position: 1, domain: "acesso", mandatory: true, na_allowed: false },
  { position: 2, domain: "acesso", na_allowed: true },
  { position: 3, domain: "governanca", na_allowed: true },
  { position: 4, domain: "dados", na_allowed: false },
];

test("mínimos de texto iguais aos da migração 023", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261205000023_questionnaire_evidence_files.sql", import.meta.url), "utf8");
  assert.match(sql, new RegExp(`char_length\\(x\\.evidence_note\\), 0\\) < ${EVIDENCE_NOTE_MIN}\\)`));
  assert.match(sql, new RegExp(`char_length\\(x\\.na_justification\\), 0\\) < ${NA_JUSTIFICATION_MIN}\\)`));
});

test("o que falta em cada tipo de resposta", () => {
  const it = items[1];
  assert.deepEqual(missingFor(it, undefined, 0), ["resposta"]);
  assert.deepEqual(missingFor(it, { position: 2, answer: "sim", evidence_note: "", na_justification: null }, 0), ["o_que_comprova", "arquivo"]);
  assert.deepEqual(missingFor(it, { position: 2, answer: "parcial", evidence_note: "Política v3", na_justification: null }, 0), ["arquivo"]);
  assert.deepEqual(missingFor(it, { position: 2, answer: "sim", evidence_note: "Política v3", na_justification: null }, 1), []);
  assert.deepEqual(missingFor(it, { position: 2, answer: "na", evidence_note: null, na_justification: "curto" }, 0), ["justificativa"]);
  assert.deepEqual(missingFor(it, { position: 2, answer: "na", evidence_note: null, na_justification: "Não usamos nuvem pública" }, 0), []);
  assert.deepEqual(missingFor(it, { position: 2, answer: "nao", evidence_note: null, na_justification: null }, 0), []);
  // espaços não contam como texto
  assert.deepEqual(missingFor(it, { position: 2, answer: "sim", evidence_note: "     ", na_justification: null }, 1), ["o_que_comprova"]);
});

test("N/A em controle que não aceita N/A aparece como pendência", () => {
  assert.deepEqual(missingFor(items[0], { position: 1, answer: "na", evidence_note: null, na_justification: "Justificativa longa o bastante" }, 0), ["na_nao_aceito"]);
});

test("obrigatórios primeiro, depois um bloco por domínio na ordem da lista", () => {
  const s = buildSections(items, DOMAIN);
  assert.deepEqual(s.map((x) => [x.key, x.positions]), [["obrigatorios", [1]], ["governanca", [3]], ["acesso", [2]], ["dados", [4]]]);
  assert.deepEqual(buildSections([{ position: 9, domain: "novo" }], DOMAIN).map((x) => x.title), ["novo"]);
});

test("progresso conta só o que está pronto para enviar", () => {
  const s = buildSections(items, DOMAIN);
  const answers = [
    { position: 2, answer: "sim", evidence_note: "Relatório", na_justification: null },
    { position: 3, answer: "nao", evidence_note: null, na_justification: null },
  ];
  const files = (p) => (p === 2 ? 0 : 0);
  assert.deepEqual(sectionProgress(s[2], items, answers, files), { done: 0, total: 1 });
  assert.deepEqual(sectionProgress(s[2], items, answers, () => 1), { done: 1, total: 1 });
  assert.deepEqual(sectionProgress(s[1], items, answers, files), { done: 1, total: 1 });
});

test("lista de pendências na ordem da tela; vazia quando pronto", () => {
  const s = buildSections(items, DOMAIN);
  const answers = [{ position: 2, answer: "sim", evidence_note: "", na_justification: null }];
  const p = pendingList(items, answers, () => 0, s);
  assert.deepEqual(p.map((x) => x.position), [1, 3, 2, 4]);
  assert.deepEqual(p.find((x) => x.position === 2).missing, ["o_que_comprova", "arquivo"]);
  const all = items.map((i) => ({ position: i.position, answer: "nao", evidence_note: null, na_justification: null }));
  assert.deepEqual(pendingList(items, all, () => 0, s), []);
});
