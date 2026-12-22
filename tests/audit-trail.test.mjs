// Unit tests for lib/audit/trail.ts e para a lista de quem lê a trilha (U19, migração 064). Só dados sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTrailFilters, trailRange, trailHref, trailChanges, trailValue } from "../lib/audit/trail.ts";
import { AUDIT_LOG_READERS, READ_ONLY_ROLES, canReadAuditLog, isReadOnlyRole } from "../lib/rbac.ts";

const mig = readFileSync(new URL("../supabase/migrations/20261222000064_papel_auditor.sql", import.meta.url), "utf8");

test("trilha: só admin e auditor leem, como a política da 064", () => {
  assert.deepEqual([...AUDIT_LOG_READERS].sort(), ["admin", "auditor"]);
  assert.match(mig, /create policy audit_log_select_admin_auditor on public\.audit_log/);
  assert.match(mig, /is_admin\(\)\) or \(\(select public\.has_mfa\(\)\) and \(select public\.app_role\(\)\) = 'auditor'\)/);
  for (const r of ["admin", "auditor"]) assert.equal(canReadAuditLog(r), true, r);
  for (const r of ["analyst", "risk_owner", "ciso", "committee", "dpo", "visitante", null, undefined, ""]) assert.equal(canReadAuditLog(r), false, String(r));
});

test("papéis só leitura: visitante e auditor, barrados pelo gatilho do banco", () => {
  assert.deepEqual([...READ_ONLY_ROLES].sort(), ["auditor", "visitante"]);
  assert.match(mig, /raise exception 'Somente leitura: auditor não altera dados'/);
  assert.equal(isReadOnlyRole("auditor"), true);
  assert.equal(isReadOnlyRole("analyst"), false);
});

test("filtros: só valores no formato certo vão para a consulta", () => {
  const f = parseTrailFilters({ entidade: "vendor_risks", acao: "UPDATE", quem: "00000000-0000-0000-0000-00000000000B", de: "2026-12-01", ate: "2026-12-21", pagina: "3" });
  assert.deepEqual(f, { entity: "vendor_risks", action: "UPDATE", actor: "00000000-0000-0000-0000-00000000000b", from: "2026-12-01", to: "2026-12-21", page: 3 });
  const bad = parseTrailFilters({ entidade: "vendors; drop table x", acao: "TRUNCATE", quem: "eu", de: "ontem", ate: "2026/12/21", pagina: "-1" });
  assert.deepEqual(bad, { entity: undefined, action: undefined, actor: undefined, from: undefined, to: undefined, page: 1 });
  assert.equal(parseTrailFilters({ pagina: "5000" }).page, 1);
});

test("período: dia de Brasília em UTC, fim exclusivo no dia seguinte", () => {
  assert.deepEqual(trailRange({ from: "2026-12-21", to: "2026-12-21", page: 1 }), {
    gte: "2026-12-21T03:00:00.000Z",
    lt: "2026-12-22T03:00:00.000Z",
  });
  assert.deepEqual(trailRange({ to: "2026-12-31", page: 1 }), { gte: undefined, lt: "2027-01-01T03:00:00.000Z" });
});

test("paginação mantém os filtros", () => {
  assert.equal(trailHref({ entity: "vendors", action: "DELETE", page: 1 }, 2), "?entidade=vendors&acao=DELETE&pagina=2");
  assert.equal(trailHref({ page: 2 }, 1), "");
});

test("o que mudou: só os campos alterados, sem ruído", () => {
  const ch = trailChanges("UPDATE", { status: "aberto", title: "Risco sint", updated_at: "a" }, { status: "aceito", title: "Risco sint", updated_at: "b" });
  assert.deepEqual(ch, [{ field: "status", before: "aberto", after: "aceito" }]);
  assert.deepEqual(trailChanges("INSERT", null, { name: "Forn Sint", note: null }), [{ field: "name", before: null, after: "Forn Sint" }]);
  assert.deepEqual(trailChanges("DELETE", { name: "Forn Sint" }, null), [{ field: "name", before: "Forn Sint", after: null }]);
});

test("valor curto na tabela", () => {
  assert.equal(trailValue(null), "—");
  assert.equal(trailValue({ a: 1 }), '{"a":1}');
  assert.equal(trailValue("x".repeat(200)).length, 120);
});
