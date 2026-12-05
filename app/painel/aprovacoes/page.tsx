import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { requireStaff } from "@/lib/vendors/session";
import { APPROVAL_LEVEL, LEVEL_CLASS, LEVEL_LABEL, ROLE_LABEL, riskLevel } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Aprovações" };

type Pending = { acceptance_id: string; level: string; risk_id: string; vendor_id: string };
type RiskRow = { id: string; title: string; residual_score: number };
type VendorRow = { id: string; name: string; is_critical: boolean };
type AccRow = { id: string; justification: string; valid_until: string };

export default async function AprovacoesPage() {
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

  return (
    <AppShell active="/painel/aprovacoes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Minhas aprovações</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Aceites de risco que esperam a sua assinatura, conforme a matriz de alçada. Seu papel: {role ? ROLE_LABEL[role] : "sem papel"}.
          </p>
        </div>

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
                      <Link href={`/painel/fornecedores/${i.vendor_id}#aceites`} className="font-medium hover:underline">{v?.name}</Link>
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
      </div>
    </AppShell>
  );
}
