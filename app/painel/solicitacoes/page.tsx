import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { FilePlus2 } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { REQUEST_STATUS, REQUEST_STATUS_CLASS, ROLE_LABEL, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { isReadOnlyRole } from "@/lib/rbac";
import { LogoutButton } from "../LogoutButton";
import { createRequest, refuseRequest, startAssessment } from "./actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Solicitações" };

type Req = {
  id: string;
  requester_id: string | null;
  area_id: string;
  vendor_name: string;
  service_description: string;
  business_need: string;
  solution_type: keyof typeof SOLUTION_TYPES | null;
  handles_personal_data: boolean;
  expected_start: string | null;
  status: string;
  decision_note: string | null;
  vendor_id: string | null;
  is_demo: boolean;
  created_at: string;
};
type Member = { user_id: string; display_name: string; role: string; area_id: string | null };

const fmt = (d: string | null) => (d ? dia(d) : "–");

export default async function SolicitacoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, userId, name, role } = await requireStaff();
  const staff = role === "admin" || role === "analyst";
  const readOnly = isReadOnlyRole(role);

  // RLS: staff see every request; everyone else sees only their own.
  const [{ data: reqData }, { data: areaData }, { data: memberData }] = await Promise.all([
    supabase.from("vendor_requests").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("business_areas").select("id, name, manager_id").order("name"),
    supabase.rpc("list_members"),
  ]);
  const requests = (reqData ?? []) as Req[];
  const areas = (areaData ?? []) as { id: string; name: string; manager_id: string | null }[];
  const members = (memberData ?? []) as Member[];
  const memberName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name ?? "–";
  const me = members.find((m) => m.user_id === userId);
  const iAmOwner = me?.role === "risk_owner";
  const waiting = requests.filter((r) => r.status === "enviada");

  return (
    <AppShell active="/painel/solicitacoes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Solicitações" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Solicitações</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Toda contratação começa aqui. Quem pede vira o dono de negócio do fornecedor, e cada risco herda esse dono. Se
            quem pede não pode ser dono, o gestor da área assume. Analista e admin nunca são donos.
          </p>
        </div>

        <FlashMessage ok={sp.ok} />

        <div className={cn("grid gap-4", !readOnly && "lg:grid-cols-[minmax(0,24rem)_1fr]")}>
          {/* UX-1, item 8: papel só leitura (auditor) não vê o formulário; o banco recusaria (block_visitor_writes). */}
          {!readOnly && (
          <Card className="h-fit p-5">
            <h2 className="font-semibold">Nova solicitação</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {iAmOwner
                ? "Você será o dono de negócio deste fornecedor."
                : "Você não tem papel de dono: o gestor da área escolhida será o dono."}{" "}
              Use apenas dados fictícios.
            </p>
            <ActionForm action={createRequest} className="mt-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="vendor_name">Fornecedor (fictício)</Label>
                <Input id="vendor_name" name="vendor_name" required minLength={2} maxLength={200} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="area_id">Área contratante</Label>
                <Select id="area_id" name="area_id" required defaultValue={me?.area_id ?? ""}>
                  <option value="" disabled>Escolha</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}{a.manager_id ? "" : " (sem gestor)"}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="service_description">O que o fornecedor vai fazer</Label>
                <Textarea id="service_description" name="service_description" required minLength={10} maxLength={2000} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="business_need">Por que precisamos</Label>
                <Textarea id="business_need" name="business_need" required minLength={10} maxLength={2000} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="solution_type">Tipo de solução</Label>
                  <Select id="solution_type" name="solution_type" defaultValue="">
                    <option value="">Não sei</option>
                    {Object.entries(SOLUTION_TYPES).map(([k, l]) => (
                      <option key={k} value={k}>{l}</option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="expected_start">Início previsto</Label>
                  <Input id="expected_start" name="expected_start" type="date" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="handles_personal_data" className="size-4" />
                Vai tratar dados pessoais
              </label>
              <Button type="submit" className="w-full">Enviar solicitação</Button>
            </ActionForm>
          </Card>
          )}

          <Card className="rola-x relative overflow-x-auto p-5">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="font-semibold">{staff ? "Fila de triagem" : "Minhas solicitações"}</h2>
              <span className="text-xs text-muted-foreground">{waiting.length} aguardando triagem</span>
            </div>
            <table className="w-full text-sm">
              <caption className="sr-only">Solicitações</caption>
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Fornecedor</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Área · solicitante</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Status</th>
                  <th scope="col" className="py-2 font-medium">{staff ? "Triagem" : "Resultado"}</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => {
                  const area = areas.find((a) => a.id === r.area_id);
                  return (
                    <tr key={r.id} className="border-b align-top last:border-0">
                      <td className="py-3 pr-3">
                        <span className="font-medium">{r.vendor_name}</span>
                        <span className="block text-xs text-muted-foreground line-clamp-2">{r.business_need}</span>
                        <span className="block text-xs text-muted-foreground">
                          {[r.solution_type && SOLUTION_TYPES[r.solution_type], r.handles_personal_data && "dados pessoais", `início ${fmt(r.expected_start)}`]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        {area?.name ?? "–"}
                        <span className="block text-xs text-muted-foreground">{memberName(r.requester_id)} · {fmt(r.created_at)}</span>
                      </td>
                      <td className="py-3 pr-3">
                        <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", REQUEST_STATUS_CLASS[r.status])}>
                          {REQUEST_STATUS[r.status]}
                        </span>
                      </td>
                      <td className="py-3">
                        {r.status === "em_avaliacao" && r.vendor_id ? (
                          <Link href={`/painel/fornecedores/${r.vendor_id}`} className="text-primary hover:underline">Ver fornecedor</Link>
                        ) : r.status === "recusada" ? (
                          <span className="text-xs text-muted-foreground">{r.decision_note}</span>
                        ) : staff ? (
                          <div className="w-56 space-y-2">
                            <ActionForm action={startAssessment.bind(null, r.id)}>
                              <Button type="submit" size="sm" className="w-full">Iniciar avaliação</Button>
                            </ActionForm>
                            <details className="text-xs">
                              <summary className="cursor-pointer text-primary">Recusar</summary>
                              <ActionForm action={refuseRequest.bind(null, r.id)} className="mt-2 space-y-2">
                                <Label htmlFor={`d-${r.id}`} className="text-xs">Motivo (mín. 10 caracteres)</Label>
                                <Textarea id={`d-${r.id}`} name="decision_note" required minLength={10} maxLength={1000} />
                                <Button type="submit" size="sm" variant="outline">Confirmar recusa</Button>
                              </ActionForm>
                            </details>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">Aguardando a equipe de risco</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {requests.length === 0 && (
                  <tr>
                    <EmptyState
                      as="td"
                      colSpan={4}
                      icon={FilePlus2}
                      title="Nenhuma solicitação"
                      description="Quando uma área pedir a contratação de um fornecedor, o pedido aparece aqui para a equipe de risco de terceiros."
                    />
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
