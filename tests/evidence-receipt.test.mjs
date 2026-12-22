// Unit test for lib/evidence/receipt.ts (5.0a, G-05). The same vector is checked against the
// database HMAC (private.hmac_sha256, migration 073) when this file was written. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evidenceReceipt } from "../lib/evidence/receipt.ts";

test("recibo é o HMAC de caminho|sha|tipo e some sem chave válida", () => {
  const sha = "c".repeat(64);
  process.env.EVIDENCE_RECEIPT_KEY = "ab".repeat(32);
  assert.equal(evidenceReceipt("r/x/y.pdf", sha, "pdf"), "0a0b8e707a2e728840794b54aa16a829eb247c1d291d01317d69aa3c6dd4ea06");
  assert.notEqual(evidenceReceipt("r/x/y.pdf", sha, "png"), evidenceReceipt("r/x/y.pdf", sha, "pdf"));
  process.env.EVIDENCE_RECEIPT_KEY = "curta";
  assert.equal(evidenceReceipt("r/x/y.pdf", sha, "pdf"), null);
  delete process.env.EVIDENCE_RECEIPT_KEY;
  assert.equal(evidenceReceipt("r/x/y.pdf", sha, "pdf"), null);
});
