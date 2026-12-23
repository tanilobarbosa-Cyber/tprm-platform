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
  passos,
  passoDaAncora,
  vizinhos,
  resumoRespostas,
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

test("U2: pergunta de entrada e detalhe em texto (migração 061)", () => {
  const gated = { position: 32, domain: "privacidade", na_allowed: false, gate_question: "Há transferência internacional?", detail_label: "Países e mecanismo" };
  assert.deepEqual(missingFor(gated, undefined, 0), ["entrada"]);
  assert.deepEqual(missingFor(gated, { position: 32, answer: "sim", evidence_note: "Cláusulas", na_justification: null }, 1), ["entrada"]);
  // "Não" na entrada encerra: o banco grava N/A com justificativa automática.
  assert.deepEqual(missingFor(gated, { position: 32, answer: "", evidence_note: null, na_justification: null, gate_answer: "nao" }, 0), []);
  assert.deepEqual(missingFor(gated, { position: 32, answer: "", evidence_note: null, na_justification: null, gate_answer: "sim" }, 0), ["resposta"]);
  assert.deepEqual(
    missingFor(gated, { position: 32, answer: "sim", evidence_note: "Cláusulas-padrão", na_justification: null, gate_answer: "sim", detail: "" }, 1),
    ["detalhe"],
  );
  assert.deepEqual(
    missingFor(gated, { position: 32, answer: "sim", evidence_note: "Cláusulas-padrão", na_justification: null, gate_answer: "sim", detail: "EUA, cláusulas" }, 1),
    [],
  );
  // Com entrada "Sim", N/A não vale.
  assert.deepEqual(missingFor(gated, { position: 32, answer: "na", evidence_note: null, na_justification: "texto longo o bastante", gate_answer: "sim" }, 0), ["na_nao_aceito"]);
  // Detalhe só em Sim/Parcial.
  const detail = { position: 11, domain: "dados", na_allowed: true, detail_label: "Países e regiões" };
  assert.deepEqual(missingFor(detail, { position: 11, answer: "nao", evidence_note: null, na_justification: null }, 0), []);
  assert.deepEqual(missingFor(detail, { position: 11, answer: "parcial", evidence_note: "Lista de regiões", na_justification: null, detail: "BR" }, 1), ["detalhe"]);
});

test("mensagens da 061 dizem o mesmo que a tela", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261221000061_pergunta_condicional.sql", import.meta.url), "utf8");
  assert.match(sql, /coalesce\(char_length\(btrim\(x\.detail\)\), 0\) < 3/);
  assert.match(sql, /Pergunta de entrada respondida "Não": /);
});

// UX-14: uma seção por vez.
const SECS = [
  { key: "obrigatorios", title: "Requisitos obrigatórios", positions: [1, 2] },
  { key: "dados", title: "Dados", positions: [3, 4] },
];

test("passos: integração, seções e revisar; sem revisar quando é só leitura", () => {
  assert.deepEqual(passos(SECS, true).map((p) => p.id), ["integracao", "obrigatorios", "dados", "revisar"]);
  assert.deepEqual(passos(SECS, false).map((p) => p.id), ["integracao", "obrigatorios", "dados"]);
});

test("âncora antiga abre o passo certo", () => {
  const l = passos(SECS, true);
  assert.equal(passoDaAncora("#q-4", SECS, l), "dados");
  assert.equal(passoDaAncora("#s-obrigatorios", SECS, l), "obrigatorios");
  assert.equal(passoDaAncora("#revisar", SECS, l), "revisar");
  assert.equal(passoDaAncora("#q-99", SECS, l), null);
  assert.equal(passoDaAncora("#xyz", SECS, l), null);
});

test("vizinhos: Voltar e Próxima nas pontas", () => {
  const l = passos(SECS, true);
  assert.deepEqual([vizinhos(l, "integracao").antes, vizinhos(l, "integracao").depois?.titulo], [null, "Requisitos obrigatórios"]);
  assert.deepEqual([vizinhos(l, "revisar").antes?.id, vizinhos(l, "revisar").depois], ["dados", null]);
});

test("resumo: conta cada resposta e o Não da pergunta de entrada como não se aplica", () => {
  const r = resumoRespostas(
    [
      { position: 1, answer: "sim", evidence_note: null, na_justification: null },
      { position: 2, answer: "parcial", evidence_note: null, na_justification: null },
      { position: 3, answer: "", evidence_note: null, na_justification: null, gate_answer: "nao" },
      { position: 4, answer: "na", evidence_note: null, na_justification: null },
    ],
    3,
  );
  assert.deepEqual(r, { sim: 1, parcial: 1, nao: 0, na: 2, arquivos: 3 });
});
