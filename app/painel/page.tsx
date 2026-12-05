import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "./LogoutButton";

export const dynamic = "force-dynamic";

export default async function PainelPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");
  if (claims.aal !== "aal2") redirect("/mfa");

  // RLS: the user can only read their own profile row.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, display_name")
    .eq("user_id", claims.sub)
    .maybeSingle();

  return (
    <main style={{ maxWidth: 640, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>Painel</h1>
      <p>Login com MFA confirmado.</p>
      {profile ? (
        <p>
          Olá, <strong>{profile.display_name}</strong>. Papel: <code>{profile.role}</code>
        </p>
      ) : (
        <p>Seu usuário ainda não tem papel atribuído. Peça a um admin.</p>
      )}
      <LogoutButton />
    </main>
  );
}
