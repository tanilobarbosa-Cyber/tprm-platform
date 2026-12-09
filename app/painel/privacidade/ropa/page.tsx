import Link from "next/link";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { RopaNoAccess } from "@/components/privacy/ropa-no-access";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FlashMessage } from "@/components/vendors/flash";
import { LEGAL_BASES, ROPA_STATUS, canEditRopa, canSeeRopa } from "@/lib/privacy/ropa";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Inventário de dados pessoais (ROPA)" };

type Row = {
  id: string;
  code: string;
  name: string;
  legal_basis: keyof typeof LEGAL_BASES;
  has_sensitive: boolean;
  has_children: boolean;
  international_transfer: boolean;
  status: keyof typeof ROPA_STATUS;
  business_areas: { name: string } | null;
  processing_activity_vendors: { vendor_id: string; ended_at: string | null; vendors: { name: string } | null }[];
};

export default async function RopaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const shell = { name, role: role ? ROLE_LABEL[role] : "sem papel" };

  // RLS decides the rows: everything for analyst, Encarregado, admin and visitante; own area for risk owner.
  const { data } = canSeeRopa(role)
    ? await supabase
        .from("processing_activities")
        .select("id, code, name, legal_basis, has_sensitive, has_children, international_transfer, status, business_areas(name), processing_activity_vendors(vendor_id, ended_at, vendors(name))")
        .order("code")
    : { data: [] };
  // Ended links (037) stay in the operation's history, not in the list.
  const rows = ((data ?? []) as unknown as Row[]).map((r) => ({
    ...r,
    processing_activity_vendors: r.processing_activity_vendors.filter((l) => !l.ended_at),
  }));

  return (
    <AppShell active="/painel/privacidade/ropa" user={shell} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Inventário (ROPA)" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Inventário de dados pessoais (ROPA)</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Registro das operações de tratamento (LGPD art. 37): o que é tratado, de quem, para quê, com qual base legal,
              por quanto tempo e com quais fornecedores. Nada é apagado: a operação é encerrada e tudo fica na trilha.
            </p>
          </div>
          {canEditRopa(role) && (
            <Link href="/painel/privacidade/ropa/nova"
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              <Plus className="size-4" aria-hidden="true" /> Nova operação
            </Link>
          )}
        </div>

        <FlashMessage erro={sp.erro} ok={sp.ok} />

        {!canSeeRopa(role) ? (
          <RopaNoAccess />
        ) : (
          <Card className="overflow-x-auto p-5">
            {role === "risk_owner" && (
              <p className="mb-3 text-sm text-muted-foreground">Você vê só as operações da sua área.</p>
            )}
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma operação registrada.</p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Operações de tratamento</caption>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Código</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Operação</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Área</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Base legal</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Atenção</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Fornecedores</th>
                    <th scope="col" className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-3 font-mono text-xs">{r.code}</td>
                      <td className="py-2.5 pr-3">
                        <Link href={`/painel/privacidade/ropa/${r.id}`} className="font-medium text-primary hover:underline">{r.name}</Link>
                      </td>
                      <td className="py-2.5 pr-3">{r.business_areas?.name ?? "—"}</td>
                      <td className="py-2.5 pr-3">{LEGAL_BASES[r.legal_basis]?.split(" (")[0] ?? r.legal_basis}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {r.has_sensitive && <Badge variant="warning">Sensível</Badge>}
                          {r.has_children && <Badge variant="warning">Criança</Badge>}
                          {r.international_transfer && <Badge variant="outline">Transferência</Badge>}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        {r.processing_activity_vendors.length === 0 ? (
                          <span className="text-muted-foreground">nenhum</span>
                        ) : (
                          <ul>
                            {r.processing_activity_vendors.map((l) => (
                              <li key={l.vendor_id}>
                                <Link href={`/painel/fornecedores/${l.vendor_id}#tratamento`} className="hover:underline">
                                  {l.vendors?.name ?? "Fornecedor"}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="py-2.5">
                        <Badge variant={r.status === "ativa" ? "success" : "outline"}>{ROPA_STATUS[r.status] ?? r.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        )}
      </div>
    </AppShell>
  );
}
