// Unit tests for lib/vendors/scorecard-model.ts (run: npm test). Synthetic data only.
// Confere também que a tela lê os mesmos pesos de fábrica que a migração 018 grava.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bandRanges, decisionModelLine, domainRows, lastChange, modelChecks, shortHash, weightDistribution } from "../lib/vendors/scorecard-model.ts";

const sql = readFileSync(new URL("../supabase/migrations/20261205000018_vendor_scorecard.sql", import.meta.url), "utf8");
const seedDomains = [...sql.matchAll(/\('([a-z]+)', (\d+), '(seguranca|privacidade)'\)/g)].map((m) => ({ id: m[1], weight: Number(m[2]), dimension: m[3] }));
const seedGrades = [...sql.matchAll(/\('([A-E])', (\d+)\)/g)].map((m) => ({ id: m[1], min_score: Number(m[2]) }));
const verdicts = [
  { id: "aprovado", label: "Aprovado", rank: 1, min_score: 86, requires_plan: false },
  { id: "condicional_b", label: "Condicional B", rank: 2, min_score: 71, requires_plan: false },
  { id: "condicional_a", label: "Condicional A", rank: 3, min_score: 51, requires_plan: true },
  { id: "vetado", label: "Vetado", rank: 4, min_score: 0, requires_plan: false },
];
const controls = [
  { code: "TP-IAM-01", title: "MFA administrativo", domain: "acesso", weight: 5, active: true },
  { code: "TP-IAM-02", title: "Revisão de acesso", domain: "acesso", weight: 4, active: true },
  { code: "TP-VUL-01", title: "Gestão de vulnerabilidades", domain: "vulnerabilidades", weight: 4, active: true },
  { code: "TP-OLD-01", title: "Controle inativo", domain: "acesso", weight: 1, active: false },
];

test("migração 018: 14 domínios que somam 100 e cinco faixas de conceito", () => {
  assert.equal(seedDomains.length, 14);
  assert.equal(seedDomains.reduce((s, d) => s + d.weight, 0), 100);
  assert.deepEqual(seedGrades.map((g) => g.id), ["A", "B", "C", "D", "E"]);
});

test("modelo de fábrica passa nas conferências, menos a régua única (069)", () => {
  const checks = modelChecks(seedDomains, seedGrades, verdicts, controls);
  assert.deepEqual(checks.map((c) => c.ok), [true, true, true, true, false]);
  assert.match(checks[4].text, /Régua única pendente: conceito A 90, B 80, C 60; vereditos 86, 71, 51/);
  const aligned = seedGrades.map((g) => ({ ...g, min_score: { A: 86, B: 71, C: 51, D: 31, E: 0 }[g.id] }));
  assert.ok(modelChecks(seedDomains, aligned, verdicts, controls).every((c) => c.ok));
});

test("conferência acusa soma diferente de 100, faixa fora de ordem e domínio sem peso", () => {
  const domains = seedDomains.map((d) => (d.id === "vulnerabilidades" ? { ...d, weight: 0 } : d));
  const grades = seedGrades.map((g) => (g.id === "B" ? { ...g, min_score: 95 } : g));
  const v = verdicts.map((x) => (x.id === "vetado" ? { ...x, min_score: 10 } : x));
  const checks = modelChecks(domains, grades, v, controls);
  assert.deepEqual(checks.map((c) => c.ok), [false, false, false, false, false]);
  assert.match(checks[0].text, /94/);
  assert.match(checks[3].text, /vulnerabilidades/);
});

test("linhas por domínio: maior peso primeiro, só controles ativos, fração do total", () => {
  const rows = domainRows(seedDomains, controls);
  assert.deepEqual(rows.slice(0, 3).map((r) => r.id), ["acesso", "incidentes", "privacidade"]);
  const acesso = rows.find((r) => r.id === "acesso");
  assert.deepEqual(acesso.controls.map((c) => c.code), ["TP-IAM-01", "TP-IAM-02"]);
  assert.equal(acesso.share, 0.12);
});

test("distribuição dos pesos de criticidade ignora controle inativo", () => {
  assert.deepEqual(weightDistribution(controls), { 1: 0, 2: 0, 3: 0, 4: 2, 5: 1 });
});

test("faixas viram intervalos de nota", () => {
  const r = bandRanges(verdicts);
  assert.deepEqual(r.map((x) => [x.id, x.min_score, x.max]), [["aprovado", 86, 100], ["condicional_b", 71, 85], ["condicional_a", 51, 70], ["vetado", 0, 50]]);
});

test("última mudança é a data mais recente entre as tabelas", () => {
  assert.equal(lastChange([{ updated_at: "2026-12-05T10:00:00Z" }], [{ updated_at: "2026-12-09T08:00:00Z" }, { updated_at: null }]), "2026-12-09T08:00:00Z");
  assert.equal(lastChange([], [{}]), null);
});

test("2.2: linha do modelo da decisão diz versão, hash e quando não confere", () => {
  const sha = "a".repeat(64);
  assert.equal(shortHash(sha), "aaaaaaaaaaaa");
  assert.equal(shortHash(null), "–");
  assert.match(decisionModelLine({}).text, /anterior ao versionamento/);
  const ok = decisionModelLine({ model_version: "M-2026-01", config_sha256: sha, model_hash_ok: true });
  assert.equal(ok.tone, "muted");
  assert.match(ok.text, /M-2026-01 · hash aaaaaaaaaaaa, conferido/);
  const bad = decisionModelLine({ model_version: "M-2026-01", config_sha256: sha, model_hash_ok: false });
  assert.equal(bad.tone, "warning");
  assert.match(bad.text, /não confere/);
});

test("2.2: a migração 065 congela M-2026-01 e grava versão e hash pelo banco", () => {
  const m = readFileSync(new URL("../supabase/migrations/20261222000065_versao_modelo_decisao.sql", import.meta.url), "utf8");
  assert.match(m, /'M-2026-01'/);
  assert.match(m, /before insert on public\.vendor_decisions/);
  assert.match(m, /before update on public\.vendor_decisions/);
  assert.match(m, /grant select on public\.scorecard_models to authenticated/);
  assert.doesNotMatch(m, /grant (insert|update|delete)[^;]*scorecard_models/);
});

test("2.3: avisos da ficha da decisão", async () => {
  const { sheetWarnings, personLine } = await import("../lib/vendors/decision-sheet.ts");
  const base = {
    decision: { model_version: "M-2026-01", model_hash_ok: true, computed_verdict: "aprovado" },
    decided_by: { name: "Analista Sint", role: "analyst", frozen: true },
    approved_by: null,
    model_now: { version: "M-2026-01", registered_sha256: "a", current_sha256: "a", matches: true },
    model_changed: false,
    snapshot: {},
    preview: { final_score: 90, grade: "A", computed_verdict: "aprovado", rule_version: "I3-v2.4" },
  };
  assert.deepEqual(sheetWarnings(base), []);
  assert.match(sheetWarnings({ ...base, model_changed: true })[0].text, /mudou depois/);
  assert.match(sheetWarnings({ ...base, model_changed: true, model_now: { ...base.model_now, version: "M-2027-01" } })[0].text, /hoje vale M-2027-01/);
  assert.match(sheetWarnings({ ...base, decision: { ...base.decision, model_version: null } })[0].text, /anterior ao versionamento/);
  assert.match(sheetWarnings({ ...base, decision: { ...base.decision, model_hash_ok: false } })[0].text, /não conferia/);
  assert.match(sheetWarnings({ ...base, preview: { ...base.preview, computed_verdict: "vetado" } })[0].text, /prévia/);
  assert.match(sheetWarnings({ ...base, decided_by: { ...base.decided_by, frozen: false } })[0].text, /nome mostrado é o de hoje/);
  assert.equal(personLine(base.decided_by, { analyst: "Analista" }), "Analista Sint · Analista");
  assert.equal(personLine({ name: "X", role: null, frozen: false }, {}), "X · nome atual");
  assert.equal(personLine(null, {}), "–");
});

test("2.4: proposta de versão nova do modelo (conferências antes do envio)", async () => {
  const { applyChanges, changesFromForm, modelDiff, proposalProblems } = await import("../lib/vendors/model-proposal.ts");
  const current = {
    domains: Object.fromEntries(seedDomains.map((d) => [d.id, { weight: d.weight, dimension: d.dimension, critical: ["acesso", "criptografia", "incidentes", "privacidade"].includes(d.id) }])),
    grades: Object.fromEntries(seedGrades.map((g) => [g.id, g.min_score])),
    verdicts: Object.fromEntries(verdicts.map((v) => [v.id, { rank: v.rank, min_score: v.min_score, requires_plan: v.requires_plan }])),
  };
  // Fábrica (A 90, B 80, C 60) está fora da régua única (069): só a régua acusa.
  assert.equal(proposalProblems(current).length, 1);
  assert.match(proposalProblems(current)[0], /Régua única/);
  const aligned = applyChanges(current, { grades: { A: 86, B: 71, C: 51, D: 31 } });
  assert.deepEqual(proposalProblems(aligned), []);
  // Proposta da demo (M-2026-02): Vulnerabilidades 10 e Privacidade 14, compensados em Governança, Saída, IA e Pessoas.
  const form = { w_vulnerabilidades: "10", w_privacidade: "14", w_governanca: "5", w_saida: "3", w_ia: "3", w_pessoas: "3", g_A: "90" };
  const ch = changesFromForm(current, (n) => form[n] ?? null);
  assert.deepEqual(ch, { domains: { vulnerabilidades: 10, privacidade: 14, governanca: 5, saida: 3, ia: 3, pessoas: 3 } });
  const next = applyChanges(aligned, ch);
  assert.deepEqual(proposalProblems(next), []);
  assert.equal(modelDiff(aligned, next).length, 6);
  assert.equal(current.domains.vulnerabilidades.weight, 6, "não altera o modelo de partida");
  assert.match(proposalProblems(applyChanges(current, { domains: { vulnerabilidades: 10 } }))[0], /somar 100 \(soma agora: 104\)/);
  assert.match(proposalProblems(applyChanges(current, { domains: { acesso: 0, governanca: 20 } })).join(" "), /crítico não pode ter peso 0 \(acesso\)/);
  assert.match(proposalProblems(applyChanges(current, { grades: { B: 95 } })).join(" "), /conceito fora de ordem/);
  assert.match(proposalProblems(applyChanges(current, { verdicts: { condicional_a: 75 } })).join(" "), /veredito fora de ordem/);
});

test("2.6: parâmetros do modelo na proposta, com limites (migração 070)", async () => {
  const { applyChanges, changesFromForm, modelDiff, proposalProblems } = await import("../lib/vendors/model-proposal.ts");
  const base = {
    domains: Object.fromEntries(seedDomains.map((d) => [d.id, { weight: d.weight }])),
    grades: { A: 86, B: 71, C: 51, D: 31, E: 0 },
    verdicts: Object.fromEntries(verdicts.map((v) => [v.id, { rank: v.rank, min_score: v.min_score }])),
    params: { sim_sem_evidencia_score: 50, evidence_min_pct: 60, coverage_min_pct: 70 },
  };
  const form = { p_sim_sem_evidencia_score: "40", p_evidence_min_pct: "60", p_coverage_min_pct: "75" };
  const ch = changesFromForm(base, (n) => form[n] ?? null);
  assert.deepEqual(ch, { params: { sim_sem_evidencia_score: 40, coverage_min_pct: 75 } });
  const next = applyChanges(base, ch);
  assert.deepEqual(proposalProblems(next), []);
  assert.deepEqual(modelDiff(base, next).map((r) => [r.section, r.key, r.from, r.to]), [["params", "sim_sem_evidencia_score", 50, 40], ["params", "coverage_min_pct", 70, 75]]);
  assert.match(proposalProblems(applyChanges(base, { params: { sim_sem_evidencia_score: 80 } })).join(" "), /"Sim" sem evidência vai de 0 a 75/);
  assert.match(proposalProblems(applyChanges(base, { params: { evidence_min_pct: 40 } })).join(" "), /Mínimo de evidência \(%\) vai de 50 a 100/);
  assert.equal(base.params.sim_sem_evidencia_score, 50, "não altera o modelo de partida");
  // Versão sem params (modelo antigo na tela): nada quebra.
  const { params: _p, ...old } = base;
  assert.deepEqual(changesFromForm(old, (n) => form[n] ?? null), {});
});

test("2.4: a migração 067 só deixa CISO propor e comitê decidir, e ninguém grava pela API", () => {
  const m = readFileSync(new URL("../supabase/migrations/20261223000067_proposta_versao_modelo.sql", import.meta.url), "utf8");
  assert.match(m, /has_mfa\(\) and public\.app_role\(\) = 'ciso'/);
  assert.match(m, /has_mfa\(\) and public\.app_role\(\) = 'committee'/);
  assert.match(m, /quem propôs não decide/);
  assert.match(m, /grant select on public\.scorecard_model_proposals to authenticated/);
  assert.doesNotMatch(m, /grant (insert|update|delete)[^;]*scorecard_model_proposals/);
});

test("peso que valeu: só domínios com nota dividem o peso (etapa 4 cancelada)", async () => {
  const { effectiveWeights } = await import("../lib/vendors/decision-sheet.ts");
  const w = effectiveWeights([
    { domain: "acesso", weight: 12, score: 80 },
    { domain: "pessoas", weight: 4, score: 100 },
    { domain: "governanca", weight: 8, score: 60 },
    { domain: "desenvolvimento", weight: 4, score: null },
    { domain: "ia", weight: 0, score: 90 },
  ]);
  assert.equal(w.acesso, 50);
  assert.ok(Math.abs(w.pessoas - 100 / 6) < 1e-9);
  assert.ok(Math.abs(w.governanca - 100 / 3) < 1e-9);
  assert.equal(w.desenvolvimento, null);
  assert.equal(w.ia, null);
  assert.deepEqual(effectiveWeights([{ domain: "x", weight: 5, score: null }]), { x: null });
});

test("UX-17h3: abas, pesos à vista e uso da versão", async () => {
  const { abaDoModelo, pesosPrincipais, textoUso } = await import("../lib/vendors/scorecard-model.ts");
  assert.equal(abaDoModelo(undefined), "em-uso");
  assert.equal(abaDoModelo("versoes"), "versoes");
  assert.equal(abaDoModelo("<script>"), "em-uso");
  const p = pesosPrincipais(domainRows(seedDomains, controls));
  assert.equal(p.principais.length, 9);
  assert.equal(p.outros.length, 5);
  assert.equal(p.principais.reduce((s, d) => s + d.weight, 0) + p.somaOutros, 100, "nenhum peso some da tela");
  assert.equal(textoUso(null), "");
  assert.match(textoUso(0), /Nenhuma/);
  assert.equal(textoUso(1), "Usada em 1 decisão.");
  assert.equal(textoUso(15), "Usada em 15 decisões.");
});

test("UX-17h4: efeito da proposta em números", async () => {
  const { notaExata, resumoSimulacao, textoMudam } = await import("../lib/vendors/model-proposal.ts");
  const r = (a, b, va, vb) => ({ vendor_id: "x", vendor_name: "Sintético", assessment_id: "y", score_now: a, score_new: b, verdict_now: va, verdict_new: vb });
  assert.deepEqual(resumoSimulacao([]), { total: 0, mudam: 0, sobem: 0, caem: 0 });
  assert.deepEqual(
    resumoSimulacao([r(85.9, 86, "condicional_b", "aprovado"), r(90, 88.5, "aprovado", "aprovado"), r(70, 70, "condicional_a", "condicional_a"), r(null, null, "inconclusivo", "inconclusivo")]),
    { total: 4, mudam: 1, sobem: 1, caem: 1 },
  );
  assert.equal(textoMudam(0, 15), "Nenhum de 15 fornecedores");
  assert.equal(textoMudam(1, 1), "1 de 1 fornecedor");
  assert.equal(notaExata(85.95), "85,95");
  assert.equal(notaExata(null), "sem nota");
});
