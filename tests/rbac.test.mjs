// Unit tests for lib/rbac.ts (run: npm test). Garante que a tela espelha o banco: a lista de
// papéis da interface tem de ser igual à da função SQL da migração.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { VENDOR_CONTACT_READERS, canReadVendorContacts } from "../lib/rbac.ts";

const rolesInSqlFunction = (file, fn) => {
  const sql = readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8");
  const body = sql.slice(sql.indexOf(`function public.${fn}()`));
  const list = body.match(/app_role\(\) in \(([^)]*)\)/)[1];
  return list.split(",").map((r) => r.trim().replace(/'/g, "")).sort();
};

test("contatos do portal: interface igual à can_read_vendor_contacts() da 038", () => {
  assert.deepEqual([...VENDOR_CONTACT_READERS].sort(), rolesInSqlFunction("20261209000038_rbac_contatos.sql", "can_read_vendor_contacts"));
});

test("contatos do portal: só analista, admin e Encarregado", () => {
  for (const r of ["admin", "analyst", "dpo"]) assert.equal(canReadVendorContacts(r), true, r);
  for (const r of ["risk_owner", "ciso", "committee", "visitante", null, undefined, ""]) assert.equal(canReadVendorContacts(r), false, String(r));
});

test("vendors: a lista de colunas da tela não inclui o e-mail de contato (039)", async () => {
  const { VENDOR_COLUMNS, PROTECTED_CONTACT_COLUMNS } = await import("../lib/vendors/columns.ts");
  const cols = VENDOR_COLUMNS.split(", ");
  assert.ok(!cols.includes("contact_email"));
  assert.ok(!cols.includes("*"));
  assert.equal(new Set(cols).size, cols.length, "coluna repetida");
  assert.ok(PROTECTED_CONTACT_COLUMNS.includes("vendors.contact_email"));
});

test("039: a migração tira da leitura direta as colunas de contato", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261209000039_rbac_contato_avaliacao.sql", import.meta.url), "utf8");
  assert.match(sql, /table_name = 'vendors'\s+and column_name not in \('contact_email'\)/);
  assert.match(sql, /table_name = 'assessments'\s+and column_name not in \('contact_name', 'contact_email', 'token_hash'\)/);
  assert.match(sql, /public\.can_read_vendor_contacts\(\) and a\.id = any\(p_ids\)/);
});

test("menu de Configuração: o dono de risco não vê; CISO e comitê veem (controles obrigatórios)", async () => {
  const { CONFIG_MENU_ROLES } = await import("../lib/rbac.ts");
  assert.ok(!CONFIG_MENU_ROLES.includes("risk_owner"));
  for (const r of ["admin", "analyst", "ciso", "committee", "dpo"]) assert.ok(CONFIG_MENU_ROLES.includes(r), r);
});

test("040: as 15 tabelas ligadas ao fornecedor trocam is_member() pela leitura com escopo", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261209000040_escopo_dono_risco.sql", import.meta.url), "utf8");
  const tables = ["vendors", "assessments", "answer_evidence_files", "evidence_files", "external_scans", "findings",
    "vendor_decisions", "remediation_actions", "assessment_answers", "answer_reviews", "vendor_risks", "finding_risks",
    "risk_acceptances", "acceptance_approvals", "risk_acceptance_letters"];
  for (const t of tables) assert.match(sql, new RegExp(`\\('${t}',\\s+'\\(select public\\.sees_all_vendors\\(\\)\\) or `), t);
  // O dono de risco é o único papel com escopo: os demais continuam vendo tudo.
  assert.match(sql, /public\.is_member\(\) and public\.app_role\(\) <> 'risk_owner'/);
});

test("indicadores: quem vê o detalhe na tela é igual à privacy_indicator_detail() vigente (043, auditor na 064)", async () => {
  const { INDICATOR_DETAIL_READERS } = await import("../lib/indicators/catalog.ts");
  const { readdirSync } = await import("node:fs");
  const dir = new URL("../supabase/migrations/", import.meta.url);
  // a última migração que recria a função é a que vale
  const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
    .map((f) => readFileSync(new URL(f, dir), "utf8"))
    .filter((t) => /function public\.privacy_indicator_detail\(/i.test(t)).at(-1);
  const body = sql.slice(sql.search(/function public\.privacy_indicator_detail\(/i));
  const list = body.match(/v_role in \(([^)]*)\)/)[1].split(",").map((r) => r.trim().replace(/'/g, "")).sort();
  assert.deepEqual([...INDICATOR_DETAIL_READERS].sort(), list);
});

test("indicadores: CISO e comitê veem só os números (decisão de 09/12)", async () => {
  const { canSeeIndicatorDetail } = await import("../lib/indicators/catalog.ts");
  for (const r of ["ciso", "committee", null, undefined, ""]) assert.equal(canSeeIndicatorDetail(r), false, String(r));
  for (const r of ["admin", "analyst", "dpo", "risk_owner"]) assert.equal(canSeeIndicatorDetail(r), true, r);
});

test("indicadores: o CSV neutraliza fórmula e usa vírgula decimal", async () => {
  const { indicatorsCsv } = await import("../lib/indicators/catalog.ts");
  const csv = indicatorsCsv([{ code: "PRIV-02", name: "=HYPERLINK(\"x\")", unit: "percentual", direction: "min", value: 12.5, denominator: 8, critical_value: 1, target: 10, target_critical: 0, status: "vermelho", formula_version: 1, ref_date: "2026-12-09", scope: "tudo" }]);
  assert.ok(!/;=HYPERLINK/.test(csv), "fórmula não neutralizada");
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /12,5/);
});

test("indicadores de TPRM e Riscos: CISO e comitê veem o detalhe; a 045 só exige is_member()", async () => {
  const { canSeeDetail } = await import("../lib/indicators/catalog.ts");
  for (const r of ["admin", "analyst", "dpo", "risk_owner", "ciso", "committee", "visitante"]) {
    assert.equal(canSeeDetail("TPRM-01", r), true, r);
    assert.equal(canSeeDetail("RISK-05", r), true, r);
  }
  for (const r of [null, undefined, ""]) assert.equal(canSeeDetail("RISK-05", r), false, String(r));
  assert.equal(canSeeDetail("PRIV-02", "ciso"), false);
  const sql = readFileSync(new URL("../supabase/migrations/20261209000045_indicadores_tprm_riscos.sql", import.meta.url), "utf8");
  const body = sql.slice(sql.indexOf("function public.tprm_risk_indicator_detail("));
  assert.match(body, /if v_role is null or not coalesce\(public\.is_member\(\), false\) then/);
  assert.doesNotMatch(body.slice(0, 800), /v_role in \(/);
});

test("indicadores: catálogo com 31 códigos únicos (TPRM-11 na 071), todos com objetivo e semeados nas migrações", async () => {
  const { INDICATOR_GROUPS, INDICATOR_OBJECTIVE, INDICATOR_CODE } = await import("../lib/indicators/catalog.ts");
  const codes = INDICATOR_GROUPS.flatMap((g) => g.blocks.flatMap((b) => [...b.codes]));
  assert.equal(codes.length, 31);
  assert.equal(new Set(codes).size, 31);
  const seeded = ["20261209000043_indicadores_privacidade.sql", "20261209000045_indicadores_tprm_riscos.sql", "20261223000071_revisao_modelo.sql"]
    .map((f) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8"))
    .join("\n");
  for (const c of codes) {
    assert.ok(INDICATOR_OBJECTIVE[c], `sem objetivo: ${c}`);
    assert.ok(INDICATOR_CODE.test(c), `código fora do padrão: ${c}`);
    assert.match(seeded, new RegExp(`\\('${c}', '`), `não semeado: ${c}`);
  }
});

test("indicadores: meta do recorte crítico é sempre um teto, mesmo em indicador de mínimo", async () => {
  const { formatTarget, formatValue } = await import("../lib/indicators/catalog.ts");
  assert.equal(formatTarget({ unit: "percentual", direction: "min", target: 100, target_critical: 0 }), "≥ 100%; crítico fora ≤ 0");
  assert.equal(formatTarget({ unit: "contagem", direction: "max", target: 0, target_critical: 0 }), "≤ 0; crítico fora ≤ 0");
  assert.equal(formatValue({ code: "TPRM-10", unit: "dias", value: 0, denominator: 1 }).sub, "1 decisão");
  assert.equal(formatValue({ code: "PRIV-10", unit: "dias", value: 3, denominator: 2 }).sub, "2 triagens");
});

test("indicadores (redesenho): ordem por gravidade, tendência e linha da meta", async () => {
  const { bySeverity, trendOf, metaLine, summarize } = await import("../lib/indicators/catalog.ts");
  const row = (code, status, critical_value, value, target = 0, extra = {}) => ({
    code, name: code, unit: "contagem", direction: "max", value, denominator: null, critical_value, target,
    target_critical: 0, status, formula_version: 1, ref_date: "2026-12-16", scope: "empresa", ...extra,
  });
  const rows = [row("A", "verde", 0, 0), row("B", "vermelho", 1, 9), row("C", "vermelho", 7, 7), row("D", "amarelo", 0, 2), row("E", "vermelho", 1, 2)];
  assert.deepEqual([...rows].sort(bySeverity).map((r) => r.code), ["C", "B", "E", "D", "A"]);
  assert.deepEqual(summarize(rows), { red: 3, amber: 1, green: 1, other: 0 });

  const s = (d, v) => ({ code: "C", ref_date: `2026-12-${d}`, value: v, denominator: null });
  assert.equal(trendOf(rows[2], [s(10, 9), s(11, 8), s(12, 7)]).label, "Melhorando");
  assert.equal(trendOf(rows[2], [s(12, 9), s(10, 7), s(11, 8)]).label, "Piorando");
  assert.equal(trendOf(rows[2], [s(10, 7), s(11, 7), s(12, 7)]).label, "Estável");
  assert.equal(trendOf(rows[2], [s(10, 7)]).label, "Poucos dias");
  const pct = { unit: "percentual", direction: "min" };
  assert.equal(trendOf(pct, [{ ...s(10, 1), denominator: 4 }, { ...s(11, 2), denominator: 4 }, { ...s(12, 3), denominator: 4 }]).label, "Melhorando");

  assert.equal(metaLine(rows[2]), "Meta ≤ 0 · 7 críticos fora");
  assert.equal(metaLine(rows[1]), "Meta ≤ 0 · 1 crítico fora");
  assert.equal(metaLine({ ...rows[0], target_critical: null }), "Meta ≤ 0");
});

test("047: a foto diária não é lida pelo dono de risco", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261216000047_foto_indicadores_sem_dono_risco.sql", import.meta.url), "utf8");
  assert.match(sql, /coalesce\(public\.is_member\(\) and public\.app_role\(\) <> 'risk_owner', false\)/);
});

test("048: tendência do dono de risco soma as áreas dele, sem média de percentuais", async () => {
  const { sumAreaSnapshots, hasAreaTrend, trendOf } = await import("../lib/indicators/catalog.ts");
  const a = (area, d, value, denominator = null, code = "TPRM-02") => ({ code, area_id: area, ref_date: `2026-12-${d}`, value, denominator });
  const sum = sumAreaSnapshots([a("A", 11, 1, 2), a("B", 10, 0, 1), a("A", 10, 1, 1), a("B", 11, 1, 2), a("A", 10, 5, null, "RISK-03")]);
  assert.deepEqual(sum, [
    { code: "RISK-03", ref_date: "2026-12-10", value: 5, denominator: null },
    { code: "TPRM-02", ref_date: "2026-12-10", value: 1, denominator: 2 },
    { code: "TPRM-02", ref_date: "2026-12-11", value: 2, denominator: 4 },
  ]);
  // Dia em que nenhuma área tem valor continua sem valor (não vira zero).
  assert.deepEqual(sumAreaSnapshots([a("A", 12, null), a("B", 12, null)]), [{ code: "TPRM-02", ref_date: "2026-12-12", value: null, denominator: null }]);
  // 1/2 e 1/4 somados dão 2/6 (33%), não a média 37,5%.
  const pct = { unit: "percentual", direction: "max" };
  const t = trendOf(pct, sumAreaSnapshots([a("A", 10, 1, 2), a("B", 10, 1, 4), a("A", 11, 1, 2), a("A", 12, 0, 2)]));
  assert.equal(t.values[0].toFixed(4), (100 * 2 / 6).toFixed(4));
  assert.equal(hasAreaTrend({ unit: "dias", direction: "max" }), false);
  assert.equal(hasAreaTrend({ unit: "contagem", direction: "info" }), false);
  assert.equal(hasAreaTrend({ unit: "percentual", direction: "min" }), true);
});

test("048: foto por área é lida só nas áreas do dono de risco e não guarda dias nem informativos", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261216000048_indicadores_foto_por_area.sql", import.meta.url), "utf8");
  assert.match(sql, /app_role\(\) <> 'risk_owner' or public\.in_my_areas\(area_id\)/);
  assert.match(sql, /unit <> 'dias'/);
  assert.match(sql, /direction <> 'info'/);
  assert.match(sql, /indicator_snapshots_append_only/);
});
