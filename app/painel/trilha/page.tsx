import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { canReadAuditLog } from "@/lib/rbac";
import {
  TRAIL_ENTITY,
  TRAIL_PAGE_SIZE,
  TRAIL_PERIOD,
  TRAIL_SUBJECT,
  parseTrailFilters,
  readableChanges,
  trailChanges,
  trailHref,
  trailLink,
  trailPeriod,
  trailPhrase,
  trailActor,
  trailRecord,
  trailValue,
  trailVendorId,
} from "@/lib/audit/trail";
import { contactNames, trailQuery, trailRow, vendorNames, type TrailRow } from "@/lib/audit/trail-load";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";
import { plural } from "@/lib/plural";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Trilha de auditoria" };

type Member = { user_id: string; display_name: string; role: string };

const TZ = "America/Sao_Paulo";
const curto = (d: string) =>
  new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ });
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const completo = (d: string) =>
  new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: TZ });

/**
 * Trilha de auditoria (U19, migração 064; UX-12, página 36 do desenho). Só leitura, para admin e
 * auditor (RLS com MFA). Cada linha vira uma frase com o nome do registro; o painel ao lado mostra
 * o antes e depois em português e, à parte, os dados técnicos. O CSV usa os mesmos filtros e fica
 * registrado na própria trilha (migração 080).
 */
export default async function TrailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const allowed = canReadAuditLog(role);
  const f = parseTrailFilters(sp);
  const periodo = trailPeriod(f);

  let rows: TrailRow[] = [];
  let total = 0;
  let members: Member[] = [];
  let failed = false;
  let sel: TrailRow | null = null;
  let vendors = new Map<string, string>();
  let contacts = new Map<string, string>();
  if (allowed) {
    const start = (f.page - 1) * TRAIL_PAGE_SIZE;
    const [{ data, count, error }, { data: m }, s] = await Promise.all([
      trailQuery(supabase, f, { from: start, to: start + TRAIL_PAGE_SIZE - 1, count: true }),
      supabase.rpc("list_members"),
      f.view ? trailRow(supabase, f.view) : Promise.resolve(null),
    ]);
    if (error) {
      console.error("[trilha] audit_log", error.message);
      failed = true;
    }
    rows = (data ?? []) as TrailRow[];
    total = count ?? 0;
    sel = s;
    members = ((m ?? []) as Member[]).sort((a, b) => a.display_name.localeCompare(b.display_name));
    const vistas = [...rows, ...(sel ? [sel] : [])];
    const equipe = new Set(members.map((m) => m.user_id));
    [vendors, contacts] = await Promise.all([
      vendorNames(supabase, vistas.map((r) => trailVendorId(r)).filter((x): x is string => !!x)),
      contactNames(supabase, vistas.map((r) => r.actor_id).filter((x): x is string => !!x && !equipe.has(x))),
    ]);
  }
  const pages = Math.max(1, Math.ceil(total / TRAIL_PAGE_SIZE));
  const team = new Map(members.map((m) => [m.user_id, m.display_name]));
  const quem = (r: TrailRow) => trailActor(r, team, contacts);
  const registro = (r: TrailRow) => trailRecord(r, vendors.get(trailVendorId(r) ?? ""));
  const csvHref = `/painel/trilha/csv${trailHref({ ...f, view: undefined }, 1)}`;

  return (
    <AppShell active="/painel/trilha" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Trilha de auditoria" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Trilha de auditoria</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Quem fez o quê e quando. Nada aqui pode ser alterado ou apagado. Ação feita direto no banco, fora da tela, aparece
              como rotina automática (risco aceito RA-03).
            </p>
          </div>
          {allowed && (
            <a href={csvHref} className={buttonVariants({ variant: "outline" })}>
              Exportar CSV
            </a>
          )}
        </div>

        {!allowed ? (
          <Card className="p-5 text-sm text-muted-foreground">A trilha de auditoria é visível apenas para administradores e auditores.</Card>
        ) : (
          <>
            <form method="get" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1.2fr_1.2fr_1.2fr] lg:items-end">
              {f.record && <input type="hidden" name="registro" value={f.record} />}
              {f.entity && <input type="hidden" name="entidade" value={f.entity} />}
              <div className="space-y-2">
                <Label htmlFor="busca">Buscar</Label>
                <Input id="busca" name="busca" type="search" defaultValue={f.search ?? ""} placeholder="Nome do fornecedor, risco ou decisão" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="assunto">Assunto</Label>
                <Select id="assunto" name="assunto" defaultValue={f.subject ?? ""}>
                  <option value="">Tudo</option>
                  {Object.entries(TRAIL_SUBJECT).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="quem">Quem</Label>
                <Select id="quem" name="quem" defaultValue={f.actor ?? ""}>
                  <option value="">Todos</option>
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.display_name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="periodo">Período</Label>
                <Select id="periodo" name="periodo" defaultValue={periodo === "datas" ? "" : periodo}>
                  {periodo === "datas" && <option value="">Datas escolhidas</option>}
                  {Object.entries(TRAIL_PERIOD).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>
              <details className="sm:col-span-2 lg:col-span-4" open={periodo === "datas"}>
                <summary className="cursor-pointer text-sm text-muted-foreground">Escolher datas</summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:max-w-md">
                  <div className="space-y-2">
                    <Label htmlFor="de">De</Label>
                    <Input id="de" name="de" type="date" defaultValue={f.from ?? ""} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ate">Até</Label>
                    <Input id="ate" name="ate" type="date" defaultValue={f.to ?? ""} />
                  </div>
                </div>
              </details>
              <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
                <Button type="submit">Filtrar</Button>
                <Link href="/painel/trilha" className={buttonVariants({ variant: "outline" })}>
                  Limpar
                </Link>
                {(f.record || f.entity) && (
                  <p className="self-center text-sm text-muted-foreground">
                    Só {f.record ? "um registro" : (TRAIL_ENTITY[f.entity!] ?? f.entity)?.toLowerCase()}.{" "}
                    <Link href="/painel/trilha" className="underline underline-offset-4">
                      Ver a trilha inteira
                    </Link>
                  </p>
                )}
              </div>
            </form>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
              {sel && (
                <Card id="detalhe" className="space-y-4 self-start p-5 lg:sticky lg:top-24 lg:order-2" aria-labelledby="detalhe-titulo">
                  <div>
                    <h2 id="detalhe-titulo" className="text-lg font-semibold">
                      {trailPhrase(sel)}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {registro(sel)}, {completo(sel.at)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {quem(sel).nome} ({quem(sel).papel})
                    </p>
                  </div>
                  {(() => {
                    const ch = trailChanges(sel.action, sel.before, sel.after);
                    const legivel = readableChanges(ch);
                    const link = trailLink(sel);
                    return (
                      <>
                        {legivel.length > 0 ? (
                          <dl className="space-y-3 text-sm">
                            {legivel.map((c) => (
                              <div key={c.label}>
                                <dt className="text-muted-foreground">{c.label}</dt>
                                <dd className="font-medium">{maiuscula(sel.action === "UPDATE" ? `${c.before} para ${c.after}` : sel.action === "DELETE" ? c.before : c.after)}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            {ch.length === 0 ? "Sem mudança visível." : "As mudanças estão nos dados técnicos abaixo."}
                          </p>
                        )}
                        <div className="space-y-2 border-t pt-4 text-sm">
                          {link && (
                            <p>
                              <Link href={link.href} className="font-medium text-primary underline underline-offset-4">
                                {link.label}
                              </Link>
                            </p>
                          )}
                          <details>
                            <summary className="cursor-pointer font-medium text-primary underline underline-offset-4">Ver dados técnicos</summary>
                            <p className="mt-2 text-xs text-muted-foreground">
                              Tabela {sel.entity}, registro {sel.entity_id ?? "sem id"}, linha {sel.id} da trilha.
                            </p>
                            {ch.length > 0 && (
                              <dl className="mt-2 space-y-1 text-xs">
                                {ch.map((c) => (
                                  <div key={c.field} className="grid grid-cols-[8rem_1fr] gap-2">
                                    <dt className="font-mono text-muted-foreground">{c.field}</dt>
                                    <dd className="break-all">
                                      {sel.action === "UPDATE" ? (
                                        <>
                                          <span className="text-muted-foreground line-through">{trailValue(c.before)}</span> → {trailValue(c.after)}
                                        </>
                                      ) : (
                                        trailValue(sel.action === "DELETE" ? c.before : c.after)
                                      )}
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                            )}
                          </details>
                          <p>
                            <Link href={`/painel/trilha${trailHref({ ...f, view: undefined }, f.page)}`} className="text-muted-foreground underline underline-offset-4">
                              Fechar
                            </Link>
                          </p>
                        </div>
                      </>
                    );
                  })()}
                </Card>
              )}

              <Card className={cn("rola-x relative overflow-x-auto p-5 lg:order-1", !sel && "lg:col-span-2")}>
                <div className="mb-3 flex items-baseline justify-between gap-4">
                  <h2 className="font-semibold">Registros</h2>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {plural(total, "registro", "registros")} · página {f.page} de {pages}
                  </p>
                </div>
                {failed ? (
                  <p className="text-sm text-destructive">Não foi possível ler a trilha agora. Tente de novo.</p>
                ) : rows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhum registro com esses filtros{periodo === "7" ? " nos últimos 7 dias. Troque o período para ver mais" : ""}.
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <caption className="sr-only">Trilha de auditoria</caption>
                    <thead className="border-b text-left text-muted-foreground">
                      <tr>
                        <th scope="col" className="py-2 pr-3 font-medium">Quando</th>
                        <th scope="col" className="py-2 pr-3 font-medium">Quem</th>
                        <th scope="col" className="py-2 font-medium">O que fez</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const q = quem(r);
                        const aberto = sel?.id === r.id;
                        return (
                          <tr key={r.id} className={cn("border-b align-top last:border-0", aberto && "bg-muted/60")}>
                            <td className="py-3 pr-3 whitespace-nowrap tabular-nums">{curto(r.at)}</td>
                            <td className="py-3 pr-3">
                              <span className="font-medium">{q.nome}</span>
                              <span className="block text-xs text-muted-foreground">{q.papel}</span>
                            </td>
                            <td className="py-3">
                              <Link
                                href={`/painel/trilha${trailHref(f, f.page, r.id)}#detalhe`}
                                aria-current={aberto ? "true" : undefined}
                                className="font-medium underline-offset-4 hover:underline"
                              >
                                {trailPhrase(r)}
                              </Link>
                              <span className="block text-xs text-muted-foreground">{registro(r)}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {pages > 1 && (
                  <nav aria-label="Páginas" className="mt-4 flex justify-between text-sm">
                    <Link
                      href={`/painel/trilha${trailHref(f, f.page - 1)}`}
                      aria-disabled={f.page <= 1}
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }), f.page <= 1 && "pointer-events-none opacity-50")}
                    >
                      Anterior
                    </Link>
                    <Link
                      href={`/painel/trilha${trailHref(f, f.page + 1)}`}
                      aria-disabled={f.page >= pages}
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }), f.page >= pages && "pointer-events-none opacity-50")}
                    >
                      Próxima
                    </Link>
                  </nav>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
