import { ReadOnlyNotice } from "@/components/app/read-only-notice";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { Label } from "@/components/ui/label";
import { requireStaff } from "@/lib/vendors/session";
import { DEPTH, DOMAIN, FRAMEWORK_KIND, REG_FLAG_SHORT, ROLE_LABEL, SECTORS, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { setOrgSector, setOrgSla } from "./actions";
import { MandatoryControls, type MandatoryGap, type MandatoryRow } from "@/components/library/mandatory-controls";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Biblioteca de controles" };

type Framework = {
  id: string;
  code: string;
  name: string;
  version: string | null;
  kind: string;
  jurisdiction: string | null;
  licensed: boolean;
  mapping_verified?: boolean;
  sectors?: string[] | null;
  vendor_flags?: string[] | null;
  checked_on?: string | null;
};
type Requirement = { id: string; framework_id: string; ref: string; short_title: string };
type Control = {
  id: string;
  code: string;
  domain: string;
  title: string;
  question: string;
  evidence_hint: string | null;
  weight: number;
  depth: string;
  solution_types: string[] | null;
  origin: string;
  active: boolean;
};
type Mapping = { control_id: string; requirement_id: string };

export default async function BibliotecaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role, userId } = await requireStaff();

  const [{ data: fw }, { data: rq }, { data: ct }, { data: mp }, { data: org }] = await Promise.all([
    supabase.from("frameworks").select("*").eq("active", true).order("code"),
    supabase.from("framework_requirements").select("id, framework_id, ref, short_title"),
    supabase.from("controls").select("*").order("code"),
    supabase.from("control_mappings").select("control_id, requirement_id"),
    supabase.from("org_settings").select("sector, change_reason, updated_at, sla_critico, sla_alto, sla_medio, sla_baixo, mandatory_none_at, mandatory_none_note").maybeSingle(),
  ]);
  // Mandatory controls (migration 031). Missing table = older database: section shows empty.
  const { data: mc } = await supabase.from("mandatory_controls").select("*, controls(code, title)").order("proposed_at", { ascending: false });
  const { data: gp } = await supabase.rpc("mandatory_gaps");
  const mandatory = (mc ?? []) as MandatoryRow[];
  const gaps = (gp ?? []) as MandatoryGap[];
  const sector = (org?.sector as string | undefined) ?? "geral";
  const sectorFw = sector === "geral" ? [] : ((fw ?? []) as Framework[]).filter((f) => (f.sectors ?? []).includes(sector));
  const fmtDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR");
  const frameworks = (fw ?? []) as Framework[];
  const reqs = (rq ?? []) as Requirement[];
  const mappings = (mp ?? []) as Mapping[];
  const reqById = new Map(reqs.map((r) => [r.id, r]));
  const fwById = new Map(frameworks.map((f) => [f.id, f]));

  const selected = frameworks.find((f) => f.code === sp.fw);
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 100);
  const controls = ((ct ?? []) as Control[])
    .map((c) => ({
      ...c,
      reqs: mappings
        .filter((m) => m.control_id === c.id)
        .map((m) => reqById.get(m.requirement_id))
        .filter((r): r is Requirement => !!r),
    }))
    .filter((c) => !selected || c.reqs.some((r) => r.framework_id === selected.id))
    .filter((c) => !q || `${c.code} ${c.title} ${c.question}`.toLowerCase().includes(q))
    .filter((c) => !sp.dominio || c.domain === sp.dominio);

  const domains = Object.keys(DOMAIN).filter((d) => controls.some((c) => c.domain === d));

  return (
    <AppShell active="/painel/biblioteca" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Biblioteca de controles" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Biblioteca de controles</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Cada controle tem texto próprio e é mapeado para vários frameworks ao mesmo tempo. Uma resposta do fornecedor
              vale para todos os frameworks mapeados.
            </p>
          </div>
          <Link href="/painel/questionarios" className="text-sm font-medium text-primary hover:underline">
            Montar questionário →
          </Link>
        </div>

        <ReadOnlyNotice role={role} />
        {sp.sec !== "obrigatorios" && <FlashMessage erro={sp.erro} ok={sp.ok} />}

        <Card id="setor" className="grid gap-4 p-5 lg:grid-cols-[1fr_22rem]">
          <div>
            <h2 className="font-semibold">Setor da sua empresa: {SECTORS[sector as keyof typeof SECTORS] ?? sector}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              O setor liga um pacote de normas, que o questionário já sugere marcado. As marcações do fornecedor (ex.: dados de
              cartão, rede de operação) puxam o restante.
            </p>
            <p className="mt-2 text-sm">
              {sectorFw.length ? (
                <>Pacote ativo: {sectorFw.map((f) => f.name).join(" · ")}</>
              ) : (
                <span className="text-muted-foreground">Sem pacote setorial: o questionário sugere só pelas marcações do fornecedor.</span>
              )}
            </p>
            {org?.change_reason && (
              <p className="mt-1 text-xs text-muted-foreground">
                Última troca em {fmtDate(String(org.updated_at))}: {org.change_reason}
              </p>
            )}
          </div>
          {role === "admin" ? (
            <form action={setOrgSector} className="space-y-2">
              <Label htmlFor="sector">Trocar setor</Label>
              <Select id="sector" name="sector" defaultValue={sector}>
                {Object.entries(SECTORS).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
              <Label htmlFor="reason">Motivo (vai para a auditoria)</Label>
              <Input id="reason" name="reason" required minLength={10} maxLength={500} placeholder="Ex.: empresa fictícia passou a ser do setor de energia" />
              <Button type="submit" variant="outline" className="w-full">Salvar setor</Button>
            </form>
          ) : (
            <p className="self-center text-xs text-muted-foreground">Só o administrador troca o setor.</p>
          )}
        </Card>

        <Card id="sla" className="grid scroll-mt-6 gap-4 p-5 lg:grid-cols-[1fr_22rem]">
          <div>
            <h2 className="font-semibold">SLA de correção dos achados</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Prazo, em dias, para corrigir um achado de cada severidade. O banco calcula o prazo na criação do achado; mudar o SLA
              vale para achados novos. Toda mudança fica na trilha de auditoria.
            </p>
            <p className="mt-2 text-sm">
              Crítico {org?.sla_critico ?? 15} · Alto {org?.sla_alto ?? 30} · Moderado {org?.sla_medio ?? 90} · Baixo {org?.sla_baixo ?? 180} dias
            </p>
          </div>
          {role === "admin" ? (
            <form action={setOrgSla} className="grid grid-cols-2 gap-2">
              {([
                ["sla_critico", "Crítico", org?.sla_critico ?? 15],
                ["sla_alto", "Alto", org?.sla_alto ?? 30],
                ["sla_medio", "Moderado", org?.sla_medio ?? 90],
                ["sla_baixo", "Baixo", org?.sla_baixo ?? 180],
              ] as const).map(([k, l, v]) => (
                <div key={k} className="space-y-1">
                  <Label htmlFor={k} className="text-xs">{l} (dias)</Label>
                  <Input id={k} name={k} type="number" min={1} max={365} required defaultValue={v} />
                </div>
              ))}
              <Button type="submit" variant="outline" className="col-span-2">Salvar SLA</Button>
            </form>
          ) : (
            <p className="self-center text-xs text-muted-foreground">Só o administrador muda o SLA.</p>
          )}
        </Card>

        <MandatoryControls
          rows={mandatory}
          gaps={gaps}
          role={role}
          userId={userId}
          noneAt={(org?.mandatory_none_at as string | null | undefined) ?? null}
          noneNote={(org?.mandatory_none_note as string | null | undefined) ?? null}
          flash={sp.sec === "obrigatorios" ? { erro: sp.erro, ok: sp.ok } : undefined}
          controlCodes={((ct ?? []) as Control[]).filter((c) => c.active).map((c) => ({ code: c.code, title: c.title }))}
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {frameworks.map((f) => {
            const total = reqs.filter((r) => r.framework_id === f.id).length;
            const active = selected?.id === f.id;
            return (
              <Link
                key={f.id}
                href={active ? "/painel/biblioteca#controles" : `/painel/biblioteca?fw=${f.code}#controles`}
                aria-current={active ? "true" : undefined}
                className={cn("rounded-xl border bg-card p-4 transition-colors hover:border-primary", active && "border-primary ring-1 ring-primary")}
              >
                <p className="text-sm font-semibold">{f.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[f.version, FRAMEWORK_KIND[f.kind], f.jurisdiction].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-2 text-xs">
                  <span className="font-medium tabular-nums">{total}</span> requisitos mapeados
                  {f.licensed && <span className="text-muted-foreground"> · só IDs (texto protegido)</span>}
                </p>
                <p className={cn("mt-1 text-xs", f.mapping_verified ? "text-primary" : "text-muted-foreground")}>
                  {f.mapping_verified ? "IDs conferidos na fonte oficial" : "Crosswalk do autor, sujeito a revisão"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {f.checked_on ? `Vigência conferida em ${fmtDate(f.checked_on)}` : "Vigência ainda não conferida"}
                </p>
                {(f.sectors?.length || f.vendor_flags?.length) ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Ativa por:{" "}
                    {[
                      ...(f.sectors ?? []).map((x) => `setor ${SECTORS[x as keyof typeof SECTORS]?.split(" (")[0].toLowerCase() ?? x}`),
                      ...(f.vendor_flags ?? []).map((x) => REG_FLAG_SHORT[x] ?? x),
                    ].join(", ")}
                  </p>
                ) : null}
              </Link>
            );
          })}
        </div>

        <form action="/painel/biblioteca#controles" className="flex flex-wrap items-end gap-3" role="search">
          {selected && <input type="hidden" name="fw" value={selected.code} />}
          <div className="min-w-48 flex-1">
            <label htmlFor="q" className="sr-only">Buscar controle</label>
            <Input id="q" name="q" placeholder="Buscar por código, título ou pergunta" defaultValue={sp.q ?? ""} />
          </div>
          <div>
            <label htmlFor="dominio" className="sr-only">Domínio</label>
            <Select id="dominio" name="dominio" defaultValue={sp.dominio ?? ""}>
              <option value="">Todos os domínios</option>
              {Object.entries(DOMAIN).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          </div>
          <Button type="submit" variant="outline">Filtrar</Button>
        </form>

        {/* Anchor target: clicking a framework card filters the list below and jumps here,
            so the result is visible instead of the page reloading at the top. */}
        <div id="controles" className="scroll-mt-20">
          {selected ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary bg-primary/5 px-3 py-2 text-sm">
              <span>
                <span className="font-medium">{controls.length} controle(s)</span> mapeados para{" "}
                <span className="font-medium">{selected.name}</span>
                {selected.version && ` ${selected.version}`}. Os IDs dele aparecem destacados em cada controle.
              </span>
              <Link href="/painel/biblioteca#controles" className="font-medium text-primary hover:underline">
                Limpar filtro
              </Link>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {controls.length} controle(s). Clique num framework acima para ver só os controles dele.
            </p>
          )}
        </div>

        {domains.map((d) => (
          <section key={d} aria-labelledby={`d-${d}`} className="space-y-3">
            <h2 id={`d-${d}`} className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{DOMAIN[d]}</h2>
            <div className="grid gap-3 lg:grid-cols-2">
              {controls
                .filter((c) => c.domain === d)
                .map((c) => (
                  <Card key={c.id} className={cn("space-y-3 p-4", !c.active && "opacity-60")}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-muted-foreground">{c.code}</p>
                        <p className="font-medium">{c.title}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge variant="outline" className="whitespace-nowrap">Peso {c.weight}</Badge>
                        {c.origin === "customizado" && <Badge>Próprio</Badge>}
                      </div>
                    </div>
                    <p className="text-sm">{c.question}</p>
                    {c.evidence_hint && <p className="text-xs text-muted-foreground">Evidência: {c.evidence_hint}</p>}
                    <p className="text-xs text-muted-foreground">
                      {DEPTH[c.depth]}
                      {c.solution_types && ` · ${c.solution_types.map((s) => SOLUTION_TYPES[s as keyof typeof SOLUTION_TYPES] ?? s).join(", ")}`}
                    </p>
                    <ul className="flex flex-wrap gap-1.5" aria-label="Requisitos mapeados">
                      {c.reqs
                        .sort((a, b) => (fwById.get(a.framework_id)?.code ?? "").localeCompare(fwById.get(b.framework_id)?.code ?? ""))
                        .map((r) => (
                          <li
                            key={r.id}
                            title={r.short_title}
                            className={cn(
                              "rounded-md border px-1.5 py-0.5 font-mono text-[11px]",
                              selected?.id === r.framework_id ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground",
                            )}
                          >
                            {fwById.get(r.framework_id)?.code} {r.ref}
                          </li>
                        ))}
                    </ul>
                  </Card>
                ))}
            </div>
          </section>
        ))}

        {controls.length === 0 && (
          <Card className="p-10 text-center text-sm text-muted-foreground">
            Nenhum controle. Rode a carga da biblioteca (supabase/library/biblioteca.sql) ou mude o filtro.
          </Card>
        )}

        <p className="text-xs text-muted-foreground">
          Textos de controle próprios. ISO/IEC, SOC 2 (AICPA), CIS, CSA e PCI DSS aparecem só pelo ID de referência e por um título curto
          nosso; o texto das normas não é reproduzido. O crosswalk foi elaborado pelo autor do projeto: onde indicado, os IDs
          foram conferidos na fonte oficial; nos demais, use como referência e valide antes de uma auditoria.
        </p>
      </div>
    </AppShell>
  );
}
