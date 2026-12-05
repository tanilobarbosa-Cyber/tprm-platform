import { createServerClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

/** Anonymous client for the vendor portal: ignores any staff session cookie. */
export function createAnonClient() {
  const { url, key } = supabaseEnv();
  return createServerClient(url, key, {
    cookies: { getAll: () => [], setAll: () => {} },
  });
}
