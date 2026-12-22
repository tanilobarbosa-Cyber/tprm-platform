// Public Supabase settings. Both values are safe to expose in the browser:
// access is enforced by Row Level Security in the database.
// NEVER put the service_role / secret key here or in any NEXT_PUBLIC_ variable.
//
// Error messages name the problem but never print the values.
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url) throw new Error("ENV: NEXT_PUBLIC_SUPABASE_URL is empty or missing in this build");
  if (!key) throw new Error("ENV: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is empty or missing in this build");

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("ENV: NEXT_PUBLIC_SUPABASE_URL is not a valid URL (expected https://<ref>.supabase.co)");
  }
  // Supabase LOCAL do teste de acessibilidade (CI): só com NEXT_PUBLIC_TPRM_LOCAL_SUPABASE=1, fora da
  // Vercel e só em http://127.0.0.1:porta. Ver next.config.ts e scripts/a11y/.
  const local =
    process.env.NEXT_PUBLIC_TPRM_LOCAL_SUPABASE === "1" &&
    !process.env.VERCEL &&
    parsed.protocol === "http:" &&
    parsed.hostname === "127.0.0.1" &&
    parsed.pathname.length <= 1;
  if (local) return { url: parsed.origin, key };
  if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".supabase.co") || parsed.pathname.length > 1) {
    throw new Error("ENV: NEXT_PUBLIC_SUPABASE_URL must be exactly https://<ref>.supabase.co (no path, no trailing /rest/v1)");
  }

  if (key.startsWith("sb_secret_") || key.includes("service_role")) {
    throw new Error("ENV: a SECRET key was set as the public key. Remove it and rotate it in Supabase");
  }
  if (!key.startsWith("sb_publishable_") && !key.startsWith("eyJ")) {
    throw new Error("ENV: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY does not look like a Supabase publishable key (sb_publishable_...)");
  }

  return { url: parsed.origin, key };
}
