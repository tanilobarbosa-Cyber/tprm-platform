import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { carregarAchados } from "@/lib/vendors/achados-carregar";
import { achadosCsv } from "@/lib/vendors/achados";
import { LEVEL_LABEL } from "@/lib/vendors/labels";
import { dia, hojeISO } from "@/lib/datas";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * CSV de Achados e planos (UX-9): as mesmas linhas da tela, com a sessão da pessoa (a RLS limita
 * ao escopo dela). Sessão com MFA, como as telas. Visitante e auditor registram o acesso (064).
 */
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub as string | undefined;
  if (!userId || auth?.claims?.aal !== "aal2") return text("Entre com MFA para exportar.", 401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  const role = (profile?.role as string | undefined) ?? null;
  if (!role) return text("Sem acesso aos achados.", 403);
  if (role === "visitante" || role === "auditor") await supabase.rpc("log_access");
  const hoje = hojeISO();
  const { linhas, erro } = await carregarAchados(supabase, { userId, role, hoje });
  if (erro) return text("Não foi possível montar o CSV agora. Tente de novo.", 500);
  // BOM para o Excel abrir em UTF-8.
  return new NextResponse("\uFEFF" + achadosCsv(linhas, LEVEL_LABEL, dia), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="achados-${hoje}.csv"`,
      "cache-control": "no-store",
    },
  });
}
