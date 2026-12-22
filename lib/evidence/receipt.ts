import { createHmac } from "node:crypto";

/**
 * Signed receipt for an evidence file (5.0a, G-05; migration 073).
 * The server reads the uploaded object back, checks the real type from its first bytes and
 * computes SHA-256; then it signs "path|sha256|type" with EVIDENCE_RECEIPT_KEY. The database
 * keeps the same key (private, never readable by the API) and refuses to register a file
 * without a valid receipt, so a direct call with a made-up hash or type no longer passes.
 * Secret: Vercel > Environment Variables, type Secret, value from
 *   select public.rotate_evidence_receipt_key();   (SQL Editor, owner only)
 */
export function evidenceReceipt(path: string, sha256: string, type: "pdf" | "png" | "jpg"): string | null {
  const key = process.env.EVIDENCE_RECEIPT_KEY;
  if (!key || !/^[0-9a-f]{64}$/.test(key)) return null;
  return createHmac("sha256", Buffer.from(key, "hex")).update(`${path}|${sha256}|${type}`).digest("hex");
}

export const RECEIPT_MISSING = "Envio de evidência indisponível no momento. Avise a equipe de risco.";
