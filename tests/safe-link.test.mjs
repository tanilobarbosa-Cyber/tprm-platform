// Unit tests for lib/security/safe-link.ts (5.0a, G-11). Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeInternalPath } from "../lib/security/safe-link.ts";

test("só caminho interno do app passa", () => {
  for (const ok of ["/painel", "/painel/fornecedores/abc-1?aba=riscos#r", "/fornecedor"]) assert.equal(safeInternalPath(ok), ok);
  for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "painel", "/a b", "", null, undefined]) {
    assert.equal(safeInternalPath(bad), "/", String(bad));
  }
});
