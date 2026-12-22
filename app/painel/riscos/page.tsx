import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { LogoutButton } from "../LogoutButton";
import { requireStaff } from "@/lib/vendors/session";
import {
  LEVEL_CLASS,
  LEVEL_LABEL,
  RISK_CATEGORIES,
  RISK_SOURCES,
  RISK_STATUS,
  ROLE_LABEL,
  type RiskLevel,
} from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { dia } from "@/lib/datas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Registro de riscos" };

type Row = {
  id: string;
  source: keyof typeof RISK_SOURCES;
  source_ref: string | null;
  vendor_id: string | null;
  vendor_name: string | null;
  vendor_is_critical: boolean | null;
  title: string;
  category: keyof typeof RISK_CATEGORIES;
  inherent_score: number;
  residual_score: number;
  residual_level: RiskLevel;
  status: keyof typeof RISK_STATUS;
  risk_owner_id: string | null;
  due_date: string | null;
  next_review_at: string | null;
  is_demo: boolean;
  acceptance_status: "pendente" | "aprovado" | null;
  acceptance_valid_until: string | null;
  last_closed_acceptance_status: "vencido" | "invalidado" | null;
  appetite: number | null;
  above_appetite: boolean;
};

const LEVELS: RiskLevel[] = ["critico", "alto", "medio", "baixo"];

export default async function RiscosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();

  // Read-only view (security_invoker): the same RLS as the risk table applies.
  let query = supabase
    .from("risk_register")
    .select(
      "id, source, source_ref, vendor_id, vendor_name, vendor_is_critical, title, category, inherent_score, residual_score, residual_level, status, risk_owner_id, due_date, next_review_at, is_demo, acceptance_status, acceptance_valid_until, last_closed_acceptance_status, appetite, above_appetite",
    )
    .order("residual_score", { ascending: false })
    .order("title");

  if (sp.origem && sp.origem in RISK_SOURCES) query = query.eq("source", sp.origem);
  if (sp.nivel && (LEVELS as string[]).includes(sp.nivel)) query = query.eq("residual_level", sp.nivel);
  if (sp.apetite === "acima") query = query.eq("above_appetite", true);
  if (sp.status && sp.status in RISK_STATUS) query = query.eq("status", sp.status);
  else if (sp.status !== "todos") query = query.neq("status", "encerrado");

  const { data, error } = await query;
  if (error) console.error("[risks] register", error.message);
  const rows = (data ?? []) as Row[];

  const { data: memberData } = await supabase.rpc("list_members");
  const members = (memberData ?? []) as { user_id: string; display_name: string }[];
  const ownerName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name;

  const today = new Date().toISOString().slice(0, 10);
  const open = rows.filter((r) => r.status !== "encerrado");
  const highOrCritical = open.filter((r) => r.residual_level === "alto" || r.residual_level === "critico").length;
  const noOwner = open.filter((r) => !r.risk_owner_id).length;
  const reviewOverdue = open.filter((r) => r.next_review_at && r.next_review_at < today).length;
  const sources = new Set(open.map((r) => r.source)).size;
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  // Approved but past validity counts as lapsed even before the daily job runs.
  const isLapsed = (r: Row) =>
    (r.acceptance_status === "aprovado" && !!r.acceptance_valid_until && r.acceptance_valid_until < today) ||
    (!r.acceptance_status && !!r.last_closed_acceptance_status && r.status === "aberto");
  const lapsed = open.filter(isLapsed).length;
  const aboveAppetite = open.filter((r) => r.above_appetite).length;
  const expiringSoon = open.filter(
    (r) => r.acceptance_status === "aprovado" && r.acceptance_valid_until && r.acceptance_valid_until >= today && r.acceptance_valid_until <= in30,
  ).length;

  return (
    <AppShell active="/painel/riscos" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Breadcrumbs items={[{ label: "Registro de riscos" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Registro de riscos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Todos os riscos de TI num só lugar, com o mesmo método (probabilidade × impacto), a mesma matriz de alçada e a mesma trilha.
            Cada módulo é uma origem: hoje, terceiros (TPRM); depois, privacidade e governança de IA.
          </p>
        </div>
        <Link href="/painel/riscos/apetite" className="text-sm font-medium text-primary hover:underline">Apetite por categoria →</Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-7">
          <Stat label="Riscos na lista" value={open.length} />
          <Stat label="Altos ou críticos (residual)" value={highOrCritical} warn={highOrCritical > 0} />
          <Link href="/painel/riscos?apetite=acima" className="rounded-xl focus-visible:outline-2 [&>div]:h-full">
            <Stat label="Acima do apetite" value={aboveAppetite} warn={aboveAppetite > 0} />
          </Link>
          <Stat label="Sem dono" value={noOwner} warn={noOwner > 0} />
          <Stat label="Revisão vencida" value={reviewOverdue} warn={reviewOverdue > 0} />
          <Stat label="Aceites vencidos ou invalidados, sem novo aceite" value={lapsed} warn={lapsed > 0} />
          <Stat label="Aceites que vencem em 30 dias" value={expiringSoon} warn={expiringSoon > 0} />
        </div>

        <form className="flex flex-wrap items-end gap-3" role="search">
          <div>
            <label htmlFor="origem" className="sr-only">Origem</label>
            <Select id="origem" name="origem" defaultValue={sp.origem ?? ""}>
              <option value="">Todas as origens</option>
              {Object.entries(RISK_SOURCES).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="nivel" className="sr-only">Nível residual</label>
            <Select id="nivel" name="nivel" defaultValue={sp.nivel ?? ""}>
              <option value="">Todos os níveis</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>{LEVEL_LABEL[l]}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="status" className="sr-only">Status</label>
            <Select id="status" name="status" defaultValue={sp.status ?? ""}>
              <option value="">Em aberto (sem encerrados)</option>
              <option value="todos">Todos, inclusive encerrados</option>
              {Object.entries(RISK_STATUS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </div>
          <label className="flex h-10 items-center gap-2 text-sm">
            <input type="checkbox" name="apetite" value="acima" defaultChecked={sp.apetite === "acima"} className="size-4" />
            Só acima do apetite
          </label>
          <Button type="submit" variant="outline">Filtrar</Button>
          <p className="text-xs text-muted-foreground">{sources} origem(ns) com risco aberto.</p>
        </form>

        <Card data-tour="registro" className="rola-x relative overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">Registro de riscos de TI</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Risco</th>
                <th scope="col" className="px-4 py-3 font-medium">Origem</th>
                <th scope="col" className="px-4 py-3 font-medium">Inerente</th>
                <th scope="col" className="px-4 py-3 font-medium">Residual</th>
                <th scope="col" className="px-4 py-3 font-medium">Dono</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="px-4 py-3">
                    {/* UX-11: o título abre a ficha do risco; o fornecedor, a ficha dele. */}
                    <Link href={`/painel/riscos/${r.id}`} className="font-medium hover:underline">
                      {r.title}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {RISK_CATEGORIES[r.category] ?? r.category}
                      {r.is_demo && <Badge variant="outline" className="text-[10px]">demo</Badge>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-medium">{RISK_SOURCES[r.source] ?? r.source}</span>
                    <div className="text-muted-foreground">
                      {r.vendor_id && r.vendor_name ? (
                        <Link href={`/painel/fornecedores/${r.vendor_id}?aba=riscos`} className="underline-offset-2 hover:underline">
                          {r.vendor_name}
                        </Link>
                      ) : (
                        (r.vendor_name ?? r.source_ref ?? "–")
                      )}
                      {r.vendor_is_critical && " · crítico"}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{r.inherent_score}</td>
                  <td className="px-4 py-3">
                    <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", LEVEL_CLASS[r.residual_level])}>
                      {r.residual_score} · {LEVEL_LABEL[r.residual_level]}
                    </span>
                    {r.above_appetite && (
                      <span className="mt-1 block text-xs font-medium text-destructive">acima do apetite ({r.appetite})</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {r.risk_owner_id ? ownerName(r.risk_owner_id) ?? "–" : <span className="font-medium text-destructive">Sem dono</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">
                    {RISK_STATUS[r.status]}
                    {r.acceptance_status === "aprovado" && r.acceptance_valid_until && (
                      <span className={cn("block", r.acceptance_valid_until < today ? "font-medium text-destructive" : "text-muted-foreground")}>
                        aceito até {dia(r.acceptance_valid_until)}
                      </span>
                    )}
                    {r.acceptance_status === "pendente" && <span className="block text-muted-foreground">aceite pendente</span>}
                    {!r.acceptance_status && r.last_closed_acceptance_status && r.status === "aberto" && (
                      <span className="block font-medium text-warning">
                        {r.last_closed_acceptance_status === "vencido" ? "aceite vencido: revisar" : "aceite invalidado: revisar"}
                      </span>
                    )}
                    {r.status !== "aceito" && r.status !== "encerrado" && r.due_date && r.due_date < today && (
                      <span className="block font-medium text-destructive">prazo vencido</span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <EmptyState
                    as="td"
                    colSpan={6}
                    icon={ShieldCheck}
                    title="Nenhum risco com esses filtros"
                    description="Troque os filtros para ver outros riscos. Riscos encerrados continuam no histórico."
                  />
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
    </AppShell>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", warn && "text-warning")}>{value}</p>
    </Card>
  );
}
