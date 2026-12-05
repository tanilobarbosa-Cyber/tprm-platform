import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/field";
import { requireStaff } from "@/lib/vendors/session";
import { DEPTH, DOMAIN, FRAMEWORK_KIND, ROLE_LABEL, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Biblioteca de controles" };

type Framework = { id: string; code: string; name: string; version: string | null; kind: string; jurisdiction: string | null; licensed: boolean; mapping_verified?: boolean };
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
  const { supabase, name, role } = await requireStaff();

  const [{ data: fw }, { data: rq }, { data: ct }, { data: mp }] = await Promise.all([
    supabase.from("frameworks").select("*").eq("active", true).order("code"),
    supabase.from("framework_requirements").select("id, framework_id, ref, short_title"),
    supabase.from("controls").select("*").order("code"),
    supabase.from("control_mappings").select("control_id, requirement_id"),
  ]);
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

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {frameworks.map((f) => {
            const total = reqs.filter((r) => r.framework_id === f.id).length;
            const active = selected?.id === f.id;
            return (
              <Link
                key={f.id}
                href={active ? "/painel/biblioteca" : `/painel/biblioteca?fw=${f.code}`}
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
              </Link>
            );
          })}
        </div>

        <form className="flex flex-wrap items-end gap-3" role="search">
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

        <p className="text-sm text-muted-foreground">
          {controls.length} controle(s){selected && ` mapeados para ${selected.name}`}.
        </p>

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
          Textos de controle próprios. ISO/IEC, SOC 2 (AICPA) e CIS aparecem só pelo ID de referência e por um título curto
          nosso; o texto das normas não é reproduzido. O crosswalk foi elaborado pelo autor do projeto: onde indicado, os IDs
          foram conferidos na fonte oficial; nos demais, use como referência e valide antes de uma auditoria.
        </p>
      </div>
    </AppShell>
  );
}
