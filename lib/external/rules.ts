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
  const s = ip.toLowerCase();
  if (!/^[0-9a-f:.]+$/.test(s) || !s.includes(":")) return true; // not an IP at all
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isBlockedIp(mapped[1]);
  return (
    s === "::" ||
    s === "::1" ||
    /^f[cd]/.test(s) || // fc00::/7 unique local
    /^fe[89ab]/.test(s) || // fe80::/10 link-local
    /^ff/.test(s) || // multicast
    s.startsWith("2001:db8") || // documentation
    s.startsWith("64:ff9b") || // NAT64
    s.startsWith("::ffff:") ||
    s.startsWith("100::")
  );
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
