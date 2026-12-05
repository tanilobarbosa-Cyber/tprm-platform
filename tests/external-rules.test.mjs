// Unit tests for lib/external/rules.ts (run: npm test). Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hasFrameProtection, hstsMaxAge, isBlockedIp, normalizeDomain, parseCrtSh, parseDmarc, parseSpf, unquoteTxt,
} from "../lib/external/rules.ts";

test("normalizeDomain accepts hostnames and strips scheme, path and www", () => {
  assert.equal(normalizeDomain("https://www.Exemplo.com.br/contato?x=1"), "exemplo.com.br");
  assert.equal(normalizeDomain("exemplo.com."), "exemplo.com");
  for (const bad of ["10.0.0.1", "localhost", "exemplo", "a..b.com", "-x.com", "exemplo.com:8080", "user@exemplo.com", ""]) {
    assert.equal(normalizeDomain(bad), null, bad);
  }
});

test("unquoteTxt joins DNS chunks", () => {
  assert.equal(unquoteTxt('"v=spf1 include:_spf.exemplo.com " "-all"'), "v=spf1 include:_spf.exemplo.com -all");
  assert.equal(unquoteTxt('"a\\"b"'), 'a"b');
});

test("parseSpf", () => {
  assert.equal(parseSpf(["v=spf1 mx -all"]), "hard");
  assert.equal(parseSpf(["outro", "v=spf1 include:x ~all"]), "soft");
  assert.equal(parseSpf(["v=spf1 ?all"]), "neutral");
  assert.equal(parseSpf(["v=spf1 +all"]), "pass_all");
  assert.equal(parseSpf(["v=spf1 all"]), "pass_all");
  assert.equal(parseSpf(["v=spf1 redirect=_spf.exemplo.com"]), "neutral");
  assert.equal(parseSpf(["v=spf1 -all", "v=spf1 ~all"]), "multiple");
  assert.equal(parseSpf(["google-site-verification=abc"]), "none");
  assert.equal(parseSpf(["v=spf10 -all"]), "none");
});

test("parseDmarc", () => {
  assert.deepEqual(parseDmarc(["v=DMARC1; p=reject; rua=mailto:x@exemplo.com"]), { dmarc: "reject", dmarc_pct: null });
  assert.deepEqual(parseDmarc(["v=DMARC1;p=quarantine;pct=50"]), { dmarc: "quarantine", dmarc_pct: 50 });
  assert.deepEqual(parseDmarc(["v=DMARC1; p=none"]), { dmarc: "none", dmarc_pct: null });
  assert.deepEqual(parseDmarc([]), { dmarc: "missing", dmarc_pct: null });
  assert.deepEqual(parseDmarc(["v=DMARC1; p=reject", "v=DMARC1; p=none"]), { dmarc: "missing", dmarc_pct: null });
  assert.deepEqual(parseDmarc(["v=DMARC1; p=bogus"]), { dmarc: "missing", dmarc_pct: null });
});

test("isBlockedIp blocks internal ranges (SSRF guard)", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.10", "169.254.169.254", "100.64.0.1",
    "0.0.0.0", "224.0.0.1", "255.255.255.255", "192.0.2.1", "198.18.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1",
    "2001:db8::1", "999.1.1.1", "localhost"]) {
    assert.equal(isBlockedIp(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111"]) {
    assert.equal(isBlockedIp(ip), false, ip);
  }
});

test("parseCrtSh dedupes, keeps only subdomains and flags sensitive names", () => {
  const rows = [
    { name_value: "exemplo.com\nwww.exemplo.com" },
    { name_value: "*.exemplo.com" },
    { name_value: "vpn.exemplo.com\nHML-portal.exemplo.com" },
    { name_value: "dev.api.exemplo.com" },
    { name_value: "devops-blog.exemplo.com" },
    { name_value: "exemplo.com.evil.net" },
    { name_value: "notexemplo.com" },
    { foo: 1 },
  ];
  const s = parseCrtSh(rows, "exemplo.com");
  assert.equal(s.available, true);
  assert.equal(s.subdomains, 5);
  assert.deepEqual(s.sensitive, ["dev.api.exemplo.com", "hml-portal.exemplo.com", "vpn.exemplo.com"]);
  assert.deepEqual(parseCrtSh("erro", "exemplo.com"), { available: false });
});

test("HSTS and frame protection", () => {
  assert.equal(hstsMaxAge("max-age=31536000; includeSubDomains"), 31536000);
  assert.equal(hstsMaxAge('max-age="600"'), 600);
  assert.equal(hstsMaxAge(undefined), null);
  assert.equal(hasFrameProtection("DENY", null), true);
  assert.equal(hasFrameProtection(null, "default-src 'self'; frame-ancestors 'none'"), true);
  assert.equal(hasFrameProtection("ALLOW-FROM x", "default-src 'self'"), false);
});
