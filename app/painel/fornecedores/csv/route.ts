import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aplicarFiltros, fornecedoresCsv, idsDaUrl, VENDOR_SELECT, type LinhaCsv } from "@/lib/vendors/lista";
import { STATUS } from "@/lib/vendors/labels";
import { dia, hojeISO } from "@/lib/datas";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

type Row = {
  name: string;
  service_category: string;
  tier: number | null;
  status: string;
  is_critical: boolean;
  next_review_at: string | null;
  business_owner_id: string | null;
  business_areas: { name: string } | null;
  vendor_risks: { residual_score: number; status: string }[];
};

/**
 * CSV da lista de fornecedores (UX-16b): os mesmos filtros da tela, ou só os marcados (?ids=).
 * Sessão com MFA, como as telas; a RLS limita ao escopo da pessoa. Visitante e auditor
 * registram o acesso (064). O CSV não leva e-mail de contato do portal.
 */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub as string | undefined;
  if (!userId || auth?.claims?.aal !== "aal2") return text("Entre com MFA para exportar.", 401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  const role = (profile?.role as string | undefined) ?? null;
  if (!role) return text("Sem acesso aos fornecedores.", 403);
  if (role === "visitante" || role === "auditor") await supabase.rpc("log_access");

  const sp = Object.fromEntries(req.nextUrl.searchParams) as Record<string, string | undefined>;
  const hoje = hojeISO();
  let query = aplicarFiltros(supabase.from("vendors").select(VENDOR_SELECT), sp, Object.keys(STATUS), hoje)
    .order("tier", { ascending: true, nullsFirst: false })
    .order("name");
  // A barra do lote manda um ids= por fornecedor marcado; um link pode mandar ids=a,b,c.
  const ids = idsDaUrl(req.nextUrl.searchParams.getAll("ids").join(","));
  if (ids.length) query = query.in("id", ids);
  const [{ data, error }, { data: members }] = await Promise.all([query, supabase.rpc("list_members")]);
  if (error) {
    console.error("[vendors] csv", error.message);
    return text("Não foi possível montar o CSV agora. Tente de novo.", 500);
  }
  const nome = new Map(((members ?? []) as { user_id: string; display_name: string }[]).map((m) => [m.user_id, m.display_name]));
  const linhas: LinhaCsv[] = ((data ?? []) as unknown as Row[]).map((r) => {
    const abertos = r.vendor_risks.filter((x) => x.status !== "encerrado");
    return {
      name: r.name,
      service_category: r.service_category,
      area: r.business_areas?.name ?? null,
      tier: r.tier,
      status: r.status,
      is_critical: r.is_critical,
      riscos_abertos: abertos.length,
      maior_risco: abertos.reduce((m, x) => Math.max(m, x.residual_score), 0),
      next_review_at: r.next_review_at,
      dono: r.business_owner_id ? nome.get(r.business_owner_id) ?? null : null,
    };
  });
  return new NextResponse("\uFEFF" + fornecedoresCsv(linhas, STATUS, dia), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="fornecedores-${hoje}.csv"`,
      "cache-control": "no-store",
    },
  });
}
