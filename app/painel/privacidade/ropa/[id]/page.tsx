import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { RopaForm } from "@/components/privacy/ropa-form";
import type { RopaValues } from "@/lib/privacy/ropa";
import { RopaNoAccess } from "@/components/privacy/ropa-no-access";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { nomesPaises } from "@/lib/privacy/paises";
import { plural } from "@/lib/plural";
import { FlashMessage } from "@/components/vendors/flash";
import { DATA_CATEGORIES, DATA_DESTINATIONS, DATA_SUBJECTS, LEGAL_BASES, ROPA_STATUS, TRANSFER_MECHANISMS, canEditRopa, canSeeRopa } from "@/lib/privacy/ropa";
import { PRIVACY_ROLES, ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { canReadAuditLog } from "@/lib/rbac";
import { LogoutButton } from "../../../LogoutButton";
import { closeActivity, endVendorLink, linkVendor, reopenActivity, updateActivity } from "../actions";
import { createScreening } from "../../ripd/actions";
import { RipdCriteriaFields } from "@/components/privacy/ripd-criteria";
import { RIPD_RESULT, RIPD_STATUS, canFillRipd, canSeeRipd } from "@/lib/privacy/ripd";
import { dia, diaHora, hojeISO } from "@/lib/datas";
import { proximaRevisao, proximoPassoRopa, situacaoTriagem, transferenciaPendente } from "@/lib/privacy/ropa-lista";
import { LEVEL_LABEL, riskLevel } from "@/lib/vendors/labels";
import { ActionForm } from "@/components/ui/action-form";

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
  reviewed_by: string | null;
  review_note: string | null;
  material_changed_at: string | null;
  material_change: string | null;
  close_reason: string | null;
  data_destination: keyof typeof DATA_DESTINATIONS | null;
  destination_note: string | null;
  closed_at: string | null;
  closed_by: string | null;
  closed_open_risks: number | null;
  created_by: string | null;
  created_at: string;
  business_areas: { name: string } | null;
  processing_activity_vendors: {
    id: string;
    vendor_id: string;
    shared_data: string | null;
    ended_at: string | null;
    end_reason: string | null;
    vendors: { name: string; tier: number | null; privacy_role: keyof typeof PRIVACY_ROLES | null } | null;
  }[];
};
type Screening = {
  id: string;
  code: string;
  result: keyof typeof RIPD_RESULT;
  status: keyof typeof RIPD_STATUS;
  created_at: string;
  concluded_at: string | null;
  risk_id: string | null;
  created_by: string | null;
  concluded_by: string | null;
  superseded_by: string | null;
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
  transfer_country_codes: a.transfer_country_codes ?? [],
  transfer_mechanism: a.transfer_mechanism,
  transfer_countries: a.transfer_countries,
  security_measures: a.security_measures,
  lia_ref: a.lia_ref,
  consent_evidence: a.consent_evidence,
  status: a.status,
});

const ENTITY = { processing_activities: "Operação", processing_activity_vendors: "Fornecedor da operação" } as Record<string, string>;
/** Frases do histórico (teste de tela da UX-17g2: "Operação · UPDATE" saía cru). A trilha completa diz o antes e o depois. */
const FRASE: Record<string, Record<string, string>> = {
  processing_activities: { INSERT: "Operação registrada", UPDATE: "Operação editada ou revisada", DELETE: "Operação apagada" },
  processing_activity_vendors: { INSERT: "Fornecedor ligado à operação", UPDATE: "Fornecedor retirado ou alterado", DELETE: "Fornecedor apagado da operação" },
};
const frase = (entity: string, action: string) => FRASE[entity]?.[action] ?? `${ENTITY[entity] ?? entity}: ${action.toLowerCase()}`;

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
  const crumbs = [{ label: "Operações (ROPA)", href: "/painel/privacidade/ropa" }];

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
    .select(
      "*, business_areas(name), processing_activity_vendors(id, vendor_id, shared_data, ended_at, end_reason, vendors(name, tier, privacy_role))",
    )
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
        .select("id, code, result, status, created_at, concluded_at, risk_id, created_by, concluded_by, superseded_by")
        .eq("activity_id", id)
        .order("created_at", { ascending: false })
    : { data: [] };
  const screenings = (scr ?? []) as Screening[];
  const { data: membros } = await supabase.rpc("list_members");
  const nomeDe = (uid: string | null) => ((membros ?? []) as { user_id: string; display_name: string }[]).find((m) => m.user_id === uid)?.display_name ?? null;
  // 104: a que vale vem antes; a substituída fica marcada no histórico.
  const atual = screenings.find((s) => s.status === "rascunho") ?? screenings.find((s) => !s.superseded_by);
  const passouDaValidade = (x: Screening) => situacaoTriagem(a.material_changed_at, [x]) === "mudou";
  const openDraft = screenings.find((s) => s.status === "rascunho");
  // Riscos abertos pelas triagens de alto risco (037). A RLS de vendor_risks decide quem lê; sem leitura, some.
  const riskIds = screenings.map((s) => s.risk_id).filter((x): x is string => !!x);
  const { data: rk } = riskIds.length
    ? await supabase.from("vendor_risks").select("id, title, residual_score, status").in("id", riskIds)
    : { data: [] };
  const riscos = (rk ?? []) as { id: string; title: string; residual_score: number; status: string }[];
  const abertos = riscos.filter((k) => k.status === "aberto" || k.status === "em_tratamento").sort((x, y) => y.residual_score - x.residual_score);
  const piorRisco = abertos[0];
  // 105 (R19): contagem do banco, para avisar mesmo quando a pessoa não lê o risco.
  const { data: nAbertos } = editor && a.status !== "encerrada" ? await supabase.rpc("ropa_open_risks", { p_activity: id }) : { data: 0 };
  const riscosAbertos = Number(nAbertos ?? 0);
  const hoje = hojeISO();
  const pode = { editar: editor, triagem: canFillRipd(role) };
  const passo = proximoPassoRopa(
    {
      status: a.status,
      reviewed_at: a.reviewed_at,
      has_sensitive: a.has_sensitive,
      has_children: a.has_children,
      triagem: canSeeRipd(role)
        ? situacaoTriagem(a.material_changed_at, screenings)
        : null,
      transferenciaPendente: transferenciaPendente(a),
      mudanca: a.material_change,
      risco: piorRisco ? { id: piorRisco.id, nivel: LEVEL_LABEL[riskLevel(piorRisco.residual_score)], nota: piorRisco.residual_score } : null,
      legal_basis: a.legal_basis,
      lia_ref: a.lia_ref ?? null,
      consent_evidence: a.consent_evidence ?? null,
    },
    hoje,
    pode,
    dia,
  );
  const proxima = proximaRevisao(a.reviewed_at);
  let candidates: Vendor[] = [];
  let areas: { id: string; name: string }[] = [];
  if (editor) {
    const [{ data: v }, { data: ar }] = await Promise.all([
      supabase
        .from("vendors")
        .select("id, name, privacy_role")
        .not("privacy_role", "is", null)
        .neq("privacy_role", "nao_trata")
        .order("name"),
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
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[...crumbs, { label: a.code }]} />
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight">{a.name}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {a.code}. Área: {a.business_areas?.name ?? "sem área"}.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {a.status !== "ativa" && <Badge variant="outline">{ROPA_STATUS[a.status as keyof typeof ROPA_STATUS] ?? a.status}</Badge>}
                {a.has_sensitive && <Badge variant="warning">Dado sensível</Badge>}
                {a.has_children && <Badge variant="warning">Criança ou adolescente</Badge>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {editor && a.status !== "encerrada" && (
                <a href="?editar=1#editar" className={buttonVariants({ variant: "outline" })}>
                  Editar
                </a>
              )}
              <a href="#historico" className={buttonVariants({ variant: "outline" })}>
                Histórico
              </a>
            </div>
          </div>
        </div>

        <FlashMessage ok={sp.ok} />

        {passo && (
          <section
            aria-labelledby="proximo-passo"
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-foreground p-5 text-background dark:border dark:border-primary dark:bg-card dark:text-foreground"
          >
            <div className="min-w-0">
              <p className="text-xs font-medium opacity-80">Próximo passo</p>
              <h2 id="proximo-passo" className="mt-1 text-lg font-semibold">
                {passo.titulo}
              </h2>
              <p className="mt-1 text-sm opacity-90">{passo.texto}</p>
            </div>
            {passo.acao && (
              <a href={passo.acao.href} className={buttonVariants()}>
                {passo.acao.rotulo}
              </a>
            )}
          </section>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
          <Card className="h-fit p-5">
            <h2 className="mb-3 text-lg font-semibold">O que é feito com os dados</h2>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 [&>*]:min-w-0">
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Finalidade</dt>
                <dd className="font-medium whitespace-pre-line">{a.purpose}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Base legal</dt>
                <dd className="font-medium">{LEGAL_BASES[a.legal_basis as keyof typeof LEGAL_BASES] ?? a.legal_basis}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">De quem são os dados</dt>
                <dd className="font-medium">{list(a.data_subjects, DATA_SUBJECTS) || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Dados usados</dt>
                <dd className="font-medium">{list(a.data_categories, DATA_CATEGORIES) || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Por quanto tempo</dt>
                <dd className="font-medium">{a.retention}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Sai do Brasil?</dt>
                <dd className="font-medium">
                  {a.international_transfer
                    ? `Sim: ${nomesPaises(a.transfer_country_codes) || "país por definir"}${a.transfer_countries ? ` (${a.transfer_countries})` : ""}`
                    : a.international_transfer === false
                      ? "Não"
                      : <span className="text-warning-text">Não sei ainda (pendência)</span>}
                </dd>
              </div>
              {a.international_transfer && (
                <div>
                  <dt className="text-xs text-muted-foreground">Mecanismo legal da transferência</dt>
                  <dd className="font-medium">
                    {a.transfer_mechanism && a.transfer_mechanism !== "nao_sei" ? (
                      TRANSFER_MECHANISMS[a.transfer_mechanism as keyof typeof TRANSFER_MECHANISMS]
                    ) : (
                      <span className="text-warning-text">Não sei ainda (pendência)</span>
                    )}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-muted-foreground">Segurança</dt>
                <dd className="font-medium whitespace-pre-line">{a.security_measures || "—"}</dd>
              </div>
              {a.legal_basis === "legitimo_interesse" && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Teste de balanceamento</dt>
                  <dd className="font-medium">
                    {a.lia_ref || <span className="text-warning-text">não registrado (conta no indicador PRIV-01)</span>}
                  </dd>
                </div>
              )}
              {a.legal_basis === "consentimento" && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Coleta e revogação do consentimento</dt>
                  <dd className="font-medium whitespace-pre-line">
                    {a.consent_evidence || <span className="text-warning-text">não registrado (conta no indicador PRIV-01)</span>}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-muted-foreground">Registrada por</dt>
                <dd className="font-medium">{nomeDe(a.created_by) ?? "Carga de demonstração"}, em {dia(a.created_at)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Última revisão</dt>
                <dd className="font-medium">
                  {a.reviewed_at ? `${dia(a.reviewed_at)}${nomeDe(a.reviewed_by) ? `, por ${nomeDe(a.reviewed_by)}` : ""}` : "Nunca revisada"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Próxima revisão</dt>
                <dd className="font-medium">{a.status === "encerrada" ? "Encerrada" : a.status === "planejada" ? "Depois que o uso começar" : proxima ? `Até ${dia(proxima)}` : "Agora"}</dd>
              </div>
              {a.review_note && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">O que foi conferido na última revisão</dt>
                  <dd className="font-medium whitespace-pre-line">{a.review_note}</dd>
                </div>
              )}
            </dl>
          </Card>

          <div className="space-y-4">
            <Card id="fornecedores" className="scroll-mt-6 p-5">
              <h2 className="mb-3 text-lg font-semibold">Terceiros</h2>
              {activeLinks.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum fornecedor ligado.</p>
              ) : (
                <ul className="space-y-3 text-sm">
                  {activeLinks.map((l) => (
                    <li key={l.id}>
                      <p className="font-medium">{l.vendors?.name ?? "Fornecedor"}</p>
                      <p className="text-xs text-muted-foreground">
                        {[
                          l.vendors?.privacy_role ? PRIVACY_ROLES[l.vendors.privacy_role]?.label : null,
                          l.vendors?.tier ? `Tier ${l.vendors.tier}` : "sem tier",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                      {l.shared_data && <p className="text-xs text-muted-foreground">Dados compartilhados: {l.shared_data}</p>}
                      <Link
                        href={`/painel/fornecedores/${l.vendor_id}#tratamento`}
                        className="mt-1 inline-block text-sm font-medium text-primary underline underline-offset-4"
                      >
                        Abrir fornecedor
                      </Link>
                      {editor && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                            Retirar da operação
                          </summary>
                          <ActionForm action={endVendorLink.bind(null, a.id, l.vendor_id)} className="mt-2 space-y-2">
                            <div className="space-y-1">
                              <Label htmlFor={`end-${l.id}`}>Motivo (fica na trilha)</Label>
                              <Input
                                id={`end-${l.id}`}
                                name="end_reason"
                                required
                                minLength={10}
                                maxLength={500}
                                placeholder="Ex.: contrato encerrado em 12/2026"
                              />
                            </div>
                            <Button type="submit" variant="outline" size="sm">
                              Retirar
                            </Button>
                          </ActionForm>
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
                        {l.vendors?.name ?? "Fornecedor"} · em {dia(l.ended_at as string)} · motivo: {l.end_reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {editor && (
                <details className="mt-4 border-t pt-3">
                  <summary className="cursor-pointer text-sm font-medium">Ligar fornecedor</summary>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Só entra fornecedor com o papel no tratamento já classificado (operador, suboperador, controlador...).
                  </p>
                  <ActionForm action={linkVendor.bind(null, a.id)} className="mt-3 space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="vendor_id">Fornecedor</Label>
                      <Select id="vendor_id" name="vendor_id" required defaultValue="">
                        <option value="" disabled>
                          {candidates.length ? "Escolha" : "Nenhum fornecedor classificado disponível"}
                        </option>
                        {candidates.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({PRIVACY_ROLES[v.privacy_role]?.label})
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="shared_data">Dados compartilhados (opcional)</Label>
                      <Input id="shared_data" name="shared_data" maxLength={500} placeholder="Ex.: nome e e-mail" />
                    </div>
                    <Button type="submit" disabled={!candidates.length}>
                      Ligar
                    </Button>
                  </ActionForm>
                </details>
              )}
            </Card>

            {canSeeRipd(role) && (
              <Card id="ripd" className="scroll-mt-6 p-5">
                <h2 className="mb-3 text-lg font-semibold">RIPD e riscos</h2>
                {screenings.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhuma triagem ainda. Ela diz se a operação é de alto risco (Resolução CD/ANPD nº 2/2022, art. 4º) e se o relatório de
                    impacto é necessário.
                  </p>
                ) : (
                  <ul className="space-y-3 text-sm">
                    {screenings.map((x) => (
                      <li key={x.id}>
                        <p className="font-medium">
                          <Link href={`/painel/privacidade/ripd/${x.id}`} className="hover:underline">
                            {x.status === "rascunho" ? "Triagem em rascunho" : x.superseded_by ? "Triagem substituída" : passouDaValidade(x) ? "Triagem anterior à mudança" : "Triagem que vale"}
                          </Link>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {x.status === "concluida"
                            ? `${RIPD_RESULT[x.result].label}, ${x.code}, em ${dia(x.concluded_at as string)}${nomeDe(x.concluded_by) ? `, por ${nomeDe(x.concluded_by)}` : ""}${
                                x.superseded_by ? `. Vale a ${screenings.find((y) => y.id === x.superseded_by)?.code ?? "triagem seguinte"}` : ""
                              }`
                            : `${x.code}, aberta em ${dia(x.created_at)}${nomeDe(x.created_by) ? `, por ${nomeDe(x.created_by)}` : ""}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {riscos.length > 0 && (
                  <ul className="mt-3 space-y-3 border-t pt-3 text-sm">
                    {riscos.map((k) => (
                      <li key={k.id}>
                        <Link href={`/painel/riscos/${k.id}`} className="font-medium hover:underline">
                          {k.title}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          Risco {LEVEL_LABEL[riskLevel(k.residual_score)].toLowerCase()}, {k.residual_score}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {atual && (
                  <Link
                    href={`/painel/privacidade/ripd/${atual.id}`}
                    className={buttonVariants({ variant: "outline", className: "mt-4 w-full" })}
                  >
                    {atual.status === "concluida" ? "Ver parecer" : `Continuar ${atual.code}`}
                  </Link>
                )}
                {canFillRipd(role) && a.status !== "encerrada" && !openDraft && (
                  <details className="mt-4 border-t pt-3" open={sp.triagem === "1"}>
                    <summary className="cursor-pointer text-sm font-medium">Nova triagem</summary>
                    <ActionForm action={createScreening.bind(null, a.id)} className="mt-3 space-y-4">
                      <RipdCriteriaFields forcedSensitive={a.has_sensitive || a.has_children} />
                      <Button type="submit">Abrir triagem</Button>
                    </ActionForm>
                  </details>
                )}
              </Card>
            )}
          </div>
        </div>

        {a.status === "encerrada" && (
          <Card id="encerramento" className="scroll-mt-6 p-5">
            <h2 className="mb-3 text-lg font-semibold">Encerramento</h2>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 [&>*]:min-w-0">
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Motivo</dt>
                <dd className="font-medium whitespace-pre-line">{a.close_reason ?? "Não registrado (encerrada antes de 31/12/2026)"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Destino dos dados</dt>
                <dd className="font-medium">
                  {a.data_destination ? DATA_DESTINATIONS[a.data_destination] : "Não registrado"}
                  {a.destination_note ? `. ${a.destination_note}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Encerrada por</dt>
                <dd className="font-medium">
                  {a.closed_at ? `${nomeDe(a.closed_by) ?? "Sistema"}, em ${dia(a.closed_at)}` : "Não registrado"}
                </dd>
              </div>
              {!!a.closed_open_risks && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Riscos abertos naquele dia</dt>
                  <dd className="font-medium">{a.closed_open_risks}. Eles continuam no registro de riscos.</dd>
                </div>
              )}
            </dl>
            {editor && (
              <ActionForm action={reopenActivity.bind(null, a.id)} className="mt-4 border-t pt-4">
                <ConfirmSubmit
                  label="Reabrir operação"
                  variant="outline"
                  title="Reabrir esta operação?"
                  consequence="Ela volta a ser Ativa e a pedir revisão e triagem. O motivo e o destino saem da ficha e continuam na trilha."
                  confirmLabel="Reabrir operação"
                />
              </ActionForm>
            )}
          </Card>
        )}

        {editor && a.status !== "encerrada" && (
          <Card id="editar" className="scroll-mt-6 p-5">
            <details open={sp.editar === "1"}>
              <summary className="cursor-pointer text-lg font-semibold">Editar ou revisar</summary>
              <p className="mt-2 mb-4 text-sm text-muted-foreground">
                Mudar titulares, dados, base legal ou transferência pede nova triagem de RIPD. Para tirar de uso, veja Encerrar operação, abaixo.
              </p>
              <RopaForm action={updateActivity.bind(null, a.id)} areas={areas} values={formValues(a)} submitLabel="Salvar" />
            </details>
          </Card>
        )}

        {editor && a.status !== "encerrada" && (
          <Card id="encerrar" className="scroll-mt-6 p-5">
            <details>
              <summary className="cursor-pointer text-lg font-semibold">Encerrar operação</summary>
              <p className="mt-2 mb-4 text-sm text-muted-foreground">
                Quando os dados deixam de ser usados. O registro não é apagado, e a operação sai da revisão anual e dos indicadores.
              </p>
              {riscosAbertos > 0 && (
                <Alert variant="warning" className="mb-4">
                  <p>
                    {riscosAbertos === 1 ? "Há 1 risco aberto" : `Há ${riscosAbertos} riscos abertos`} nesta operação. Encerrar a operação não encerra o risco:
                    ele continua no registro até ser tratado.
                    {piorRisco && (
                      <>
                        {" "}
                        <Link href={`/painel/riscos/${piorRisco.id}`} className="font-medium underline underline-offset-4">
                          Ver o risco
                        </Link>
                      </>
                    )}
                  </p>
                </Alert>
              )}
              <ActionForm action={closeActivity.bind(null, a.id)} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="close_reason">Motivo do encerramento</Label>
                  <Textarea id="close_reason" name="close_reason" required minLength={10} maxLength={1000} placeholder="Ex.: a campanha acabou e a ferramenta foi desligada." />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="data_destination">Destino dos dados</Label>
                  <Select id="data_destination" name="data_destination" required defaultValue="">
                    <option value="" disabled>
                      Escolha
                    </option>
                    {Object.entries(DATA_DESTINATIONS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="destination_note">Detalhe do destino</Label>
                  <Input id="destination_note" name="destination_note" maxLength={500} aria-describedby="destination_note_hint" />
                  <p id="destination_note_hint" className="text-xs text-muted-foreground">
                    Obrigatório para dado guardado (a norma e até quando) e para dado transferido (quem recebe).
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <ConfirmSubmit
                    label="Encerrar operação"
                    variant="outline"
                    title="Encerrar esta operação?"
                    consequence={
                      riscosAbertos > 0
                        ? `Ela sai da revisão anual e dos indicadores. No registro de riscos, ${plural(riscosAbertos, "risco continua aberto", "riscos continuam abertos")} para tratar.`
                        : "Ela sai da revisão anual e dos indicadores. O registro continua no inventário e pode ser reaberto."
                    }
                    confirmLabel="Encerrar operação"
                    confirmVariant="destructive"
                  />
                </div>
              </ActionForm>
            </details>
          </Card>
        )}

        <Card id="historico" className="scroll-mt-6 p-5">
          <h2 className="mb-2 text-lg font-semibold">Histórico</h2>
          {canReadAuditLog(role) ? (
            audit.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem registros.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {audit.map((r) => (
                  <li key={r.id}>
                    {diaHora(r.at)} · {frase(r.entity, r.action)}
                  </li>
                ))}
              </ul>
            )
          ) : (
            <p className="text-sm text-muted-foreground">
              Toda criação, edição e ligação de fornecedor fica registrada. Só o admin e o auditor leem a trilha.
            </p>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
