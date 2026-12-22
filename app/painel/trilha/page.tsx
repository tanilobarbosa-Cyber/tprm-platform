import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { canReadAuditLog } from "@/lib/rbac";
import {
  TRAIL_ACTION,
  TRAIL_ENTITY,
  TRAIL_PAGE_SIZE,
  parseTrailFilters,
  trailChanges,
  trailHref,
  trailRange,
  trailValue,
} from "@/lib/audit/trail";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";
import { plural } from "@/lib/plural";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Trilha de auditoria" };

type Row = {
  id: number;
  at: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};
type Member = { user_id: string; display_name: string; role: string };

const fmt = (d: string) =>
  new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo" });

/**
 * Trilha de auditoria (U19, migração 064). Só leitura, para admin e auditor (RLS com MFA).
 * Os filtros vêm da URL e são validados em lib/audit/trail.ts antes de ir para a consulta.
 */
export default async function TrailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const allowed = canReadAuditLog(role);
  const f = parseTrailFilters(sp);

  let rows: Row[] = [];
  let total = 0;
  let members: Member[] = [];
  let failed = false;
  if (allowed) {
    const { gte, lt } = trailRange(f);
    const start = (f.page - 1) * TRAIL_PAGE_SIZE;
    let q = supabase
      .from("audit_log")
      .select("id, at, actor_id, actor_role, action, entity, entity_id, before, after", { count: "exact" })
      .order("at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + TRAIL_PAGE_SIZE - 1);
    if (f.entity) q = q.eq("entity", f.entity);
    if (f.action) q = q.eq("action", f.action);
    if (f.actor) q = q.eq("actor_id", f.actor);
    if (gte) q = q.gte("at", gte);
    if (lt) q = q.lt("at", lt);
    const [{ data, count, error }, { data: m }] = await Promise.all([q, supabase.rpc("list_members")]);
    if (error) {
      console.error("[trilha] audit_log", error.message);
      failed = true;
    }
    rows = (data ?? []) as Row[];
    total = count ?? 0;
    members = ((m ?? []) as Member[]).sort((a, b) => a.display_name.localeCompare(b.display_name));
  }
  const who = new Map(members.map((m) => [m.user_id, m.display_name]));
  const pages = Math.max(1, Math.ceil(total / TRAIL_PAGE_SIZE));

  return (
    <AppShell active="/painel/trilha" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Trilha de auditoria" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Trilha de auditoria</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Toda criação, alteração e exclusão gravada pelo banco, com quem fez, o papel e o antes e depois. Só leitura: a
            trilha não se altera nem se apaga. Ação feita direto no banco, fora da tela, aparece com o papel do banco, sem a pessoa (risco
            aceito RA-03).
          </p>
        </div>

        {!allowed ? (
          <Card className="p-5 text-sm text-muted-foreground">A trilha de auditoria é visível apenas para administradores e auditores.</Card>
        ) : (
          <>
            <Card className="p-5">
              <form method="get" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_2fr_1fr_1fr_auto] lg:items-end">
                <div className="space-y-2">
                  <Label htmlFor="entidade">O quê</Label>
                  <Select id="entidade" name="entidade" defaultValue={f.entity ?? ""}>
                    <option value="">Tudo</option>
                    {Object.entries(TRAIL_ENTITY)
                      .sort((a, b) => a[1].localeCompare(b[1]))
                      .map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acao">Ação</Label>
                  <Select id="acao" name="acao" defaultValue={f.action ?? ""}>
                    <option value="">Todas</option>
                    {Object.entries(TRAIL_ACTION).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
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
                        {m.display_name} ({ROLE_LABEL[m.role] ?? m.role})
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="de">De</Label>
                  <Input id="de" name="de" type="date" defaultValue={f.from ?? ""} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ate">Até</Label>
                  <Input id="ate" name="ate" type="date" defaultValue={f.to ?? ""} />
                </div>
                <div className="flex gap-2">
                  <Button type="submit">Filtrar</Button>
                  <Link href="/painel/trilha" className={buttonVariants({ variant: "outline" })}>
                    Limpar
                  </Link>
                </div>
              </form>
            </Card>

            <Card className="rola-x relative overflow-x-auto p-5">
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <h2 className="font-semibold">Registros</h2>
                <p className="text-sm text-muted-foreground tabular-nums">
                  {plural(total, "registro", "registros")} · página {f.page} de {pages}
                </p>
              </div>
              {failed ? (
                <p className="text-sm text-destructive">Não foi possível ler a trilha agora. Tente de novo.</p>
              ) : rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum registro com esses filtros.</p>
              ) : (
                <table className="w-full text-sm">
                  <caption className="sr-only">Trilha de auditoria</caption>
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Quando</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Quem</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Ação</th>
                      <th scope="col" className="py-2 pr-3 font-medium">O quê</th>
                      <th scope="col" className="py-2 font-medium">O que mudou</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const changes = trailChanges(r.action, r.before, r.after);
                      return (
                        <tr key={r.id} className="border-b align-top last:border-0">
                          <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{fmt(r.at)}</td>
                          <td className="py-2.5 pr-3">
                            {r.actor_id ? (who.get(r.actor_id) ?? "Pessoa fora da equipe") : "Direto no banco (fora da tela) ou rotina automática"}
                            <span className="block text-xs text-muted-foreground">
                              {r.actor_role ? (ROLE_LABEL[r.actor_role] ?? r.actor_role) : "—"}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge variant={r.action === "DELETE" ? "warning" : r.action === "INSERT" ? "success" : "default"}>{TRAIL_ACTION[r.action] ?? r.action}</Badge>
                          </td>
                          <td className="py-2.5 pr-3">
                            {TRAIL_ENTITY[r.entity] ?? r.entity}
                            {r.entity_id && <span className="block font-mono text-xs text-muted-foreground">{r.entity_id.slice(0, 8)}</span>}
                          </td>
                          <td className="py-2.5">
                            {changes.length === 0 ? (
                              <span className="text-muted-foreground">sem mudança visível</span>
                            ) : (
                              <details>
                                <summary className="cursor-pointer">
                                  {plural(changes.length, "campo", "campos")}: {changes.slice(0, 3).map((c) => c.field).join(", ")}
                                  {changes.length > 3 ? "..." : ""}
                                </summary>
                                <dl className="mt-2 space-y-1 text-xs">
                                  {changes.map((c) => (
                                    <div key={c.field} className="grid grid-cols-[10rem_1fr] gap-2">
                                      <dt className="font-mono text-muted-foreground">{c.field}</dt>
                                      <dd className="break-all">
                                        {r.action === "UPDATE" ? (
                                          <>
                                            <span className="text-muted-foreground line-through">{trailValue(c.before)}</span> →{" "}
                                            {trailValue(c.after)}
                                          </>
                                        ) : (
                                          trailValue(r.action === "DELETE" ? c.before : c.after)
                                        )}
                                      </dd>
                                    </div>
                                  ))}
                                </dl>
                              </details>
                            )}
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
          </>
        )}
      </div>
    </AppShell>
  );
}
