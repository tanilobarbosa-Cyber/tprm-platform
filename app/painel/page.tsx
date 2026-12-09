import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/app/app-shell";
import { Overview } from "@/components/app/overview";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LogoutButton } from "./LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Painel" };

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

  const name = profile?.display_name ?? "usuário";
  const role = profile?.role ?? null;

  return (
    <AppShell user={{ name, role: role ? (ROLE_LABEL[role] ?? role) : "sem papel" }} logout={<LogoutButton />}>
      <Overview name={name.split(" ")[0]} role={role ? (ROLE_LABEL[role] ?? role) : null} />
    </AppShell>
  );
}
