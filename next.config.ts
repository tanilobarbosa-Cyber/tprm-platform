import type { NextConfig } from "next";

// Content Security Policy. Next.js injects inline scripts for hydration, so
// script-src keeps 'unsafe-inline' (no third-party origins are allowed).
// 'unsafe-eval' only in local dev (React Refresh). The browser talks only to
// this site and to Supabase.
const isDev = process.env.NODE_ENV !== "production";
// Teste de acessibilidade (UX-0b): o CI sobe um Supabase LOCAL em http://127.0.0.1.
// Só vale com NEXT_PUBLIC_TPRM_LOCAL_SUPABASE=1 e FORA da Vercel (a Vercel sempre define VERCEL=1),
// e só aceita o endereço 127.0.0.1. A homologação e a produção continuam presas a *.supabase.co.
const localSupabase =
  process.env.NEXT_PUBLIC_TPRM_LOCAL_SUPABASE === "1" && !process.env.VERCEL
    ? (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").match(/^http:\/\/127\.0\.0\.1:\d+$/)?.[0]
    : undefined;
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co${localSupabase ? ` ${localSupabase}` : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  // Sem isto no modo local: o navegador trocaria o http://127.0.0.1 do Supabase local por https.
  ...(localSupabase ? [] : ["upgrade-insecure-requests"]),
].join("; ");

// Security headers applied to every route.
const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

// Build-time guard: a secret key in a NEXT_PUBLIC_ variable would be baked
// into the JavaScript sent to every browser. Fail the build instead.
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
if (publicKey.startsWith("sb_secret_") || publicKey.includes("service_role")) {
  throw new Error(
    "BUILD BLOCKED: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY contains a SECRET key. " +
      "Use the sb_publishable_ key and rotate the secret in Supabase.",
  );
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Old names (PR 25/26) -> clearer names: rating externo and perfil de risco.
  async redirects() {
    return [
      { source: "/painel/fornecedores/:id/externa", destination: "/painel/fornecedores/:id/rating-externo", permanent: true },
      { source: "/painel/fornecedores/:id/scorecard", destination: "/painel/fornecedores/:id/perfil-risco", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Vendor portal: the token is in the URL, so never send it as a referrer
      // and keep the page out of search engines and caches.
      {
        source: "/portal/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
