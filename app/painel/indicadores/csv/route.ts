import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hojeISO } from "@/lib/datas";
import { indicatorsCsv, type IndicatorRow } from "@/lib/indicators/catalog";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * CSV dos números dos indicadores (Privacidade, TPRM e Riscos), sem a lista de itens; por isso
 * serve a todos os papéis que leem os números. Sessão, MFA e escopo são checados pelo banco em
 * privacy_indicators() (043) e tprm_risk_indicators() (045).
 */
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub || auth.claims.aal !== "aal2") return text("Entre com MFA para exportar.", 401);
  const [priv, core] = await Promise.all([supabase.rpc("privacy_indicators"), supabase.rpc("tprm_risk_indicators")]);
  if (priv.error || core.error) return text("Sem acesso aos indicadores.", 403);
  const rows = [...((priv.data ?? []) as IndicatorRow[]), ...((core.data ?? []) as IndicatorRow[])];
  const day = rows[0]?.ref_date ?? hojeISO();
  // BOM para o Excel abrir em UTF-8.
  return new NextResponse("﻿" + indicatorsCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="indicadores-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}
