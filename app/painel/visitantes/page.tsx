import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LogoutButton } from "../LogoutButton";
import { inviteVisitor, setVisitorAccess } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Visitantes" };

type Visitor = {
  email: string;
  display_name: string;
  status: "ativo" | "encerrado" | "convite_aberto" | "convite_vencido";
  access_expires_at: string | null;
  last_access: string | null;
  invited_at: string;
};

const STATUS: Record<Visitor["status"], string> = {
  ativo: "Ativo",
  encerrado: "Encerrado",
  convite_aberto: "Convite enviado",
  convite_vencido: "Convite vencido",
};

const fmt = (d: string | null) =>
  d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }) : "—";

export default async function VisitorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const admin = role === "admin";
  const { data } = admin ? await supabase.rpc("list_visitors") : { data: [] };
  const visitors = (data ?? []) as Visitor[];

  return (
    <AppShell active="/painel/visitantes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Visitantes da demo" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Visitantes da demo</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Convide quem pode ver a demo (só leitura, dados sintéticos). A pessoa entra em <strong>/visitante/entrar</strong>{" "}
            com um código enviado ao e-mail e configura o MFA. O convite vale 7 dias; o acesso, até 30 dias. Tudo fica na
            trilha de auditoria.
          </p>
        </div>

        <FlashMessage erro={sp.erro} ok={sp.ok} />

        {!admin ? (
          <Card className="p-5 text-sm text-muted-foreground">Somente o admin gerencia visitantes.</Card>
        ) : (
          <>
            <Card className="p-5">
              <h2 className="mb-3 font-semibold">Convidar</h2>
              <form action={inviteVisitor} className="grid gap-4 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end">
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input id="email" name="email" type="email" required maxLength={200} placeholder="pessoa@empresa.com" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="name">Nome na demo</Label>
                  <Input id="name" name="name" required minLength={2} maxLength={60} placeholder="Só o primeiro nome" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="days">Dias de acesso</Label>
                  <Input id="days" name="days" type="number" min={1} max={30} defaultValue={14} required />
                </div>
                <Button type="submit">Convidar</Button>
              </form>
              <p className="mt-3 text-xs text-muted-foreground">
                Depois de convidar, mande você mesmo o endereço da demo para a pessoa. A plataforma não envia convite por
                e-mail.
              </p>
            </Card>

            <Card className="overflow-x-auto p-5">
              <h2 className="mb-3 font-semibold">Convites e acessos</h2>
              {visitors.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum visitante ainda.</p>
              ) : (
                <table className="w-full text-sm">
                  <caption className="sr-only">Visitantes da demo</caption>
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Pessoa</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Status</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Acesso até</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Último acesso</th>
                      <th scope="col" className="py-2 font-medium">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visitors.map((v) => (
                      <tr key={`${v.email}-${v.invited_at}`} className="border-b last:border-0">
                        <td className="py-2.5 pr-3">
                          <span className="block font-medium">{v.display_name}</span>
                          <span className="block text-xs text-muted-foreground">{v.email}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={v.status === "ativo" ? "success" : v.status === "convite_aberto" ? "default" : "outline"}>{STATUS[v.status]}</Badge>
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">{fmt(v.access_expires_at)}</td>
                        <td className="py-2.5 pr-3 tabular-nums">{fmt(v.last_access)}</td>
                        <td className="py-2.5">
                          {v.status === "ativo" || v.status === "encerrado" ? (
                            <div className="flex flex-wrap gap-2">
                              <form action={setVisitorAccess.bind(null, v.email)} className="flex items-center gap-2">
                                <Label htmlFor={`d-${v.email}`} className="sr-only">Dias</Label>
                                <Input id={`d-${v.email}`} name="days" type="number" min={1} max={30} defaultValue={14} className="w-20" />
                                <Button type="submit" variant="outline" size="sm">Renovar</Button>
                              </form>
                              {v.status === "ativo" && (
                                <form action={setVisitorAccess.bind(null, v.email)}>
                                  <input type="hidden" name="end" value="on" />
                                  <Button type="submit" variant="outline" size="sm" className="text-destructive">Encerrar agora</Button>
                                </form>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">aguardando primeiro acesso</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
