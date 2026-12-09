import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { indicatorsCsv, type IndicatorRow } from "@/lib/indicators/privacy";

export const dynamic = "force-dynamic";

/**
 * CSV dos números dos indicadores de Privacidade (sem itens, então serve a todos os papéis que
 * leem os números). Sessão, MFA e escopo são checados pelo banco em privacy_indicators().
 */
export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub || auth.claims.aal !== "aal2") {
    return new NextResponse("Entre com MFA para exportar.", { status: 401, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  const { data, error } = await supabase.rpc("privacy_indicators");
  if (error) {
    return new NextResponse("Sem acesso aos indicadores.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  const rows = (data ?? []) as IndicatorRow[];
  const day = rows[0]?.ref_date ?? new Date().toISOString().slice(0, 10);
  // BOM para o Excel abrir em UTF-8.
  return new NextResponse("﻿" + indicatorsCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="indicadores-privacidade-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}
