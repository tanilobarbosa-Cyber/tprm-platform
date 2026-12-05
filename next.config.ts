import type { NextConfig } from "next";

// Security headers applied to every route.
const securityHeaders = [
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
