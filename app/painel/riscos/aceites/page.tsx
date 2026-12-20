import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { requireStaff } from "@/lib/vendors/session";
import { APPROVAL_LEVEL, LEVEL_CLASS, LEVEL_LABEL, ROLE_LABEL, riskLevel } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Aceites de risco" };

type Pending = { acceptance_id: string; level: string; risk_id: string; vendor_id: string };
type RiskRow = { id: string; title: string; residual_score: number };
type VendorRow = { id: string; name: string; is_critical: boolean };
type AccRow = { id: string; justification: string; valid_until: string };

type AllRow = {
  id: string;
  risk_id: string;
  status: string;
  valid_until: string;
  created_at: string;
  required_levels: string[];
  above_appetite: boolean;
  vendor_risks: { title: string; residual_score: number; vendor_id: string | null } | null;
  risk_acceptance_letters: { id: string } | { id: string }[] | null;
};

const ACC_STATUS: Record<string, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  rejeitado: "Rejeitado",
  vencido: "Vencido",
  invalidado: "Invalidado",
};

export default async function AceitesPage() {
  const { supabase, name, role } = await requireStaff();

  // Database decides what this user may sign (role, ownership, segregation of duties).
  const { data: queue } = await supabase.rpc("my_pending_approvals");
  const items = (queue ?? []) as Pending[];

  const [{ data: risks }, { data: vendors }, { data: accs }] = items.length
    ? await Promise.all([
        supabase.from("vendor_risks").select("id, title, residual_score").in("id", items.map((i) => i.risk_id)),
        supabase.from("vendors").select("id, name, is_critical").in("id", items.map((i) => i.vendor_id)),
        supabase.from("risk_acceptances").select("id, justification, valid_until, created_at").in("id", items.map((i) => i.acceptance_id)),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  // Every acceptance, newest first, with its frozen letter when approved.
  const { data: allData, error: allErr } = await supabase
    .from("risk_acceptances")
    .select("id, risk_id, status, valid_until, created_at, required_levels, above_appetite, vendor_risks(title, residual_score, vendor_id), risk_acceptance_letters(id)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (allErr) console.error("[acceptances] list", allErr.message);
  const all = (allData ?? []) as unknown as AllRow[];

  // 058 (C2.1): big drops of a risk wait for CISO or committee. RLS limits to risks in scope.
  const { data: dropData } =
    role === "ciso" || role === "committee"
      ? await supabase
          .from("risk_review_requests")
          .select("id, before_residual, res_likelihood, res_impact, requested_at, vendor_risks(title, vendor_id)")
          .eq("status", "pendente")
          .order("requested_at")
      : { data: [] };
  const drops = (dropData ?? []) as unknown as {
    id: string;
    before_residual: number;
    res_likelihood: number;
    res_impact: number;
    requested_at: string;
    vendor_risks: { title: string; vendor_id: string | null } | null;
  }[];
  const today = new Date().toISOString().slice(0, 10);

  return (
    <AppShell active="/painel/riscos/aceites" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Registro de riscos", href: "/painel/riscos" }, { label: "Aceites de risco" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Aceites de risco</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            O dono do risco assina sempre; o CISO ou o comitê entram conforme a alçada e o apetite. Cada aceite aprovado gera uma carta
            congelada com hash, que serve de evidência para auditoria. Abaixo, primeiro o que espera a sua assinatura. Seu papel: {role ? ROLE_LABEL[role] : "sem papel"}.
          </p>
        </div>

        {drops.length > 0 && (
          <Card className="space-y-2 p-5">
            <h2 className="font-semibold">Quedas de risco aguardando você</h2>
            <p className="text-sm text-muted-foreground">Revisões que baixam o risco dois níveis ou mais de 8 pontos. O risco só muda depois da sua aprovação.</p>
            <ul className="space-y-1 text-sm">
              {drops.map((d) => (
                <li key={d.id}>
                  <Link href={d.vendor_risks?.vendor_id ? `/painel/fornecedores/${d.vendor_risks.vendor_id}#quedas` : "/painel/riscos"} className="font-medium hover:underline">
                    {d.vendor_risks?.title ?? "Risco"}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    residual {d.before_residual} → {d.res_likelihood * d.res_impact} · pedido em {new Date(d.requested_at).toLocaleDateString("pt-BR")}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">Aceites aguardando a sua assinatura</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Fornecedor</th>
                <th scope="col" className="px-4 py-3 font-medium">Risco</th>
                <th scope="col" className="px-4 py-3 font-medium">Residual</th>
                <th scope="col" className="px-4 py-3 font-medium">Seu nível</th>
                <th scope="col" className="px-4 py-3 font-medium">Validade pedida</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const r = ((risks ?? []) as RiskRow[]).find((x) => x.id === i.risk_id);
                const v = ((vendors ?? []) as VendorRow[]).find((x) => x.id === i.vendor_id);
                const a = ((accs ?? []) as AccRow[]).find((x) => x.id === i.acceptance_id);
                const lvl = riskLevel(r?.residual_score ?? 0);
                return (
                  <tr key={`${i.acceptance_id}-${i.level}`} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      <Link href={i.vendor_id ? `/painel/fornecedores/${i.vendor_id}#aceites` : "/painel/riscos"} className="font-medium hover:underline">{v?.name}</Link>
                      {v?.is_critical && <span className="block text-xs text-warning">Fornecedor crítico</span>}
                    </td>
                    <td className="px-4 py-3">
                      {r?.title}
                      <span className="block text-xs text-muted-foreground line-clamp-1">{a?.justification}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_CLASS[lvl])}>
                        {r?.residual_score} · {LEVEL_LABEL[lvl]}
                      </span>
                    </td>
                    <td className="px-4 py-3">{APPROVAL_LEVEL[i.level]}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {a?.valid_until ? new Date(a.valid_until + "T00:00:00").toLocaleDateString("pt-BR") : "–"}
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">Nada aguardando a sua assinatura.</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>

        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Todos os aceites</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Risco</th>
                <th scope="col" className="px-4 py-3 font-medium">Alçada</th>
                <th scope="col" className="px-4 py-3 font-medium">Situação</th>
                <th scope="col" className="px-4 py-3 font-medium">Validade</th>
                <th scope="col" className="px-4 py-3 font-medium">Carta</th>
              </tr>
            </thead>
            <tbody>
              {all.map((a) => {
                const letter = Array.isArray(a.risk_acceptance_letters) ? a.risk_acceptance_letters[0] : a.risk_acceptance_letters;
                const expired = a.status === "aprovado" && a.valid_until < today;
                return (
                  <tr key={a.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      {a.vendor_risks?.vendor_id ? (
                        <Link href={`/painel/fornecedores/${a.vendor_risks.vendor_id}#riscos`} className="font-medium hover:underline">{a.vendor_risks?.title}</Link>
                      ) : (
                        <span className="font-medium">{a.vendor_risks?.title}</span>
                      )}
                      <span className="block text-xs text-muted-foreground">residual {a.vendor_risks?.residual_score}{a.above_appetite && " · acima do apetite"}</span>
                    </td>
                    <td className="px-4 py-3 text-xs">{a.required_levels.map((l) => APPROVAL_LEVEL[l]).join(" + ")}</td>
                    <td className={cn("px-4 py-3 text-xs", expired && "font-medium text-destructive")}>{expired ? "Vencido (aguarda rotina)" : ACC_STATUS[a.status] ?? a.status}</td>
                    <td className="px-4 py-3 text-xs tabular-nums">{new Date(a.valid_until + "T00:00:00").toLocaleDateString("pt-BR")}</td>
                    <td className="px-4 py-3 text-xs">
                      {letter ? (
                        <Link href={`/painel/riscos/aceites/${a.id}/carta`} className="font-medium text-primary hover:underline">Ver carta</Link>
                      ) : (
                        "–"
                      )}
                    </td>
                  </tr>
                );
              })}
              {all.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">Nenhum aceite registrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
    </AppShell>
  );
}
