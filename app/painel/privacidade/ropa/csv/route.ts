import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { csvDe } from "@/lib/avaliacoes/lista";
import { LEGAL_BASES, ROPA_STATUS, TRANSFER_MECHANISMS, canSeeRopa } from "@/lib/privacy/ropa";
import { nomesPaises } from "@/lib/privacy/paises";
import { carregarOperacoes } from "@/lib/privacy/ropa-carregar";
import { proximaRevisao, revisaoVencida } from "@/lib/privacy/ropa-lista";
import { dia, hojeISO } from "@/lib/datas";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * CSV das Operações (ROPA), UX-17g. Sessão com MFA; os papéis que leem o ROPA na tela; a RLS
 * limita ao escopo da pessoa. Visitante e auditor registram o acesso (064).
 */
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub as string | undefined;
  if (!userId || auth?.claims?.aal !== "aal2") return text("Entre com MFA para exportar.", 401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  const role = (profile?.role as string | undefined) ?? null;
  if (!canSeeRopa(role)) return text("Sem acesso às operações.", 403);
  if (role === "visitante" || role === "auditor") await supabase.rpc("log_access");

  const hoje = hojeISO();
  const rows = await carregarOperacoes(supabase, role);
  const corpo = csvDe(
    ["codigo", "operacao", "area", "base_legal", "sensivel", "crianca", "transferencia", "paises", "mecanismo", "terceiros", "status", "revisada_em", "proxima_revisao", "revisao_vencida", "triagem_ripd"],
    rows.map((r) => {
      const prox = proximaRevisao(r.reviewed_at);
      return [
        r.code,
        r.name,
        r.area ?? "",
        LEGAL_BASES[r.legal_basis]?.split(" (")[0] ?? r.legal_basis,
        r.has_sensitive ? "sim" : "não",
        r.has_children ? "sim" : "não",
        r.international_transfer ? "sim" : r.international_transfer === false ? "não" : "não sei",
        nomesPaises(r.transfer_country_codes),
        r.transfer_mechanism ? (TRANSFER_MECHANISMS[r.transfer_mechanism as keyof typeof TRANSFER_MECHANISMS] ?? r.transfer_mechanism) : "",
        r.terceiros.map((t) => t.name).join(", "),
        ROPA_STATUS[r.status as keyof typeof ROPA_STATUS] ?? r.status,
        r.reviewed_at ? dia(r.reviewed_at) : "",
        prox ? dia(prox) : "",
        revisaoVencida(r, hoje) ? "sim" : "não",
        r.triagem === null ? "" : r.triagem === "concluida" ? "concluída" : r.triagem === "rascunho" ? "em rascunho" : r.triagem === "mudou" ? "a refazer" : "não feita",
      ];
    }),
  );
  return new NextResponse("\uFEFF" + corpo, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="operacoes-ropa-${hoje}.csv"`,
      "cache-control": "no-store",
    },
  });
}
