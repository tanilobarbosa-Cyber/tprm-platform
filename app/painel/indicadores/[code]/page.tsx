import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { IndicatorStatusBadge } from "@/components/indicators/status-badge";
import { PRIVACY_OBJECTIVE, canSeeIndicatorDetail, formatTarget, formatValue, type IndicatorRow } from "@/lib/indicators/privacy";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Itens do indicador" };

type Item = { item_ref: string | null; item_name: string; area_name: string | null; note: string | null; critical: boolean | null };

const CODE = /^PRIV-(0[1-9]|10)$/;

export default async function IndicadorDetalhePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!CODE.test(code)) notFound();
  const { supabase, name, role } = await requireStaff();
  const allowed = canSeeIndicatorDetail(role);

  // Números: todos os membros. Itens: o banco recusa CISO e comitê (migração 043).
  const { data: all } = await supabase.rpc("privacy_indicators");
  const ind = ((all ?? []) as IndicatorRow[]).find((r) => r.code === code);
  const { data: items, error } = allowed ? await supabase.rpc("privacy_indicator_detail", { p_code: code }) : { data: [], error: null };
  const rows = (items ?? []) as Item[];
  const v = ind ? formatValue(ind) : null;

  return (
    <AppShell active="/painel/indicadores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Indicadores", href: "/painel/indicadores" }, { label: code }]} />
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              <span className="font-mono text-base text-muted-foreground">{code}</span> {ind?.name ?? "Indicador"}
            </h1>
            {ind && <IndicatorStatusBadge status={ind.status} />}
          </div>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{PRIVACY_OBJECTIVE[code]}</p>
          {ind && v && (
            <p className="mt-2 text-sm">
              Valor: <strong className="tabular-nums">{v.main}</strong>
              {v.sub && <span className="text-muted-foreground"> ({v.sub})</span>} · Meta: {formatTarget(ind)}
            </p>
          )}
        </div>

        {!allowed ? (
          <Card className="p-5 text-sm">
            Seu papel vê os números agregados deste indicador, sem a lista de itens (decisão de 09/12/2026: a lista mostra onde estão os
            dados pessoais). <Link href="/painel/indicadores" className="text-primary hover:underline">Voltar aos indicadores</Link>
          </Card>
        ) : error ? (
          <Card role="alert" className="p-5 text-sm">Não foi possível carregar os itens agora. Recarregue a página.</Card>
        ) : (
          <Card className="overflow-x-auto p-5">
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum item fora da meta no seu escopo.</p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Itens do indicador {code}</caption>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Código</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Item</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Área</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Situação</th>
                    <th scope="col" className="py-2 font-medium">Recorte</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.item_ref ?? ""}-${r.item_name}-${i}`} className="border-b last:border-0">
                      <td className="py-2.5 pr-3 font-mono text-xs">{r.item_ref ?? "—"}</td>
                      <td className="py-2.5 pr-3">{r.item_name}</td>
                      <td className="py-2.5 pr-3">{r.area_name ?? "—"}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">{r.note ?? "—"}</td>
                      <td className="py-2.5">{r.critical ? <Badge variant="warning">Crítico</Badge> : <span className="text-muted-foreground">Comum</span>}</td>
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
