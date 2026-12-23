import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { carregarAvaliacoes } from "@/lib/avaliacoes/carregar";
import { ABAS_AVALIACAO, csvDe } from "@/lib/avaliacoes/lista";
import { ASSESSMENT_STATUS } from "@/lib/vendors/labels";
import { dia, hojeISO } from "@/lib/datas";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * CSV da lista de Avaliações (UX-17c, página 17): os mesmos filtros da tela, todas as abas.
 * Sessão com MFA; a RLS limita ao escopo da pessoa. Visitante e auditor registram o acesso (064).
 * Não leva e-mail nem nome de contato do portal.
 */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub as string | undefined;
  if (!userId || auth?.claims?.aal !== "aal2") return text("Entre com MFA para exportar.", 401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  const role = (profile?.role as string | undefined) ?? null;
  if (!role) return text("Sem acesso às avaliações.", 403);
  if (role === "visitante" || role === "auditor") await supabase.rpc("log_access");

  const sp = req.nextUrl.searchParams;
  const hoje = hojeISO();
  const f = { q: sp.get("q") ?? undefined, tier: sp.get("tier") ?? undefined, questionario: sp.get("questionario") ?? undefined, prazo: sp.get("prazo") ?? undefined };
  const { filtradas } = await carregarAvaliacoes(supabase, f, hoje);
  // "Com você" na tela vira "Com a equipe" no arquivo, que pode ser lido por outra pessoa.
  const aba = new Map(ABAS_AVALIACAO.map((a) => [a.id, a.id === "comigo" ? "Com a equipe" : a.label]));
  const corpo = csvDe(
    ["fornecedor", "tier", "questionario", "respondidas", "total", "prazo", "situacao", "com_quem", "enviado_em", "aberto_em", "respondido_em", "cobrado_em"],
    filtradas.map((r) => [
      r.fornecedor,
      r.tier ? `Tier ${r.tier}` : "sem tiering",
      r.questionario,
      r.respondidas,
      r.total,
      dia(r.due_date),
      ASSESSMENT_STATUS[r.eff] ?? r.eff,
      aba.get(r.aba) ?? "",
      r.sent_at ? dia(r.sent_at) : "",
      r.first_opened_at ? dia(r.first_opened_at) : "",
      r.submitted_at ? dia(r.submitted_at) : "",
      r.reminded_at ? dia(r.reminded_at) : "",
    ]),
  );
  return new NextResponse("\uFEFF" + corpo, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="avaliacoes-${hoje}.csv"`,
      "cache-control": "no-store",
    },
  });
}
