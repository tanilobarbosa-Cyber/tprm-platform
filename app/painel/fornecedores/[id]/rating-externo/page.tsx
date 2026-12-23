import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { BackLink } from "@/components/app/back-link";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Globe } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../../LogoutButton";
import { runExternalScan, setVendorDomain } from "../../external-rating-actions";
import { dia, diaHora } from "@/lib/datas";
import { frasesDaNota, linkCriarAchado, pontosDaLinha } from "@/lib/vendors/nota-externa";
import { ActionForm, BotaoEnviar } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
// The manual run collects public data (DNS, one HTTPS request, crt.sh): give it time.
export const maxDuration = 60;
export const metadata: Metadata = { title: "Nota externa" };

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
  { key: "score_headers", label: "Proteção do site", weight: 20 },
  { key: "score_surface", label: "Exposição na internet", weight: 15 },
  { key: "score_dnssec", label: "Assinatura do domínio (DNSSEC)", weight: 10 },
] as const;

const SEVERITY: Record<ExtFinding["severity"], { label: string; cls: string }> = {
  alto: { label: "Alto", cls: "bg-destructive/10 text-destructive" },
  medio: { label: "Moderado", cls: "bg-warning/15 text-warning-text" },
  baixo: { label: "Baixo", cls: "bg-muted text-muted-foreground" },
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
  // Linha da nota: da análise mais antiga para a mais nova (até 12).
  const serie = [...scans].reverse();
  const W = 320, H = 120;
  const pontos = pontosDaLinha(serie.map((s) => s.score_total), W, H);

  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href={`/painel/fornecedores/${id}`} label="Voltar ao fornecedor" />
          <Breadcrumbs items={[{ label: "Fornecedores", href: "/painel/fornecedores" }, { label: vendor.name, href: `/painel/fornecedores/${id}` }, { label: "Nota externa" }]} />
          <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Nota externa</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {vendor.domain ?? "Sem domínio cadastrado"}
                {last ? `. Última análise: ${fmt(last.scanned_at)} (${last.trigger_kind === "manual" ? "manual" : "semanal"}).` : "."}
              </p>
            </div>
            {/* UX-17e (página 16): Trocar domínio e Analisar de novo no topo. */}
            {staff && (
              <div className="flex flex-wrap items-start gap-2">
                {/* Fechado ao abrir a tela (achado do teste da UX-17e: aberto sozinho cobria a mensagem). */}
                <details className="group relative">
                  <summary className={cn(buttonVariants({ variant: "outline" }), "list-none [&::-webkit-details-marker]:hidden")}>
                    <Globe className="size-4" aria-hidden="true" /> {vendor.domain ? "Trocar domínio" : "Cadastrar domínio"}
                  </summary>
                  <Card className="absolute right-0 z-10 mt-2 w-[min(22rem,calc(100vw-2rem))] space-y-2 p-4 shadow-lg">
                    <ActionForm action={setVendorDomain.bind(null, id)} className="space-y-2">
                      <Label htmlFor="domain" className="text-xs">Domínio principal (sem https:// e sem www)</Label>
                      <Input id="domain" name="domain" defaultValue={vendor.domain ?? ""} placeholder="fornecedor.com.br" maxLength={253} autoComplete="off" spellCheck={false} />
                      <Button type="submit" size="sm">Salvar domínio</Button>
                    </ActionForm>
                    {vendor.is_demo && (
                      <p className="text-xs text-muted-foreground">
                        Fornecedor sintético: use um domínio seu ou um domínio público só como demonstração técnica. Não publique a nota de
                        uma empresa real como se fosse uma avaliação dela.
                      </p>
                    )}
                  </Card>
                </details>
                <ActionForm action={runExternalScan.bind(null, id)}>
                  <BotaoEnviar disabled={!vendor.domain} enviando="Analisando...">Analisar de novo</BotaoEnviar>
                </ActionForm>
              </div>
            )}
          </div>
        </div>

        <FlashMessage ok={sp.ok} />

        {!last ? (
          <Card className="p-5 text-sm text-muted-foreground">
            Nenhuma análise ainda. {staff ? "Cadastre o domínio e clique em Analisar de novo (leva até 30 segundos)." : "A equipe de TPRM roda a primeira análise."}
          </Card>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <Card className="space-y-2 p-5">
                <p className="text-xs text-muted-foreground">Nota de fora</p>
                <p className="text-5xl font-semibold tabular-nums">{last.score_total ?? "–"}</p>
                <p className="text-sm">{frasesDaNota(last.grade, prev?.score_total ?? null, prev ? dia(prev.scanned_at) : null)}</p>
                {last.raw.address === "endereco_bloqueado" && (
                  <p className="text-xs text-destructive">O domínio aponta para endereço interno: a conexão foi bloqueada (proteção contra SSRF).</p>
                )}
                {pontos.length > 1 && (
                  <figure className="pt-2">
                    <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" role="img" aria-label={`Notas das últimas ${serie.length} análises: ${serie.map((s) => s.score_total ?? "sem nota").join(", ")}`}>
                      <line x1="0" x2={W} y1={H - 6} y2={H - 6} className="stroke-border" strokeWidth="1" />
                      <polyline points={pontos.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" className="stroke-primary" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
                      <circle cx={pontos[pontos.length - 1].x} cy={pontos[pontos.length - 1].y} r="5" className="fill-primary" />
                    </svg>
                    <figcaption className="text-xs text-muted-foreground">
                      {dia(serie[0].scanned_at)} a {dia(last.scanned_at)}
                    </figcaption>
                  </figure>
                )}
              </Card>
              <Card className="p-5">
                <h2 className="mb-3 text-lg font-semibold">Por categoria</h2>
                <ul className="space-y-4">
                  {CATEGORIES.map((c) => {
                    const v = last[c.key];
                    return (
                      <li key={c.key}>
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span>{c.label} <span className="text-xs text-muted-foreground">peso {c.weight}</span></span>
                          <span className="font-semibold tabular-nums">{v ?? "sem dado"}</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={v ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={c.label}>
                          {v != null && <div className="h-full rounded-full bg-primary" style={{ width: `${v}%` }} />}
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

            <Card className="rola-x relative overflow-x-auto p-5">
              <h2 className="mb-3 text-lg font-semibold">O que pedir ao fornecedor</h2>
              {last.findings.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum ponto encontrado nas checagens passivas.</p>
              ) : (
                <table className="w-full text-sm">
                  <caption className="sr-only">Pontos da nota externa e o que pedir ao fornecedor</caption>
                  <thead className="border-b text-left text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Ponto</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Severidade</th>
                      <th scope="col" className="py-2 pr-3 font-medium">O que pedir</th>
                      {staff && <th scope="col" className="py-2 font-medium"><span className="sr-only">Ação</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {last.findings.map((f, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="py-3 pr-3 font-medium">{f.title}</td>
                        <td className="py-3 pr-3">
                          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", SEVERITY[f.severity]?.cls)}>{SEVERITY[f.severity]?.label ?? f.severity}</span>
                        </td>
                        <td className="py-3 pr-3">{f.recommendation}</td>
                        {staff && (
                          <td className="py-3 text-right">
                            <Link href={linkCriarAchado(id, f.title, f.severity, f.recommendation)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                              Criar achado<span className="sr-only">: {f.title}</span>
                            </Link>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Usa só dados públicos (DNS, certificados públicos, uma conexão HTTPS e os cabeçalhos da página inicial). Não testa portas nem
                procura falhas. É um sinal de alerta: não vê os controles internos e não decide sozinho; a decisão fica no{" "}
                <Link href={`/painel/fornecedores/${id}/perfil-risco`} className="text-primary-text underline">perfil de risco</Link>.
              </p>
            </Card>

            <details className="rounded-xl border bg-card p-5 text-sm">
              <summary className="cursor-pointer font-semibold">Detalhes da análise (subdomínios e histórico)</summary>
              <div className="mt-4 space-y-4">
                <div>
                  <h2 className="mb-1 font-semibold">Subdomínios em certificados públicos</h2>
                  {last.raw.surface?.available ? (
                    <>
                      <p className="text-muted-foreground">{last.subdomain_count} encontrados no crt.sh. Só listados: a plataforma não acessa nenhum deles.</p>
                      {!!last.raw.surface.sensitive?.length && (
                        <p className="mt-2">Nomes sensíveis: <span className="font-mono text-xs">{last.raw.surface.sensitive.join(", ")}</span></p>
                      )}
                      {!!last.raw.surface.sample?.length && (
                        <p className="mt-2 font-mono text-xs leading-relaxed">{last.raw.surface.sample.join(", ")}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-muted-foreground">O crt.sh não respondeu nesta análise; a categoria ficou fora da nota.</p>
                  )}
                </div>
                <div className="rola-x relative overflow-x-auto">
                  <h2 className="mb-2 font-semibold">Histórico</h2>
                  <table className="w-full">
                    <caption className="sr-only">Histórico da nota externa</caption>
                    <thead className="border-b text-left text-muted-foreground">
                      <tr>
                        <th scope="col" className="py-2 pr-3 font-medium">Data</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Origem</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Nota</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Conceito</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Pontos</th>
                        <th scope="col" className="py-2 font-medium">Regra</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scans.map((s) => (
                        <tr key={s.id} className="border-b last:border-0">
                          <td className="py-2 pr-3 tabular-nums">{fmt(s.scanned_at)}</td>
                          <td className="py-2 pr-3">{s.trigger_kind === "manual" ? "Manual" : "Semanal"}</td>
                          <td className="py-2 pr-3 tabular-nums">{s.score_total ?? "–"}</td>
                          <td className="py-2 pr-3">{s.grade ?? "–"}</td>
                          <td className="py-2 pr-3 tabular-nums">{s.findings.length}</td>
                          <td className="py-2">{s.rule_version}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>
          </>
        )}
      </div>
    </AppShell>
  );
}
