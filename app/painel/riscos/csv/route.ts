import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { csvDe } from "@/lib/avaliacoes/lista";
import { textoResposta } from "@/lib/riscos/lista";
import { LEVEL_LABEL, RISK_CATEGORIES, RISK_SOURCES, RISK_STATUS, type RiskLevel } from "@/lib/vendors/labels";
import { dia, hojeISO } from "@/lib/datas";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * CSV do Registro de riscos, UX-17g6. Sessão com MFA e papel na equipe; a visão risk_register é
 * security_invoker, então a RLS de vendor_risks limita ao que a pessoa já vê na tela.
 * Visitante e auditor registram o acesso (064), como na tela.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub as string | undefined;
  if (!userId || auth?.claims?.aal !== "aal2") return text("Entre com MFA para exportar.", 401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  const role = (profile?.role as string | undefined) ?? null;
  if (!role) return text("Sem acesso ao registro de riscos.", 403);
  if (role === "visitante" || role === "auditor") await supabase.rpc("log_access");

  const { data, error } = await supabase
    .from("risk_register")
    .select(
      "title, source, source_ref, vendor_name, category, inherent_score, residual_score, residual_level, response, status, risk_owner_id, due_date, next_review_at, acceptance_status, acceptance_valid_until, last_closed_acceptance_status, appetite, above_appetite, vendor_id",
    )
    .order("residual_score", { ascending: false })
    .order("title")
    .limit(5000);
  if (error) return text("Não foi possível exportar agora.", 500);
  const { data: memberData } = await supabase.rpc("list_members");
  const nomes = new Map(((memberData ?? []) as { user_id: string; display_name: string }[]).map((m) => [m.user_id, m.display_name]));

  const hoje = hojeISO();
  type R = Record<string, unknown> & Parameters<typeof textoResposta>[0];
  const corpo = csvDe(
    ["risco", "origem", "referencia", "categoria", "inerente", "residual", "nivel", "apetite", "acima_do_apetite", "resposta", "status", "dono", "proxima_revisao"],
    ((data ?? []) as unknown as R[]).map((r) => [
      r.title,
      RISK_SOURCES[r.source as keyof typeof RISK_SOURCES] ?? r.source,
      r.vendor_name ?? r.source_ref ?? "",
      RISK_CATEGORIES[r.category as keyof typeof RISK_CATEGORIES] ?? r.category,
      r.inherent_score,
      r.residual_score,
      LEVEL_LABEL[r.residual_level as RiskLevel] ?? r.residual_level,
      r.appetite ?? "",
      r.above_appetite ? "sim" : "não",
      textoResposta(r, hoje, dia).texto,
      RISK_STATUS[r.status] ?? r.status,
      r.risk_owner_id ? (nomes.get(r.risk_owner_id) ?? "") : "sem dono",
      r.next_review_at ? dia(String(r.next_review_at)) : "",
    ]),
  );
  return new NextResponse("\uFEFF" + corpo, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="registro-de-riscos-${hoje}.csv"`,
      "cache-control": "no-store",
    },
  });
}
