// Public Supabase settings. Both values are safe to expose in the browser:
// access is enforced by Row Level Security in the database.
// NEVER put the service_role / secret key here or in any NEXT_PUBLIC_ variable.
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    );
  }
  if (key.startsWith("sb_secret_") || key.includes("service_role")) {
    throw new Error("Refusing to start: a secret key was set as the public key");
  }
  return { url, key };
}
