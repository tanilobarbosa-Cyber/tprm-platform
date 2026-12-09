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
