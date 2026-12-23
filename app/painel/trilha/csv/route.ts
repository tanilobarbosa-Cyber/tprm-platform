import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canReadAuditLog } from "@/lib/rbac";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import {
  TRAIL_ENTITY,
  TRAIL_EXPORT_MAX,
  TRAIL_PERIOD,
  TRAIL_SUBJECT,
  csvCell,
  parseTrailFilters,
  readableChanges,
  trailChanges,
  trailPeriod,
  trailPhrase,
  trailRecord,
  trailVendorId,
} from "@/lib/audit/trail";
import { trailQuery, vendorNames, type TrailRow } from "@/lib/audit/trail-load";

export const dynamic = "force-dynamic";

const text = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/**
 * CSV da trilha (UX-12): as mesmas linhas da tela, com os mesmos filtros, até TRAIL_EXPORT_MAX.
 * Só admin e auditor com MFA (a RLS de audit_log também barra). A exportação é gravada antes de o
 * arquivo sair (log_trail_export, migração 080); se não gravar, não exporta.
 */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub as string | undefined;
  if (!userId || auth?.claims?.aal !== "aal2") return text("Entre com MFA para exportar.", 401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", userId).maybeSingle();
  const role = (profile?.role as string | undefined) ?? null;
  if (!canReadAuditLog(role)) return text("A trilha é só de administradores e auditores.", 403);

  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const f = { ...parseTrailFilters(sp), view: undefined, page: 1 };
  const { data, error } = await trailQuery(supabase, f, { from: 0, to: TRAIL_EXPORT_MAX - 1 });
  if (error) return text("Não foi possível montar o CSV agora. Tente de novo.", 500);
  const rows = (data ?? []) as TrailRow[];

  // Filtros gravados como a pessoa os escolheu (sem texto livre além da busca já limpa).
  const filtros: Record<string, string> = { periodo: trailPeriod(f) };
  for (const [k, v] of Object.entries({ assunto: f.subject, entidade: f.entity, registro: f.record, busca: f.search, quem: f.actor, de: f.from, ate: f.to }))
    if (v) filtros[k] = v;
  const { error: logErr } = await supabase.rpc("log_trail_export", { p_filters: filtros, p_rows: rows.length });
  if (logErr) {
    console.error("[trilha/csv] log_trail_export", logErr.message);
    return text("Não foi possível registrar a exportação, então o arquivo não foi gerado. Tente de novo.", 500);
  }

  const { data: m } = await supabase.rpc("list_members");
  const who = new Map(((m ?? []) as { user_id: string; display_name: string }[]).map((x) => [x.user_id, x.display_name]));
  const vendors = await vendorNames(supabase, rows.map((r) => trailVendorId(r)).filter((x): x is string => !!x));
  const fmt = (d: string) => new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo" });

  const head = ["Quando (Brasília)", "Quem", "Papel", "O que fez", "Registro", "Assunto", "Antes e depois", "Tabela", "Id do registro", "Linha da trilha"];
  const assunto = (e: string) => Object.values(TRAIL_SUBJECT).find((s) => s.entities.includes(e))?.label ?? (TRAIL_ENTITY[e] ?? e);
  const lines = rows.map((r) => {
    const mudou = readableChanges(trailChanges(r.action, r.before, r.after))
      .map((c) => (r.action === "UPDATE" ? `${c.label}: ${c.before} para ${c.after}` : `${c.label}: ${r.action === "DELETE" ? c.before : c.after}`))
      .join("; ");
    return [
      fmt(r.at),
      r.actor_id ? (who.get(r.actor_id) ?? "Pessoa fora da equipe") : "Rotina automática",
      r.actor_role ? (ROLE_LABEL[r.actor_role] ?? r.actor_role) : "Sistema",
      trailPhrase(r),
      trailRecord(r, vendors.get(trailVendorId(r) ?? "")),
      assunto(r.entity),
      mudou,
      r.entity,
      r.entity_id ?? "",
      String(r.id),
    ]
      .map(csvCell)
      .join(";");
  });
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const rodape = rows.length >= TRAIL_EXPORT_MAX ? [csvCell(`Arquivo cortado em ${TRAIL_EXPORT_MAX} linhas: estreite os filtros para exportar o resto.`)] : [];
  const periodoTxt = TRAIL_PERIOD[filtros.periodo] ?? "datas escolhidas";
  const topo = [csvCell(`Trilha de auditoria exportada em ${fmt(new Date().toISOString())}; período: ${periodoTxt}; ${rows.length} linhas`)];
  return new NextResponse("\uFEFF" + [...topo, head.map(csvCell).join(";"), ...lines, ...rodape].join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="trilha-${hoje}.csv"`,
      "cache-control": "no-store",
    },
  });
}
