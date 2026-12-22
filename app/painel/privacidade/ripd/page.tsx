import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FlashMessage } from "@/components/vendors/flash";
import { RIPD_RESULT, RIPD_STATUS, canSeeRipd } from "@/lib/privacy/ripd";
import { canSeeRopa } from "@/lib/privacy/ropa";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Triagens de RIPD" };

type Row = {
  id: string;
  code: string;
  activity_id: string;
  activity_code: string;
  activity_name: string;
  result: keyof typeof RIPD_RESULT;
  status: keyof typeof RIPD_STATUS;
  risk_id: string | null;
  created_at: string;
  concluded_at: string | null;
  business_areas: { name: string } | null;
};

export default async function RipdPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const { data } = canSeeRipd(role)
    ? await supabase
        .from("ripd_screenings")
        .select("id, code, activity_id, activity_code, activity_name, result, status, risk_id, created_at, concluded_at, business_areas(name)")
        .order("created_at", { ascending: false })
    : { data: [] };
  const rows = (data ?? []) as unknown as Row[];
  const ropaLink = canSeeRopa(role);

  return (
    <AppShell active="/painel/privacidade/ripd" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Triagens de RIPD" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Triagens de RIPD</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Cada triagem diz se uma operação do inventário é de alto risco (Resolução CD/ANPD nº 2/2022, art. 4º) e, portanto,
            se o relatório de impacto (RIPD) é recomendado. O Encarregado conclui com parecer; alto risco abre um risco no registro.
            {ropaLink && " Para abrir uma triagem, vá à operação no Inventário (ROPA)."}
          </p>
        </div>
        <FlashMessage ok={sp.ok} />
        {!canSeeRipd(role) ? (
          <Card className="p-5 text-sm">Seu papel não lê as triagens de RIPD.</Card>
        ) : (
          <Card className="rola-x relative overflow-x-auto p-5">
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma triagem registrada.</p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Triagens de RIPD</caption>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Código</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Operação</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Área</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Resultado</th>
                    <th scope="col" className="py-2 font-medium">Risco</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-3">
                        <Link href={`/painel/privacidade/ripd/${r.id}`} className="font-mono text-xs text-primary hover:underline">{r.code}</Link>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-mono text-xs text-muted-foreground">{r.activity_code}</span> {r.activity_name}
                      </td>
                      <td className="py-2.5 pr-3">{r.business_areas?.name ?? "—"}</td>
                      <td className="py-2.5 pr-3">
                        {r.status === "concluida" ? (
                          <Badge variant={RIPD_RESULT[r.result].variant}>{RIPD_RESULT[r.result].label}</Badge>
                        ) : (
                          <Badge variant="outline">Rascunho ({RIPD_RESULT[r.result].label.toLowerCase()})</Badge>
                        )}
                      </td>
                      <td className="py-2.5">
                        {r.risk_id ? <Link href="/painel/riscos" className="text-primary hover:underline">aberto</Link> : "—"}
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
