import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { RopaForm } from "@/components/privacy/ropa-form";
import type { RopaValues } from "@/lib/privacy/ropa";
import { RopaNoAccess } from "@/components/privacy/ropa-no-access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { DATA_CATEGORIES, DATA_SUBJECTS, LEGAL_BASES, ROPA_STATUS, canEditRopa, canSeeRopa } from "@/lib/privacy/ropa";
import { PRIVACY_ROLES, ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../../LogoutButton";
import { linkVendor, unlinkVendor, updateActivity } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Operação de tratamento" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Activity = RopaValues & {
  id: string;
  code: string;
  has_sensitive: boolean;
  has_children: boolean;
  updated_at: string;
  reviewed_at: string | null;
  business_areas: { name: string } | null;
  processing_activity_vendors: {
    vendor_id: string;
    shared_data: string | null;
    vendors: { name: string; privacy_role: keyof typeof PRIVACY_ROLES | null } | null;
  }[];
};
type Vendor = { id: string; name: string; privacy_role: keyof typeof PRIVACY_ROLES };
type AuditRow = { id: string; at: string; action: string; entity: string };

/** Only the editable fields go to the client form. */
const formValues = (a: RopaValues): RopaValues => ({
  name: a.name,
  purpose: a.purpose,
  legal_basis: a.legal_basis,
  area_id: a.area_id,
  data_subjects: a.data_subjects,
  data_categories: a.data_categories,
  retention: a.retention,
  international_transfer: a.international_transfer,
  transfer_countries: a.transfer_countries,
  security_measures: a.security_measures,
  status: a.status,
});

const ENTITY = { processing_activities: "Operação", processing_activity_vendors: "Fornecedor da operação" } as Record<string, string>;

export default async function OperacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const { supabase, name, role } = await requireStaff();
  const shell = { name, role: role ? ROLE_LABEL[role] : "sem papel" };
  const crumbs = [{ label: "Inventário (ROPA)", href: "/painel/privacidade/ropa" }];

  if (!canSeeRopa(role)) {
    return (
      <AppShell active="/painel/privacidade/ropa" user={shell} logout={<LogoutButton />}>
        <div className="mx-auto max-w-4xl space-y-6">
          <Breadcrumbs items={crumbs} />
          <RopaNoAccess />
        </div>
      </AppShell>
    );
  }

  const { data } = await supabase
    .from("processing_activities")
    .select("*, business_areas(name), processing_activity_vendors(vendor_id, shared_data, vendors(name, privacy_role))")
    .eq("id", id)
    .maybeSingle();
  // Not visible (other area, or RLS) looks the same as not existing.
  if (!data) notFound();
  const a = data as unknown as Activity;
  const editor = canEditRopa(role);

  const linked = new Set(a.processing_activity_vendors.map((l) => l.vendor_id));
  let candidates: Vendor[] = [];
  let areas: { id: string; name: string }[] = [];
  if (editor) {
    const [{ data: v }, { data: ar }] = await Promise.all([
      supabase.from("vendors").select("id, name, privacy_role").not("privacy_role", "is", null).neq("privacy_role", "nao_trata").order("name"),
      supabase.from("business_areas").select("id, name").order("name"),
    ]);
    candidates = ((v ?? []) as Vendor[]).filter((x) => !linked.has(x.id));
    areas = ar ?? [];
  }

  // audit_log is admin only (RLS); the others see a note.
  let audit: AuditRow[] = [];
  if (role === "admin") {
    // Link rows are found by activity_id inside the snapshot, so removed links stay in the trail.
    const [{ data: own }, { data: links }] = await Promise.all([
      supabase.from("audit_log").select("id, at, action, entity").eq("entity_id", id).order("at", { ascending: false }).limit(10),
      supabase
        .from("audit_log")
        .select("id, at, action, entity")
        .eq("entity", "processing_activity_vendors")
        .or(`after->>activity_id.eq.${id},before->>activity_id.eq.${id}`)
        .order("at", { ascending: false })
        .limit(10),
    ]);
    const rows = [...(own ?? []), ...(links ?? [])].sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, 10);
    audit = (rows ?? []) as AuditRow[];
  }

  const list = (keys: string[], dict: Record<string, string>) => keys.map((k) => dict[k] ?? k).join(", ");

  return (
    <AppShell active="/painel/privacidade/ropa" user={shell} logout={<LogoutButton />}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <Breadcrumbs items={[...crumbs, { label: a.code }]} />
          <h1 className="text-2xl font-semibold tracking-tight">
            <span className="font-mono text-base text-muted-foreground">{a.code}</span> {a.name}
          </h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant={a.status === "ativa" ? "success" : "outline"}>{ROPA_STATUS[a.status as keyof typeof ROPA_STATUS] ?? a.status}</Badge>
            {a.has_sensitive && <Badge variant="warning">Dado sensível</Badge>}
            {a.has_children && <Badge variant="warning">Criança ou adolescente</Badge>}
            {a.international_transfer && <Badge variant="outline">Transferência: {a.transfer_countries}</Badge>}
          </div>
        </div>

        <FlashMessage erro={sp.erro} ok={sp.ok} />

        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Resumo</h2>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[12rem_1fr]">
            <dt className="text-muted-foreground">Área responsável</dt><dd>{a.business_areas?.name ?? "—"}</dd>
            <dt className="text-muted-foreground">Finalidade</dt><dd className="whitespace-pre-line">{a.purpose}</dd>
            <dt className="text-muted-foreground">Base legal</dt><dd>{LEGAL_BASES[a.legal_basis as keyof typeof LEGAL_BASES] ?? a.legal_basis}</dd>
            <dt className="text-muted-foreground">Titulares</dt><dd>{list(a.data_subjects, DATA_SUBJECTS)}</dd>
            <dt className="text-muted-foreground">Categorias de dados</dt><dd>{list(a.data_categories, DATA_CATEGORIES)}</dd>
            <dt className="text-muted-foreground">Retenção</dt><dd>{a.retention}</dd>
            <dt className="text-muted-foreground">Medidas de segurança</dt><dd className="whitespace-pre-line">{a.security_measures || "—"}</dd>
            <dt className="text-muted-foreground">Última revisão</dt>
            <dd>{a.reviewed_at ? new Date(`${a.reviewed_at}T12:00:00`).toLocaleDateString("pt-BR") : "ainda não revisada"}</dd>
          </dl>
        </Card>

        <Card id="fornecedores" className="scroll-mt-6 p-5">
          <h2 className="mb-1 font-semibold">Fornecedores que participam</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Só entra fornecedor com o papel no tratamento já classificado (operador, suboperador, controlador...).
          </p>
          {a.processing_activity_vendors.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum fornecedor ligado.</p>
          ) : (
            <ul className="divide-y text-sm">
              {a.processing_activity_vendors.map((l) => (
                <li key={l.vendor_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <Link href={`/painel/fornecedores/${l.vendor_id}#tratamento`} className="font-medium text-primary hover:underline">
                      {l.vendors?.name ?? "Fornecedor"}
                    </Link>
                    {l.vendors?.privacy_role && <Badge variant="outline" className="ml-2">{PRIVACY_ROLES[l.vendors.privacy_role]?.label}</Badge>}
                    {l.shared_data && <p className="text-muted-foreground">Dados compartilhados: {l.shared_data}</p>}
                  </div>
                  {editor && (
                    <form action={unlinkVendor.bind(null, a.id, l.vendor_id)}>
                      <Button type="submit" variant="outline" size="sm">Remover</Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {editor && (
            <form action={linkVendor.bind(null, a.id)} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="vendor_id">Fornecedor</Label>
                <Select id="vendor_id" name="vendor_id" required defaultValue="">
                  <option value="" disabled>{candidates.length ? "Escolha" : "Nenhum fornecedor classificado disponível"}</option>
                  {candidates.map((v) => (
                    <option key={v.id} value={v.id}>{v.name} ({PRIVACY_ROLES[v.privacy_role]?.label})</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="shared_data">Dados compartilhados (opcional)</Label>
                <Input id="shared_data" name="shared_data" maxLength={500} placeholder="Ex.: nome e e-mail" />
              </div>
              <Button type="submit" disabled={!candidates.length}>Ligar</Button>
            </form>
          )}
        </Card>

        {editor && (
          <Card id="editar" className="scroll-mt-6 p-5">
            <h2 className="mb-1 font-semibold">Editar ou revisar</h2>
            <p className="mb-4 text-sm text-muted-foreground">
              Salvar marca a data de revisão de hoje. Para tirar de uso, mude o status para &quot;Encerrada&quot;: o registro não é apagado.
            </p>
            <RopaForm action={updateActivity.bind(null, a.id)} areas={areas} values={formValues(a)} submitLabel="Salvar revisão" />
          </Card>
        )}

        <Card className="p-5">
          <h2 className="mb-2 font-semibold">Trilha de auditoria</h2>
          {role === "admin" ? (
            audit.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem registros.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {audit.map((r) => (
                  <li key={r.id}>
                    {new Date(r.at).toLocaleString("pt-BR")} · {ENTITY[r.entity] ?? r.entity} · {r.action}
                  </li>
                ))}
              </ul>
            )
          ) : (
            <p className="text-sm text-muted-foreground">Toda criação, edição e ligação de fornecedor fica registrada. Só o admin lê a trilha.</p>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
