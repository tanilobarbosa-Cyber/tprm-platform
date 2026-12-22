import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { BackLink } from "@/components/app/back-link";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Globe, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../../LogoutButton";
import { runExternalScan, setVendorDomain } from "../../external-rating-actions";
import { diaHora } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
// The manual run collects public data (DNS, one HTTPS request, crt.sh): give it time.
export const maxDuration = 60;
export const metadata: Metadata = { title: "Rating externo" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmt = (d: string) => diaHora(d);

type ExtFinding = { category: string; severity: "alto" | "medio" | "baixo"; title: string; recommendation: string };
type Scan = {
  id: string;
  domain: string;
  scanned_at: string;
  trigger_kind: "manual" | "agendado";
  rule_version: string;
  score_total: number | null;
  grade: string | null;
  score_email: number | null;
  score_tls: number | null;
  score_headers: number | null;
  score_surface: number | null;
  score_dnssec: number | null;
  subdomain_count: number | null;
  findings: ExtFinding[];
  raw: {
    address?: string;
    email?: { spf?: string; dmarc?: string; dmarc_pct?: number | null };
    tls?: { protocol?: string; days_left?: number; issuer?: string };
    surface?: { available: boolean; sensitive?: string[]; sample?: string[] };
  };
};

const CATEGORIES = [
  { key: "score_email", label: "E-mail (SPF e DMARC)", weight: 30 },
  { key: "score_tls", label: "Certificado e TLS", weight: 25 },
  { key: "score_headers", label: "Cabeçalhos HTTP", weight: 20 },
  { key: "score_surface", label: "Superfície exposta", weight: 15 },
  { key: "score_dnssec", label: "DNSSEC", weight: 10 },
] as const;

const SEVERITY: Record<ExtFinding["severity"], { label: string; cls: string }> = {
  alto: { label: "Alto", cls: "bg-destructive/10 text-destructive" },
  medio: { label: "Moderado", cls: "bg-warning/15 text-warning-text" },
  baixo: { label: "Baixo", cls: "bg-muted text-muted-foreground" },
};

const GRADE_CLS: Record<string, string> = {
  A: "bg-success/12 text-success-text",
  B: "bg-success/12 text-success-text",
  C: "bg-warning/15 text-warning-text",
  D: "bg-destructive/10 text-destructive",
  E: "bg-destructive/10 text-destructive",
};

export default async function RatingExternoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const staff = role === "admin" || role === "analyst";

  const { data: vendor } = await supabase.from("vendors").select("id, name, domain, is_demo").eq("id", id).maybeSingle();
  if (!vendor) notFound();
  const { data: scanData } = await supabase
    .from("external_scans")
    .select("id, domain, scanned_at, trigger_kind, rule_version, score_total, grade, score_email, score_tls, score_headers, score_surface, score_dnssec, subdomain_count, findings, raw")
    .eq("vendor_id", id)
    .order("scanned_at", { ascending: false })
    .limit(12);
  const scans = (scanData ?? []) as Scan[];
  const last = scans[0];
  const prev = scans[1];
  const delta = last?.score_total != null && prev?.score_total != null ? last.score_total - prev.score_total : null;

  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href={`/painel/fornecedores/${id}`} label="Voltar ao fornecedor" />
          <Breadcrumbs items={[{ label: "Fornecedores", href: "/painel/fornecedores" }, { label: vendor.name, href: `/painel/fornecedores/${id}` }, { label: "Rating externo" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Rating externo (de fora para dentro)</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Nota automática da <strong>fachada pública</strong> do fornecedor, no estilo SecurityScorecard e BitSight, calculada só com dados
            públicos do domínio: DNS, certificados públicos (crt.sh), uma conexão HTTPS e os cabeçalhos da página inicial. Sem varredura de
            portas ou de vulnerabilidades e sem acesso aos subdomínios. É um <strong>sinal de alerta</strong>: não vê os controles internos e não
            decide sozinho. A decisão fica no <Link href={`/painel/fornecedores/${id}/perfil-risco`} className="text-primary hover:underline">perfil de risco</Link>.
          </p>
        </div>

        <FlashMessage ok={sp.ok} />

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="space-y-3 p-5 lg:col-span-2">
            <h2 className="flex items-center gap-2 font-semibold"><Globe className="size-4" aria-hidden="true" /> Domínio do fornecedor</h2>
            {staff ? (
              <ActionForm action={setVendorDomain.bind(null, id)} className="flex flex-wrap items-end gap-2">
                <div className="min-w-64 flex-1 space-y-1">
                  <Label htmlFor="domain" className="text-xs">Domínio principal (sem https:// e sem www)</Label>
                  <Input id="domain" name="domain" defaultValue={vendor.domain ?? ""} placeholder="fornecedor.com.br" maxLength={253} autoComplete="off" spellCheck={false} />
                </div>
                <Button type="submit" variant="outline" size="sm">Salvar domínio</Button>
              </ActionForm>
            ) : (
              <p className="text-sm">{vendor.domain ?? "Não cadastrado"}</p>
            )}
            {vendor.is_demo && (
              <p className="text-xs text-muted-foreground">
                Fornecedor sintético: use um domínio seu ou um domínio público só como demonstração técnica. Não publique a
                nota de uma empresa real como se fosse uma avaliação dela.
              </p>
            )}
          </Card>
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Rodar agora</h2>
            <p className="text-sm text-muted-foreground">Leva até 30 segundos. Limite de 1 análise a cada 10 minutos; a rodada automática é semanal.</p>
            {staff && (
              <ActionForm action={runExternalScan.bind(null, id)}>
                <Button type="submit" size="sm" disabled={!vendor.domain}>Calcular rating externo</Button>
              </ActionForm>
            )}
          </Card>
        </div>

        {!last ? (
          <Card className="p-5 text-sm text-muted-foreground">Nenhuma análise ainda.</Card>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="flex flex-col items-center justify-center gap-2 p-6 text-center">
                <p className="text-xs text-muted-foreground">Nota de {last.domain}</p>
                <p className="text-5xl font-semibold tabular-nums">{last.score_total ?? "–"}</p>
                {last.grade && (
                  <span className={cn("rounded-full px-3 py-0.5 text-sm font-semibold", GRADE_CLS[last.grade])}>Conceito {last.grade}</span>
                )}
                <p className="text-xs text-muted-foreground">
                  {fmt(last.scanned_at)} · {last.trigger_kind === "manual" ? "manual" : "semanal"} · regra {last.rule_version}
                </p>
                {delta !== null && (
                  <p className={cn("text-xs font-medium", delta < 0 ? "text-destructive" : delta > 0 ? "text-success" : "text-muted-foreground")}>
                    {delta === 0 ? "Igual à análise anterior" : `${delta > 0 ? "+" : ""}${delta} pontos desde a análise anterior`}
                  </p>
                )}
                {last.raw.address === "endereco_bloqueado" && (
                  <p className="text-xs text-destructive">O domínio aponta para endereço interno: a conexão foi bloqueada (proteção contra SSRF).</p>
                )}
              </Card>
              <Card className="p-5 lg:col-span-2">
                <h2 className="mb-3 font-semibold">Nota por categoria</h2>
                <ul className="space-y-3">
                  {CATEGORIES.map((c) => {
                    const v = last[c.key];
                    return (
                      <li key={c.key}>
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="font-medium">{c.label} <span className="text-xs font-normal text-muted-foreground">peso {c.weight}</span></span>
                          <span className="tabular-nums">{v ?? "sem dado"}</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={v ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={c.label}>
                          {v != null && (
                            <div className={cn("h-full rounded-full", v >= 80 ? "bg-primary" : v >= 50 ? "bg-warning" : "bg-destructive")} style={{ width: `${v}%` }} />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-xs text-muted-foreground">
                  SPF {last.raw.email?.spf ?? "–"} · DMARC {last.raw.email?.dmarc ?? "–"} · {last.raw.tls?.protocol ?? "sem TLS"}
                  {last.raw.tls?.days_left != null && ` · certificado vence em ${last.raw.tls.days_left} dias`}
                  {last.raw.tls?.issuer && ` · emissor ${last.raw.tls.issuer}`}
                </p>
              </Card>
            </div>

            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold"><ShieldAlert className="size-4" aria-hidden="true" /> Achados de superfície ({last.findings.length})</h2>
              {last.findings.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum problema encontrado nas checagens passivas.</p>
              ) : (
                <ul className="divide-y">
                  {last.findings.map((f, i) => (
                    <li key={i} className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", SEVERITY[f.severity]?.cls)}>{SEVERITY[f.severity]?.label ?? f.severity}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{f.title}</span>
                        <span className="block text-xs text-muted-foreground">{f.recommendation}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="mb-1 font-semibold">Subdomínios em certificados públicos</h2>
              {last.raw.surface?.available ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    {last.subdomain_count} encontrados no crt.sh. Só listados: a plataforma não acessa nenhum deles.
                  </p>
                  {!!last.raw.surface.sensitive?.length && (
                    <p className="mt-2 text-sm">
                      Nomes sensíveis: <span className="font-mono text-xs">{last.raw.surface.sensitive.join(", ")}</span>
                    </p>
                  )}
                  {!!last.raw.surface.sample?.length && (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-primary">Ver amostra ({last.raw.surface.sample.length})</summary>
                      <p className="mt-2 font-mono text-xs leading-relaxed">{last.raw.surface.sample.join(", ")}</p>
                    </details>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">O crt.sh não respondeu nesta análise; a categoria ficou fora da nota.</p>
              )}
            </Card>

            <Card className="rola-x relative overflow-x-auto p-5">
              <h2 className="mb-3 font-semibold">Histórico</h2>
              <table className="w-full text-sm">
                <caption className="sr-only">Histórico do rating externo</caption>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Data</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Origem</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Nota</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Conceito</th>
                    <th scope="col" className="py-2 font-medium">Achados</th>
                  </tr>
                </thead>
                <tbody>
                  {scans.map((s) => (
                    <tr key={s.id} className="border-b last:border-0">
                      <td className="py-2 pr-3 tabular-nums">{fmt(s.scanned_at)}</td>
                      <td className="py-2 pr-3">{s.trigger_kind === "manual" ? "Manual" : "Semanal"}</td>
                      <td className="py-2 pr-3 tabular-nums">{s.score_total ?? "–"}</td>
                      <td className="py-2 pr-3">{s.grade ?? "–"}</td>
                      <td className="py-2 tabular-nums">{s.findings.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
