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
