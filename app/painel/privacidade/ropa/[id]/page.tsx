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
import { canReadAuditLog } from "@/lib/rbac";
import { LogoutButton } from "../../../LogoutButton";
import { endVendorLink, linkVendor, updateActivity } from "../actions";
import { createScreening } from "../../ripd/actions";
import { RipdCriteriaFields } from "@/components/privacy/ripd-criteria";
import { RIPD_RESULT, RIPD_STATUS, canFillRipd, canSeeRipd } from "@/lib/privacy/ripd";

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
    id: string;
    vendor_id: string;
    shared_data: string | null;
    ended_at: string | null;
    end_reason: string | null;
    vendors: { name: string; privacy_role: keyof typeof PRIVACY_ROLES | null } | null;
  }[];
};
type Screening = { id: string; code: string; result: keyof typeof RIPD_RESULT; status: keyof typeof RIPD_STATUS; created_at: string; concluded_at: string | null; risk_id: string | null };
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
  lia_ref: a.lia_ref,
  consent_evidence: a.consent_evidence,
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
    .select("*, business_areas(name), processing_activity_vendors(id, vendor_id, shared_data, ended_at, end_reason, vendors(name, privacy_role))")
    .eq("id", id)
    .maybeSingle();
  // Not visible (other area, or RLS) looks the same as not existing.
  if (!data) notFound();
  const a = data as unknown as Activity;
  const editor = canEditRopa(role);

  const activeLinks = a.processing_activity_vendors.filter((l) => !l.ended_at);
  const endedLinks = a.processing_activity_vendors.filter((l) => l.ended_at);
  const linked = new Set(activeLinks.map((l) => l.vendor_id));
  // RIPD screenings of this operation (037). RLS filters again by role and area.
  const { data: scr } = canSeeRipd(role)
    ? await supabase
        .from("ripd_screenings")
        .select("id, code, result, status, created_at, concluded_at, risk_id")
        .eq("activity_id", id)
        .order("created_at", { ascending: false })
    : { data: [] };
  const screenings = (scr ?? []) as Screening[];
  const openDraft = screenings.find((s) => s.status === "rascunho");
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

  // audit_log: admin and auditor (RLS, 064); the others see a note.
  let audit: AuditRow[] = [];
  if (canReadAuditLog(role)) {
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
            {a.legal_basis === "legitimo_interesse" && (
              <>
                <dt className="text-muted-foreground">Teste de balanceamento</dt>
                <dd>{a.lia_ref || <span className="text-warning">não registrado (conta no indicador PRIV-01)</span>}</dd>
              </>
            )}
            {a.legal_basis === "consentimento" && (
              <>
                <dt className="text-muted-foreground">Coleta e revogação do consentimento</dt>
                <dd className="whitespace-pre-line">{a.consent_evidence || <span className="text-warning">não registrado (conta no indicador PRIV-01)</span>}</dd>
              </>
            )}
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
          {activeLinks.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum fornecedor ligado.</p>
          ) : (
            <ul className="divide-y text-sm">
              {activeLinks.map((l) => (
                <li key={l.id} className="py-2.5">
                  <div>
                    <Link href={`/painel/fornecedores/${l.vendor_id}#tratamento`} className="font-medium text-primary hover:underline">
                      {l.vendors?.name ?? "Fornecedor"}
                    </Link>
                    {l.vendors?.privacy_role && <Badge variant="outline" className="ml-2">{PRIVACY_ROLES[l.vendors.privacy_role]?.label}</Badge>}
                    {l.shared_data && <p className="text-muted-foreground">Dados compartilhados: {l.shared_data}</p>}
                  </div>
                  {editor && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Retirar da operação</summary>
                      <form action={endVendorLink.bind(null, a.id, l.vendor_id)} className="mt-2 flex flex-wrap items-end gap-2">
                        <div className="min-w-64 flex-1 space-y-1">
                          <Label htmlFor={`end-${l.id}`}>Motivo (fica na trilha)</Label>
                          <Input id={`end-${l.id}`} name="end_reason" required minLength={10} maxLength={500}
                            placeholder="Ex.: contrato encerrado em 12/2026" />
                        </div>
                        <Button type="submit" variant="outline" size="sm">Retirar</Button>
                      </form>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          {endedLinks.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-muted-foreground">Retirados da operação ({endedLinks.length})</summary>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                {endedLinks.map((l) => (
                  <li key={l.id}>
                    {l.vendors?.name ?? "Fornecedor"} · em {new Date(l.ended_at as string).toLocaleDateString("pt-BR")} · motivo: {l.end_reason}
                  </li>
                ))}
              </ul>
            </details>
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

        {canSeeRipd(role) && (
          <Card id="ripd" className="scroll-mt-6 p-5">
            <h2 className="mb-1 font-semibold">Triagem de RIPD</h2>
            <p className="mb-3 text-sm text-muted-foreground">
              Diz se esta operação é de alto risco (Resolução CD/ANPD nº 2/2022, art. 4º) e se o relatório de impacto é recomendado.
              Alto risco vira um risco no registro, com o gestor da área como dono.
            </p>
            {screenings.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma triagem ainda.</p>
            ) : (
              <ul className="divide-y text-sm">
                {screenings.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
                    <Link href={`/painel/privacidade/ripd/${s.id}`} className="font-mono text-xs text-primary hover:underline">{s.code}</Link>
                    <Badge variant={s.status === "concluida" ? RIPD_RESULT[s.result].variant : "outline"}>
                      {s.status === "concluida" ? RIPD_RESULT[s.result].label : RIPD_STATUS.rascunho}
                    </Badge>
                    {s.risk_id && <Link href="/painel/riscos" className="text-xs text-primary hover:underline">risco aberto no registro</Link>}
                    <span className="text-xs text-muted-foreground">
                      {s.concluded_at ? `concluída em ${new Date(s.concluded_at).toLocaleDateString("pt-BR")}` : `aberta em ${new Date(s.created_at).toLocaleDateString("pt-BR")}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {canFillRipd(role) && a.status !== "encerrada" && (
              openDraft ? (
                <p className="mt-3 text-sm">
                  Há uma triagem em rascunho:{" "}
                  <Link href={`/painel/privacidade/ripd/${openDraft.id}`} className="text-primary hover:underline">continuar {openDraft.code}</Link>.
                </p>
              ) : (
                <details className="mt-4 border-t pt-4">
                  <summary className="cursor-pointer text-sm font-medium">Nova triagem</summary>
                  <form action={createScreening.bind(null, a.id)} className="mt-3 space-y-4">
                    <RipdCriteriaFields forcedSensitive={a.has_sensitive || a.has_children} />
                    <Button type="submit">Abrir triagem</Button>
                  </form>
                </details>
              )
            )}
          </Card>
        )}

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
          {canReadAuditLog(role) ? (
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
            <p className="text-sm text-muted-foreground">Toda criação, edição e ligação de fornecedor fica registrada. Só o admin e o auditor leem a trilha.</p>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
