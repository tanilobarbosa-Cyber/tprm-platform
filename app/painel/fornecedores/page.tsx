import { canReadVendorContacts } from "@/lib/rbac";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Plus, Star } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/field";
import { AvisoSoEquipe, FlashMessage } from "@/components/vendors/flash";
import { LogoutButton } from "../LogoutButton";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LEVEL_CLASS, LEVEL_LABEL, riskLevel, STATUS, TIER_CLASS, TIER_LABEL } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { purgeDemo } from "./actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const metadata: Metadata = { title: "Fornecedores" };

type Row = {
  id: string;
  name: string;
  service_category: string;
  tier: number | null;
  status: keyof typeof STATUS;
  is_critical: boolean;
  critical_suggested: boolean;
  next_review_at: string | null;
  is_demo: boolean;
  business_owner_id: string | null;
  owner_transferred_at: string | null;
  area_id: string | null;
  business_areas: { name: string } | null;
  vendor_risks: { residual_score: number; status: string }[];
  vendor_contacts: { email: string; active: boolean }[];
};

export default async function FornecedoresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  // Contatos do portal (038): só analista, admin e Encarregado leem; para os demais o embed vem vazio.
  const showContacts = canReadVendorContacts(role);

  let query = supabase
    .from("vendors")
    .select(
      "id, name, service_category, tier, status, is_critical, critical_suggested, next_review_at, is_demo, business_owner_id, owner_transferred_at, area_id, business_areas(name), vendor_risks(residual_score, status), vendor_contacts(email, active)",
    )
    .order("tier", { ascending: true, nullsFirst: false })
    .order("name");

  const q = (sp.q ?? "").trim().slice(0, 100);
  if (q) query = query.ilike("name", `%${q.replace(/[%_\\]/g, "")}%`);
  if (sp.tier && ["1", "2", "3"].includes(sp.tier)) query = query.eq("tier", Number(sp.tier));
  if (sp.status && sp.status in STATUS) query = query.eq("status", sp.status);
  if (sp.critico === "1") query = query.eq("is_critical", true);
  if (sp.area && UUID.test(sp.area)) query = query.eq("area_id", sp.area);
  if (sp.area === "sem") query = query.is("area_id", null);
  if (sp.dono === "pendente") query = query.or("business_owner_id.is.null,owner_transferred_at.not.is.null");

  const [{ data, error }, { data: areaData }] = await Promise.all([
    query,
    supabase.from("business_areas").select("id, name").order("name"),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const areas = (areaData ?? []) as { id: string; name: string }[];
  if (error) console.error("[vendors] list", error.message);
  const { data: memberData } = await supabase.rpc("list_members");
  const members = (memberData ?? []) as { user_id: string; display_name: string }[];
  const ownerName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name;

  const total = rows.length;
  const critical = rows.filter((r) => r.is_critical).length;
  const suggestedOnly = rows.filter((r) => r.critical_suggested && !r.is_critical).length;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = rows.filter((r) => r.next_review_at && r.next_review_at < today).length;
  const ownerPending = rows.filter((r) => !r.business_owner_id || r.owner_transferred_at).length;

  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Fornecedores" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Fornecedores</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Inventário com tier calculado no banco, marca de crítico e riscos abertos.
            </p>
          </div>
          {(role === "admin" || role === "analyst") && (
            <Link href="/painel/fornecedores/novo" className={buttonVariants()}>
              <Plus aria-hidden="true" /> Novo fornecedor
            </Link>
          )}
        </div>

        <FlashMessage ok={sp.ok} />
        <AvisoSoEquipe aviso={sp.aviso} />

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Fornecedores" value={total} />
          <Stat label="Críticos confirmados" value={critical} />
          <Stat label="Sugeridos como críticos, sem confirmação" value={suggestedOnly} warn={suggestedOnly > 0} />
          <Stat label="Reavaliação vencida" value={overdue} warn={overdue > 0} />
          <Link href="/painel/fornecedores?dono=pendente" className="rounded-xl focus-visible:outline-2 [&>div]:h-full">
            <Stat label="Sem dono ou dono transferido" value={ownerPending} warn={ownerPending > 0} />
          </Link>
        </div>

        <form className="flex flex-wrap items-end gap-3" role="search">
          <div className="min-w-48 flex-1">
            <label htmlFor="q" className="sr-only">Buscar por nome</label>
            <Input id="q" name="q" placeholder="Buscar por nome" defaultValue={q} />
          </div>
          <div>
            <label htmlFor="tier" className="sr-only">Tier</label>
            <Select id="tier" name="tier" defaultValue={sp.tier ?? ""}>
              <option value="">Todos os tiers</option>
              <option value="1">Tier 1</option>
              <option value="2">Tier 2</option>
              <option value="3">Tier 3</option>
            </Select>
          </div>
          <div>
            <label htmlFor="area" className="sr-only">Área</label>
            <Select id="area" name="area" defaultValue={sp.area ?? ""}>
              <option value="">Todas as áreas</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
              <option value="sem">Sem área</option>
            </Select>
          </div>
          <div>
            <label htmlFor="status" className="sr-only">Status</label>
            <Select id="status" name="status" defaultValue={sp.status ?? ""}>
              <option value="">Todos os status</option>
              {Object.entries(STATUS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </div>
          <label className="flex h-10 items-center gap-2 text-sm">
            <input type="checkbox" name="critico" value="1" defaultChecked={sp.critico === "1"} className="size-4" />
            Só críticos
          </label>
          <label className="flex h-10 items-center gap-2 text-sm">
            <input type="checkbox" name="dono" value="pendente" defaultChecked={sp.dono === "pendente"} className="size-4" />
            Dono pendente
          </label>
          <Button type="submit" variant="outline">Filtrar</Button>
        </form>

        <Card className="rola-x relative overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">Lista de fornecedores</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Fornecedor</th>
                <th scope="col" className="px-4 py-3 font-medium">Área</th>
                <th scope="col" className="px-4 py-3 font-medium">Tier</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
                <th scope="col" className="px-4 py-3 font-medium">Riscos abertos</th>
                <th scope="col" className="px-4 py-3 font-medium">Maior risco residual</th>
                <th scope="col" className="px-4 py-3 font-medium">Reavaliação</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const open = r.vendor_risks.filter((x) => x.status !== "encerrado");
                const worst = open.reduce((m, x) => Math.max(m, x.residual_score), 0);
                const portal = (r.vendor_contacts ?? []).filter((c) => c.active);
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <Link href={`/painel/fornecedores/${r.id}`} className="font-medium hover:underline">
                        {r.name}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        {r.service_category}
                        {r.is_critical && (
                          <span className="inline-flex items-center gap-1 font-medium text-warning">
                            <Star className="size-3 fill-current" aria-hidden="true" /> Crítico
                          </span>
                        )}
                        {!r.is_critical && r.critical_suggested && <span>· crítico sugerido</span>}
                        {r.is_demo && <Badge variant="outline" className="text-[10px]">demo</Badge>}
                      </div>
                      <div className="mt-0.5 text-xs">
                        {r.business_owner_id ? (
                          <span className="text-muted-foreground">Dono: {ownerName(r.business_owner_id) ?? "–"}</span>
                        ) : (
                          <span className="font-medium text-destructive">Sem dono</span>
                        )}
                        {r.owner_transferred_at && <span className="font-medium text-warning"> · dono transferido</span>}
                      </div>
                      {showContacts && (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        Portal:{" "}
                        {portal.length ? (
                          <span className="font-mono">{portal[0].email}{portal.length > 1 && ` +${portal.length - 1}`}</span>
                        ) : (
                          role === "admin" || role === "analyst" ? (
                            <Link href={`/painel/fornecedores/${r.id}#contatos`} className="text-primary hover:underline">sem contato · dar acesso</Link>
                          ) : (
                            <span>sem contato</span>
                          )
                        )}
                      </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {r.business_areas?.name ? (
                        <Link href={`/painel/fornecedores?area=${r.area_id}`} className="hover:underline">{r.business_areas.name}</Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">sem área</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.tier ? (
                        <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", TIER_CLASS[r.tier])}>
                          {TIER_LABEL[r.tier]}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">sem tiering</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{STATUS[r.status]}</td>
                    <td className="px-4 py-3 tabular-nums">{open.length}</td>
                    <td className="px-4 py-3">
                      {worst > 0 ? (
                        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", LEVEL_CLASS[riskLevel(worst)])}>
                          {worst} · {LEVEL_LABEL[riskLevel(worst)]}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">–</span>
                      )}
                    </td>
                    <td className={cn("whitespace-nowrap px-4 py-3 tabular-nums", r.next_review_at && r.next_review_at < today && "font-medium text-destructive")}>
                      {r.next_review_at ? dia(r.next_review_at) : "–"}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  {Object.entries(sp).some(([k, v]) => v && k !== "ok" && k !== "erro") ? (
                    <EmptyState
                      as="td"
                      colSpan={7}
                      icon={Building2}
                      title="Nenhum fornecedor com esses filtros"
                      description="Limpe a busca ou troque o tier para ver o inventário inteiro."
                      action={<Link href="/painel/fornecedores" className={buttonVariants({ variant: "outline", size: "sm" })}>Limpar filtros</Link>}
                    />
                  ) : (
                    <EmptyState
                      as="td"
                      colSpan={7}
                      icon={Building2}
                      title="Nenhum fornecedor no inventário"
                      description={
                        role === "admin" || role === "analyst"
                          ? "Cadastre o primeiro fornecedor. O tier é calculado na hora, a partir das respostas do cadastro."
                          : "Quem cadastra fornecedores é a equipe de risco de terceiros. Para pedir um, use Solicitações."
                      }
                      action={
                        role === "admin" || role === "analyst" ? (
                          <Link href="/painel/fornecedores/novo" className={buttonVariants({ size: "sm" })}>
                            <Plus aria-hidden="true" /> Novo fornecedor
                          </Link>
                        ) : undefined
                      }
                    />
                  )}
                </tr>
              )}
            </tbody>
          </table>
        </Card>

        {role === "admin" && (
          <ActionForm action={purgeDemo} className="flex flex-wrap items-center justify-end gap-3 text-sm text-muted-foreground">
            <span>Remove todos os fornecedores marcados como demo (fica registrado na auditoria).</span>
            <Button type="submit" variant="outline" size="sm">Limpar dados de demo</Button>
          </ActionForm>
        )}
      </div>
    </AppShell>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", warn && "text-warning")}>{value}</p>
    </Card>
  );
}
