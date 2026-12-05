import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import {
  hasFrameProtection,
  hstsMaxAge,
  isBlockedIp,
  parseCrtSh,
  parseDmarc,
  parseSpf,
  unquoteTxt,
} from "./rules";

// Collects PUBLIC, PASSIVE facts about a vendor domain (migration 017).
//   * DNS through DNS-over-HTTPS (Cloudflare): TXT (SPF), _dmarc TXT, A/AAAA, DNSSEC (AD flag)
//   * ONE TLS handshake and ONE GET / on https://<domain>, ONE GET / on http://<domain>
//   * crt.sh (Certificate Transparency) for subdomain names; subdomains are only LISTED
// NO port scan, NO vulnerability probe, NO request to any subdomain.
// SSRF guard: the domain is resolved here, every address must be public, and
// the connection goes to that vetted address (no second DNS lookup, so no
// DNS rebinding); redirects are never followed.

const UA = "tprm-platform-rating/1.0 (passive check; portfolio project)";
const DOH = "https://cloudflare-dns.com/dns-query";

type DohAnswer = { Status: number; AD?: boolean; Answer?: { type: number; data: string }[] };

async function doh(name: string, type: "TXT" | "A" | "AAAA" | "SOA"): Promise<DohAnswer | null> {
  try {
    const r = await fetch(`${DOH}?name=${encodeURIComponent(name)}&type=${type}&do=1`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!r.ok) return null;
    return (await r.json()) as DohAnswer;
  } catch {
    return null;
  }
}

const RR = { A: 1, TXT: 16, AAAA: 28 } as const;

function txts(a: DohAnswer | null): string[] {
  return (a?.Answer ?? []).filter((x) => x.type === RR.TXT).map((x) => unquoteTxt(x.data));
}

async function publicAddress(domain: string): Promise<{ ip: string; family: 4 | 6 } | { error: string }> {
  const [a, aaaa] = await Promise.all([doh(domain, "A"), doh(domain, "AAAA")]);
  const v4 = (a?.Answer ?? []).filter((x) => x.type === RR.A).map((x) => x.data);
  const v6 = (aaaa?.Answer ?? []).filter((x) => x.type === RR.AAAA).map((x) => x.data);
  const all = [...v4, ...v6];
  if (all.length === 0) return { error: "sem_endereco" };
  // If ANY address is internal, refuse the whole domain (no partial trust).
  if (all.some(isBlockedIp)) return { error: "endereco_bloqueado" };
  return v4.length ? { ip: v4[0], family: 4 } : { ip: v6[0], family: 6 };
}

type TlsFacts = { reachable: boolean; cert_valid?: boolean; hostname_ok?: boolean; days_left?: number; protocol?: string; issuer?: string };

function tlsFacts(ip: string, domain: string): Promise<TlsFacts> {
  return new Promise((resolve) => {
    const socket = tls.connect({ host: ip, port: 443, servername: domain, rejectUnauthorized: false, ALPNProtocols: ["http/1.1"] });
    const done = (f: TlsFacts) => {
      socket.destroy();
      resolve(f);
    };
    socket.setTimeout(6000, () => done({ reachable: false }));
    socket.once("error", () => done({ reachable: false }));
    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate();
      const days = cert?.valid_to ? Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / 86_400_000) : -1;
      const hostnameOk = cert && Object.keys(cert).length ? tls.checkServerIdentity(domain, cert) === undefined : false;
      done({
        reachable: true,
        cert_valid: socket.authorized && days >= 0,
        hostname_ok: hostnameOk,
        days_left: days,
        protocol: socket.getProtocol() ?? undefined,
        issuer: typeof cert?.issuer?.O === "string" ? cert.issuer.O.slice(0, 80) : undefined,
      });
    });
  });
}

function head(
  mod: typeof http | typeof https,
  ip: string,
  family: 4 | 6,
  domain: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders } | null> {
  return new Promise((resolve) => {
    const req = mod.request(
      {
        host: domain,
        servername: domain,
        port: mod === https ? 443 : 80,
        method: "GET",
        path: "/",
        headers: { "user-agent": UA, accept: "text/html" },
        // Pin the vetted address: Node will not resolve the name again.
        lookup: (_h: string, opts: unknown, cb: (...a: unknown[]) => void) => {
          if (opts && typeof opts === "object" && (opts as { all?: boolean }).all) cb(null, [{ address: ip, family }]);
          else cb(null, ip, family);
        },
        rejectUnauthorized: false,
        timeout: 6000,
      } as https.RequestOptions,
      (res) => {
        resolve({ status: res.statusCode ?? 0, headers: res.headers });
        res.destroy(); // headers only; never read the body
      },
    );
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    req.end();
  });
}

async function crtsh(domain: string) {
  try {
    const r = await fetch(`https://crt.sh/?q=${encodeURIComponent("%." + domain)}&output=json`, {
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    if (!r.ok) return { available: false as const };
    const text = await r.text();
    if (text.length > 8_000_000) return { available: false as const };
    return parseCrtSh(JSON.parse(text), domain);
  } catch {
    return { available: false as const };
  }
}

const h1 = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Returns the facts object stored in external_scans.raw and scored by public.external_score(). */
export async function collectExternalFacts(domain: string) {
  const startedAt = new Date().toISOString();
  const [txtRoot, txtDmarc, soa, addr, surface] = await Promise.all([
    doh(domain, "TXT"),
    doh(`_dmarc.${domain}`, "TXT"),
    doh(domain, "SOA"),
    publicAddress(domain),
    crtsh(domain),
  ]);

  const facts: Record<string, unknown> = { domain, started_at: startedAt, collector: "EXT-v1" };
  if (txtRoot && txtDmarc) {
    facts.email = { spf: parseSpf(txts(txtRoot)), ...parseDmarc(txts(txtDmarc)) };
  }
  facts.dnssec = soa ? { available: true, signed: soa.AD === true } : { available: false };
  facts.surface = surface;

  if ("error" in addr) {
    facts.address = addr.error;
    facts.tls = { reachable: false };
    facts.http = { https_ok: false };
    return facts;
  }
  const [t, sec, plain] = await Promise.all([
    tlsFacts(addr.ip, domain),
    head(https, addr.ip, addr.family, domain),
    head(http, addr.ip, addr.family, domain),
  ]);
  facts.tls = t;
  const loc = h1(plain?.headers.location) ?? "";
  facts.http = sec
    ? {
        https_ok: true,
        status: sec.status,
        redirects_https: plain ? [301, 302, 307, 308].includes(plain.status) && loc.toLowerCase().startsWith("https://") : null,
        hsts_max_age: hstsMaxAge(h1(sec.headers["strict-transport-security"])),
        csp: !!h1(sec.headers["content-security-policy"]),
        frame_protection: hasFrameProtection(h1(sec.headers["x-frame-options"]), h1(sec.headers["content-security-policy"])),
        nosniff: /nosniff/i.test(h1(sec.headers["x-content-type-options"]) ?? ""),
      }
    : { https_ok: false };
  return facts;
}
