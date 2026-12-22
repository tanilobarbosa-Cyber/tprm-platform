import { ReadOnlyNotice } from "@/components/app/read-only-notice";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LogoutButton } from "../LogoutButton";
import { createArea, deactivateMember, setAreaManager, setMemberArea } from "./actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { plural } from "@/lib/plural";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Áreas e pessoas" };

type Area = { id: string; name: string; manager_id: string | null; manager_change_reason: string | null; manager_changed_at: string | null };
type Member = { user_id: string; display_name: string; role: string; area_id: string | null; is_active: boolean };

export default async function AreasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, userId, name, role } = await requireStaff();
  const admin = role === "admin";

  const [{ data: areaData }, { data: memberData }, { data: vendorData }] = await Promise.all([
    supabase.from("business_areas").select("id, name, manager_id, manager_change_reason, manager_changed_at").order("name"),
    supabase.rpc("list_members"),
    supabase.from("vendors").select("area_id, business_owner_id"),
  ]);
  const areas = (areaData ?? []) as Area[];
  const members = (memberData ?? []) as Member[];
  const vendors = (vendorData ?? []) as { area_id: string | null; business_owner_id: string | null }[];
  const owners = members.filter((m) => m.role === "risk_owner" && m.is_active);
  const memberName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name;

  return (
    <AppShell active="/painel/areas" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Áreas e pessoas" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Áreas e pessoas</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            O gestor da área é o dono reserva: assume fornecedores sem dono e herda tudo de quem é desligado. Numa empresa
            real, áreas e gestores viriam do provedor de identidade (SCIM). Aqui o admin mantém, só com dados fictícios.
          </p>
        </div>

        <ReadOnlyNotice role={role} />
        <FlashMessage ok={sp.ok} />

        <Card className="rola-x relative overflow-x-auto p-5">
          <h2 className="mb-3 font-semibold">Áreas</h2>
          <table className="w-full text-sm">
            <caption className="sr-only">Áreas de negócio e gestores</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Área</th>
                <th scope="col" className="py-2 pr-3 font-medium">Gestor (dono reserva)</th>
                <th scope="col" className="py-2 pr-3 font-medium">Fornecedores</th>
                <th scope="col" className="py-2 font-medium">Sem dono</th>
              </tr>
            </thead>
            <tbody>
              {areas.map((a) => {
                const inArea = vendors.filter((v) => v.area_id === a.id);
                const noOwner = inArea.filter((v) => !v.business_owner_id).length;
                return (
                  <tr key={a.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-3 font-medium">{a.name}</td>
                    <td className="py-2.5 pr-3">
                      {admin ? (
                        <ActionForm action={setAreaManager.bind(null, a.id)} className="flex gap-2">
                          <label htmlFor={`m-${a.id}`} className="sr-only">Gestor de {a.name}</label>
                          <Select id={`m-${a.id}`} name="manager_id" defaultValue={a.manager_id ?? ""} className="h-8 py-0 text-sm">
                            <option value="">Sem gestor</option>
                            {owners.map((m) => (
                              <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                            ))}
                          </Select>
                          <Input name="reason" required minLength={10} maxLength={500} placeholder="Motivo (2 palavras ou mais)" aria-label={`Motivo da troca de gestor de ${a.name}`} className="h-8 w-44 text-sm" />
                          <Button type="submit" size="sm" variant="outline">Salvar</Button>
                        </ActionForm>
                      ) : (
                        memberName(a.manager_id) ?? <span className="text-destructive">Sem gestor</span>
                      )}
                      {a.manager_changed_at && a.manager_change_reason && (
                        <span className="mt-1 block max-w-80 text-xs text-muted-foreground">
                          {dia(a.manager_changed_at)}: {a.manager_change_reason}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{inArea.length}</td>
                    <td className="py-2.5 tabular-nums">
                      {noOwner > 0 ? <span className="font-medium text-destructive">{noOwner}</span> : "0"}
                    </td>
                  </tr>
                );
              })}
              {areas.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-muted-foreground">Nenhuma área ainda. Crie a primeira logo abaixo.</td>
                </tr>
              )}
            </tbody>
          </table>
          {admin && (
            <ActionForm action={createArea} className="mt-4 flex flex-wrap items-end gap-3 border-t pt-4">
              <div className="space-y-1.5">
                <Label htmlFor="area-name">Nova área</Label>
                <Input id="area-name" name="name" required minLength={2} maxLength={100} placeholder="Ex.: Logística" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="area-manager">Gestor</Label>
                <Select id="area-manager" name="manager_id" defaultValue="">
                  <option value="">Definir depois</option>
                  {owners.map((m) => (
                    <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                  ))}
                </Select>
              </div>
              <Button type="submit">Criar área</Button>
            </ActionForm>
          )}
        </Card>

        <Card className="rola-x relative overflow-x-auto p-5">
          <h2 className="font-semibold">Pessoas</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Papéis são definidos pelo dono da plataforma, fora da tela (nunca por aqui). Desativar uma pessoa tira o acesso na hora e transfere os
            fornecedores e riscos abertos dela para o gestor da área, com alerta para confirmação. O dono de risco vê os
            fornecedores da área em que está lotado e das áreas que gere; trocar a área ou o gestor muda o acesso na hora.
          </p>
          <table className="mt-3 w-full text-sm">
            <caption className="sr-only">Pessoas, papéis e áreas</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Pessoa</th>
                <th scope="col" className="py-2 pr-3 font-medium">Papel</th>
                <th scope="col" className="py-2 pr-3 font-medium">Área</th>
                <th scope="col" className="py-2 pr-3 font-medium">Dono de</th>
                {admin && <th scope="col" className="py-2 font-medium">Desligamento</th>}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const owns = vendors.filter((v) => v.business_owner_id === m.user_id).length;
                return (
                  <tr key={m.user_id} className="border-b align-top last:border-0">
                    <td className="py-2.5 pr-3">
                      <span className="font-medium">{m.display_name}</span>
                      {!m.is_active && <Badge variant="outline" className="ml-2">inativo</Badge>}
                    </td>
                    <td className="py-2.5 pr-3">{ROLE_LABEL[m.role] ?? m.role}</td>
                    <td className="py-2.5 pr-3">
                      {admin && m.is_active ? (
                        <ActionForm action={setMemberArea.bind(null, m.user_id)} className="flex gap-2">
                          <label htmlFor={`a-${m.user_id}`} className="sr-only">Área de {m.display_name}</label>
                          <Select id={`a-${m.user_id}`} name="area_id" defaultValue={m.area_id ?? ""} className="h-8 py-0 text-sm">
                            <option value="">Sem área</option>
                            {areas.map((a) => (
                              <option key={a.id} value={a.id}>{a.name}</option>
                            ))}
                          </Select>
                          <Button type="submit" size="sm" variant="outline">Salvar</Button>
                        </ActionForm>
                      ) : (
                        areas.find((a) => a.id === m.area_id)?.name ?? "–"
                      )}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{m.role === "risk_owner" ? plural(owns, "fornecedor", "fornecedores") : "não pode ser dono"}</td>
                    {admin && (
                      <td className="py-2.5">
                        {m.is_active && m.user_id !== userId ? (
                          <ActionForm action={deactivateMember.bind(null, m.user_id)} className="flex flex-wrap items-center gap-2 text-xs">
                            <label className="flex items-center gap-1.5">
                              <input type="checkbox" name="confirm" required className="size-4" /> Confirmo
                            </label>
                            <Button type="submit" size="sm" variant="outline">Desativar</Button>
                          </ActionForm>
                        ) : (
                          <span className="text-xs text-muted-foreground">{m.is_active ? "você" : "desativada"}</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </div>
    </AppShell>
  );
}
