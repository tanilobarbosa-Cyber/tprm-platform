import { ReadOnlyNotice } from "@/components/app/read-only-notice";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { Label } from "@/components/ui/label";
import { requireStaff } from "@/lib/vendors/session";
import { DOMAIN, FRAMEWORK_KIND, REG_FLAG_SHORT, ROLE_LABEL, SECTORS } from "@/lib/vendors/labels";
import { setOrgSector } from "./actions";
import { MandatoryControls, type MandatoryGap, type MandatoryRow } from "@/components/library/mandatory-controls";
import { PrazosCorrecao } from "@/components/library/prazos";
import { Abas } from "@/components/ui/abas";
import { LIB_SITUACAO, libFiltrar, libFiltro, libHref, libNormasLigadas, libPagina, normaCurta, ordenarNormas, type LibControle } from "@/lib/biblioteca/lista";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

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
  const fmtDate = (d: string) => dia(d.slice(0, 10));
  const frameworks = (fw ?? []) as Framework[];
  const reqs = (rq ?? []) as Requirement[];
  const mappings = (mp ?? []) as Mapping[];
  const reqById = new Map(reqs.map((r) => [r.id, r]));

  const ordemNormas = ordenarNormas(frameworks.map((x) => x.code));
  const f = libFiltro(sp, Object.keys(DOMAIN), ordemNormas);
  const todos: LibControle[] = ((ct ?? []) as Control[]).map((c) => {
    const ids = new Set(mappings.filter((m) => m.control_id === c.id).map((m) => reqById.get(m.requirement_id)?.framework_id));
    return { ...c, normas: frameworks.filter((x) => ids.has(x.id)).map((x) => x.code) };
  });
  const filtrados = libFiltrar(todos, f);
  const pg = libPagina(filtrados, f.pagina);
  const ativos = todos.filter((c) => c.active).length;
  const vigentes = mandatory.filter((m) => m.status === "aprovado").length;
  const canPropose = role === "analyst" || role === "ciso";
  const sla = {
    critico: Number(org?.sla_critico ?? 15),
    alto: Number(org?.sla_alto ?? 30),
    medio: Number(org?.sla_medio ?? 90),
    baixo: Number(org?.sla_baixo ?? 180),
  };
  const filtrando = !!(f.q || f.assunto || f.norma || f.situacao !== "ativo");

  const painelControles = (
    <div className="space-y-4">
      <form action="/painel/biblioteca" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end" role="search" aria-label="Filtrar controles">
        <div className="space-y-1">
          <Label htmlFor="q">Buscar</Label>
          <Input id="q" name="q" maxLength={60} placeholder="Código, título ou pergunta" defaultValue={f.q} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="assunto">Assunto</Label>
          <Select id="assunto" name="assunto" defaultValue={f.assunto}>
            <option value="">Todos</option>
            {Object.entries(DOMAIN).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="norma">Norma</Label>
          <Select id="norma" name="norma" defaultValue={f.norma}>
            <option value="">Todas</option>
            {ordemNormas.map((code) => (
              <option key={code} value={code}>{normaCurta(code)}</option>
            ))}
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="situacao">Situação</Label>
          <Select id="situacao" name="situacao" defaultValue={f.situacao}>
            {Object.entries(LIB_SITUACAO).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </Select>
        </div>
        <div className="flex gap-2">
          <Button type="submit">Filtrar</Button>
          {filtrando && (
            <Link href="/painel/biblioteca" className={buttonVariants({ variant: "outline" })}>Limpar</Link>
          )}
        </div>
      </form>

      <Card className="p-5">
        {pg.total === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {todos.length === 0
              ? "A biblioteca ainda não foi carregada."
              : "Nenhum controle com esses filtros. Tente outro assunto ou norma, ou clique em Limpar."}
          </p>
        ) : (
          <>
            <div className="rola-x relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Controles da biblioteca, página {pg.atual} de {pg.paginas}</caption>
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Controle</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Assunto</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Peso</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Normas ligadas</th>
                    <th scope="col" className="py-2 font-medium"><span className="sr-only">Ação</span></th>
                  </tr>
                </thead>
                <tbody>
                  {pg.itens.map((c) => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="py-3 pr-3">
                        <p className="font-medium">{c.title}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {c.code}
                          {!c.active && <span className="ml-2 font-sans">· inativo</span>}
                        </p>
                      </td>
                      <td className="py-3 pr-3">{DOMAIN[c.domain] ?? c.domain}</td>
                      <td className="py-3 pr-3 tabular-nums">{c.weight}</td>
                      <td className="py-3 pr-3">{libNormasLigadas(c.normas, ordemNormas)}</td>
                      <td className="py-3 text-right">
                        <Link href={`/painel/biblioteca/${c.code}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                          Abrir<span className="sr-only"> {c.title}</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <nav aria-label="Páginas da lista" className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {pg.de} a {pg.ate} de {pg.total}
              </p>
              <div className="flex gap-2">
                {pg.atual > 1 ? (
                  <Link href={libHref({ ...f, aba: "controles", pagina: pg.atual - 1 })} className={buttonVariants({ variant: "outline" })}>Anterior</Link>
                ) : (
                  <span aria-disabled="true" className={cn(buttonVariants({ variant: "outline" }), "pointer-events-none opacity-50")}>Anterior</span>
                )}
                {pg.atual < pg.paginas ? (
                  <Link href={libHref({ ...f, aba: "controles", pagina: pg.atual + 1 })} className={buttonVariants({ variant: "outline" })}>Próxima</Link>
                ) : (
                  <span aria-disabled="true" className={cn(buttonVariants({ variant: "outline" }), "pointer-events-none opacity-50")}>Próxima</span>
                )}
              </div>
            </nav>
          </>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">
        Textos de controle próprios. ISO/IEC, SOC 2 (AICPA), CIS, CSA e PCI DSS aparecem só pelo número do requisito e por um título curto
        nosso; o texto das normas não é reproduzido. Para montar um questionário com estes controles, use{" "}
        <Link href="/painel/questionarios" className="font-medium text-primary underline underline-offset-2">Questionários</Link>.
      </p>
    </div>
  );

  const painelSetor = (
    <div className="space-y-4">
      <Card id="setor" className="grid scroll-mt-20 gap-4 p-5 lg:grid-cols-[1fr_22rem]">
        <div>
          <h2 className="font-semibold">Setor da sua empresa: {SECTORS[sector as keyof typeof SECTORS] ?? sector}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            O setor liga um pacote de normas, que o questionário já sugere marcado. As marcações do fornecedor (ex.: dados de
            cartão, rede de operação) puxam o restante.
          </p>
          <p className="mt-2 text-sm">
            {sectorFw.length ? (
              <>Pacote ativo: {sectorFw.map((x) => x.name).join(" · ")}</>
            ) : (
              <span className="text-muted-foreground">Sem pacote do setor: o questionário sugere só pelas marcações do fornecedor.</span>
            )}
          </p>
          {org?.change_reason && (
            <p className="mt-1 text-xs text-muted-foreground">
              Última troca em {fmtDate(String(org.updated_at))}: {org.change_reason}
            </p>
          )}
        </div>
        {role === "admin" ? (
          <ActionForm action={setOrgSector} className="space-y-2">
            <Label htmlFor="sector">Trocar setor</Label>
            <Select id="sector" name="sector" defaultValue={sector}>
              {Object.entries(SECTORS).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
            <Label htmlFor="reason">Motivo (vai para a trilha de auditoria)</Label>
            <Input id="reason" name="reason" required minLength={10} maxLength={500} placeholder="Ex.: empresa fictícia passou a ser do setor de energia" />
            <Button type="submit" variant="outline" className="w-full">Salvar setor</Button>
          </ActionForm>
        ) : (
          <p className="self-center text-xs text-muted-foreground">Só o administrador troca o setor.</p>
        )}
      </Card>
      <section aria-labelledby="normas-titulo" className="space-y-3">
        <h2 id="normas-titulo" className="font-semibold">Normas da biblioteca</h2>
        <p className="text-sm text-muted-foreground">Clique numa norma para ver os controles ligados a ela.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {frameworks.map((x) => {
            const total = reqs.filter((r) => r.framework_id === x.id).length;
            return (
              <Link
                key={x.id}
                href={libHref({ norma: x.code })}
                className="rounded-xl border bg-card p-4 transition-colors hover:border-primary"
              >
                <p className="text-sm font-semibold">{x.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[x.version, FRAMEWORK_KIND[x.kind], x.jurisdiction].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-2 text-xs">
                  <span className="font-medium tabular-nums">{total}</span> requisitos ligados
                  {x.licensed && <span className="text-muted-foreground"> · só o número (texto protegido)</span>}
                </p>
                <p className={cn("mt-1 text-xs", x.mapping_verified ? "text-primary" : "text-muted-foreground")}>
                  {x.mapping_verified ? "Números conferidos na fonte oficial" : "Ligação feita pelo autor, a conferir antes de auditoria"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {x.checked_on ? `Vigência conferida em ${fmtDate(x.checked_on)}` : "Vigência ainda não conferida"}
                </p>
                {(x.sectors?.length || x.vendor_flags?.length) ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Ativa por:{" "}
                    {[
                      ...(x.sectors ?? []).map((y) => `setor ${SECTORS[y as keyof typeof SECTORS]?.split(" (")[0].toLowerCase() ?? y}`),
                      ...(x.vendor_flags ?? []).map((y) => REG_FLAG_SHORT[y] ?? y),
                    ].join(", ")}
                  </p>
                ) : null}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );

  return (
    <AppShell active="/painel/biblioteca" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Biblioteca de controles" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Biblioteca de controles</h1>
            <p className="mt-1 text-sm text-muted-foreground">Cada controle vale para várias normas ao mesmo tempo.</p>
          </div>
          {f.aba === "obrigatorios" && canPropose ? (
            <a href="#propor" className={buttonVariants()}>Propor obrigatório</a>
          ) : (
            <Link href="/painel/questionarios" className={buttonVariants({ variant: "outline" })}>Montar questionário</Link>
          )}
        </div>

        <ReadOnlyNotice role={role} />
        {!sp.sec && <FlashMessage ok={sp.ok} />}

        <Abas
          label="Partes da biblioteca"
          inicial={f.aba}
          abas={[
            { id: "controles", label: "Controles", count: ativos },
            { id: "obrigatorios", label: "Obrigatórios da empresa", count: vigentes },
            { id: "prazos", label: "Prazos de correção" },
            { id: "setor", label: "Setor da empresa" },
          ]}
          ancoras={{ controles: "controles", sla: "prazos", setor: "setor", obrigatorios: "obrigatorios" }}
          paineis={{
            controles: <div id="controles">{painelControles}</div>,
            obrigatorios: (
              <MandatoryControls
                rows={mandatory}
                gaps={gaps}
                role={role}
                userId={userId}
                noneAt={(org?.mandatory_none_at as string | null | undefined) ?? null}
                noneNote={(org?.mandatory_none_note as string | null | undefined) ?? null}
                flash={sp.sec === "obrigatorios" ? { ok: sp.ok } : undefined}
                controlCodes={((ct ?? []) as Control[]).filter((c) => c.active).map((c) => ({ code: c.code, title: c.title }))}
                sla={sla}
              />
            ),
            prazos: <PrazosCorrecao sla={sla} />,
            setor: painelSetor,
          }}
        />
      </div>
    </AppShell>
  );
}
