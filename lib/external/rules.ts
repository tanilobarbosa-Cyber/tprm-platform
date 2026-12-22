// Pure helpers for the external rating (migration 017). No I/O here, so they
// can be unit-tested with `npm test`. The SCORE is computed in the database
// (public.external_score); this file only turns public data into facts.

/** Hostname only: lowercase letters, digits and hyphens, at least one dot, no IP, no port. */
export const DOMAIN_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

export function normalizeDomain(input: string): string | null {
  let d = input.trim().toLowerCase();
  d = d.replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  if (d.startsWith("www.")) d = d.slice(4);
  if (d.length > 253 || !DOMAIN_RE.test(d)) return null;
  return d;
}

export type SpfResult = "hard" | "soft" | "neutral" | "pass_all" | "multiple" | "none";

/** TXT answers from DNS-over-HTTPS come quoted and may be split in chunks. */
export function unquoteTxt(data: string): string {
  const parts = data.match(/"((?:[^"\\]|\\.)*)"/g);
  if (!parts) return data.trim();
  return parts.map((p) => p.slice(1, -1).replace(/\\(.)/g, "$1")).join("");
}

export function parseSpf(txts: string[]): SpfResult {
  const spf = txts.filter((t) => /^v=spf1(\s|$)/i.test(t.trim()));
  if (spf.length === 0) return "none";
  if (spf.length > 1) return "multiple";
  const all = spf[0].toLowerCase().match(/(^|\s)([-~?+]?)all(\s|$)/);
  if (!all) return "neutral"; // no "all" (e.g. only redirect=) counts as not enforcing
  switch (all[2]) {
    case "-":
      return "hard";
    case "~":
      return "soft";
    case "?":
      return "neutral";
    default:
      return "pass_all";
  }
}

export type DmarcResult = { dmarc: "reject" | "quarantine" | "none" | "missing"; dmarc_pct: number | null };

export function parseDmarc(txts: string[]): DmarcResult {
  const rec = txts.filter((t) => /^v=DMARC1(\s*;|$)/i.test(t.trim()));
  if (rec.length !== 1) return { dmarc: "missing", dmarc_pct: null };
  const tags = Object.fromEntries(
    rec[0]
      .split(";")
      .map((kv) => kv.trim().split("="))
      .filter((kv) => kv.length === 2)
      .map(([k, v]) => [k.trim().toLowerCase(), v.trim().toLowerCase()]),
  );
  const p = tags.p;
  const pct = tags.pct !== undefined && /^\d{1,3}$/.test(tags.pct) ? Math.min(100, Number(tags.pct)) : null;
  if (p === "reject" || p === "quarantine" || p === "none") return { dmarc: p, dmarc_pct: pct };
  return { dmarc: "missing", dmarc_pct: null };
}

/** SSRF guard: true for loopback, private, link-local, CGNAT, documentation, multicast and reserved ranges. */
export function isBlockedIp(ip: string): boolean {
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b, c] = v4.slice(1).map(Number);
    if ([a, b, c, Number(v4[4])].some((n) => n > 255)) return true;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }
  // IPv6 in any written form (5.0a, G-11): expanded to 8 groups before the checks, so
  // "0:0:0:0:0:0:0:1", "0::1", "::ffff:7f00:1" and "::127.0.0.1" are caught like "::1".
  const h = expandIpv6(ip.toLowerCase().replace(/%.*$/, ""));
  if (!h) return true; // not an IP at all
  const ipv4Of = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  const zero5 = h.slice(0, 5).every((x) => x === 0);
  if (zero5 && h[5] === 0xffff) return isBlockedIp(ipv4Of(h[6], h[7])); // ::ffff:a.b.c.d (mapped)
  if (zero5 && h[5] === 0) return true; // ::, ::1 and ::a.b.c.d (compatible, deprecated)
  if (h[0] === 0x2002) return isBlockedIp(ipv4Of(h[1], h[2])); // 6to4 carries an IPv4 inside
  return (
    (h[0] & 0xfe00) === 0xfc00 || // fc00::/7 unique local
    (h[0] & 0xffc0) === 0xfe80 || // fe80::/10 link-local
    (h[0] & 0xffc0) === 0xfec0 || // fec0::/10 site-local (deprecated)
    (h[0] & 0xff00) === 0xff00 || // multicast
    (h[0] === 0x2001 && h[1] === 0x0db8) || // documentation
    (h[0] === 0x2001 && h[1] === 0) || // Teredo (tunnel to IPv4)
    (h[0] === 0x0064 && h[1] === 0xff9b) || // NAT64
    (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) // discard-only
  );
}

/** "a:b::c" or "::ffff:1.2.3.4" -> 8 numbers, or null when it is not a valid IPv6 address. */
export function expandIpv6(s: string): number[] | null {
  if (!/^[0-9a-f:.]+$/.test(s) || !s.includes(":")) return null;
  let tail: number[] = [];
  const dot = s.match(/^(.*:)(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (dot) {
    const o = dot[2].split(".").map(Number);
    if (o.some((n) => n > 255)) return null;
    tail = [(o[0] << 8) | o[1], (o[2] << 8) | o[3]];
    s = dot[1].endsWith("::") ? dot[1] : dot[1].slice(0, -1);
  }
  const parts = s.split("::");
  if (parts.length > 2) return null;
  const group = (x: string) => (x === "" ? [] : x.split(":"));
  const head = group(parts[0]);
  const rest = parts.length === 2 ? group(parts[1]) : [];
  if ([...head, ...rest].some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  const known = head.length + rest.length + tail.length;
  if (parts.length === 1 ? known !== 8 : known > 7) return null;
  const fill = Array(8 - known).fill(0);
  return [...head.map((g) => parseInt(g, 16)), ...fill, ...rest.map((g) => parseInt(g, 16)), ...tail];
}

// Names that usually point to non-production or administrative services.
const SENSITIVE = /(^|[.-])(dev|devel|test|teste|testes|hml|homolog|homologacao|qa|stg|stage|staging|uat|sandbox|vpn|admin|adm|painel|jenkins|gitlab|git|jira|grafana|kibana|backup|bkp|old|legacy|intranet|internal|interno|db|sql|ftp|sftp|rdp|citrix|remote)([.-]|$)/;

export type Surface = { available: true; subdomains: number; sensitive: string[]; sample: string[] } | { available: false };

/** crt.sh JSON (array of {name_value}) -> unique subdomains of the domain. */
export function parseCrtSh(json: unknown, domain: string): Surface {
  if (!Array.isArray(json)) return { available: false };
  const names = new Set<string>();
  for (const row of json) {
    const nv = row && typeof row === "object" ? (row as { name_value?: unknown }).name_value : undefined;
    if (typeof nv !== "string") continue;
    for (const raw of nv.split("\n")) {
      const n = raw.trim().toLowerCase().replace(/^\*\./, "");
      if (n !== domain && n.endsWith("." + domain) && DOMAIN_RE.test(n)) names.add(n);
    }
  }
  const all = [...names].sort();
  const sensitive = all.filter((n) => SENSITIVE.test(n.slice(0, -(domain.length + 1))));
  return { available: true, subdomains: all.length, sensitive: sensitive.slice(0, 25), sample: all.slice(0, 50) };
}

/** HSTS max-age in seconds, or null when absent/invalid. */
export function hstsMaxAge(header: string | undefined | null): number | null {
  if (!header) return null;
  const m = header.match(/max-age\s*=\s*"?(\d+)"?/i);
  return m ? Number(m[1]) : null;
}

export function hasFrameProtection(xfo: string | undefined | null, csp: string | undefined | null): boolean {
  if (xfo && /^(deny|sameorigin)$/i.test(xfo.trim())) return true;
  return !!csp && /frame-ancestors/i.test(csp);
}
