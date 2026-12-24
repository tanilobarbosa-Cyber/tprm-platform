import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { csvDe } from "@/lib/avaliacoes/lista";
import { INDICATOR_CODE, canSeeDetail, groupOf } from "@/lib/indicators/catalog";
import { refVisivel, situacao, type ItemIndicador } from "@/lib/indicators/detalhe";
import { hojeISO } from "@/lib/datas";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * CSV da lista de um indicador, UX-17h2: as mesmas linhas da tela. Quem manda é o banco: a lista de
 * Privacidade é recusada para CISO e comitê (043), e o dono de risco recebe só o que é dele.
 * Visitante e auditor registram o acesso (064), como na tela.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!INDICATOR_CODE.test(code)) return text("Indicador não encontrado.", 404);
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub as string | undefined;
  if (!userId || auth?.claims?.aal !== "aal2") return text("Entre com MFA para exportar.", 401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  const role = (profile?.role as string | undefined) ?? null;
  if (!canSeeDetail(code, role)) return text("Seu papel vê só os totais deste indicador.", 403);
  if (role === "visitante" || role === "auditor") await supabase.rpc("log_access");

  const { data, error } = await supabase.rpc(groupOf(code) === "privacidade" ? "privacy_indicator_detail" : "tprm_risk_indicator_detail", { p_code: code });
  if (error) return text("Não foi possível exportar agora.", 500);
  const corpo = csvDe(
    ["indicador", "referencia", "item", "area", "situacao", "critico"],
    ((data ?? []) as ItemIndicador[]).map((r) => [code, refVisivel(r.item_ref) ?? "", r.item_name, r.area_name ?? "", situacao(r.note), r.critical ? "sim" : "não"]),
  );
  return new NextResponse("\uFEFF" + corpo, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="indicador-${code}-${hojeISO()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
