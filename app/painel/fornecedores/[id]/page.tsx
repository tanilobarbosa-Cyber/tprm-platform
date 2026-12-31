import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { BackLink } from "@/components/app/back-link";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRightLeft, ChevronDown, Gauge, Globe, Pencil, Plus, Send, UserRoundCheck } from "lucide-react";
import { Abas } from "@/components/ui/abas";
import { etapas, proximoPasso, type EntradaFicha } from "@/lib/vendors/etapas";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { FlashMessage, AvisoSoEquipe } from "@/components/vendors/flash";
import { RiskMatrix } from "@/components/vendors/risk-matrix";
import { FindingsSection, type Finding, type FindingEvent, type FindingExtension, type FindingLink } from "@/components/vendors/findings-section";
import { cookies } from "next/headers";
import { loadVendorAssessments, OpenAssessmentBanner, VendorAssessmentsCard } from "@/components/vendors/assessments-card";
import { ContactsCard, type VendorContact } from "@/components/vendors/contacts-card";
import { canReadAuditLog, canReadVendorContacts } from "@/lib/rbac";
import { VENDOR_COLUMNS } from "@/lib/vendors/columns";
import { PrivacyRoleCard } from "@/components/vendors/privacy-role-card";
import { canSeeRopa } from "@/lib/privacy/ropa";
import { RiscosDaOperacao } from "@/components/vendors/decision-context";
import type { RiscoPrivacidade } from "@/lib/vendors/quadro-decisao";
import { PROPOSAL_COLUMNS, type ActionProposal } from "@/components/risk/propostas";
import { ACTION_COLUMNS, ActionsSection, type ActionLink, type RemediationAction } from "@/components/vendors/actions-section";
import type { EvidenceFile } from "@/lib/evidence/rules";
import { requireStaff } from "@/lib/vendors/session";
import { INTEGRATION_SCENARIOS, PRIVACY_ROLES, REG_FLAG_SHORT, ROLE_LABEL } from "@/lib/vendors/labels";
import {
  APPROVAL_LEVEL,
  approvalRule,
  CRITICALITY,
  LEVEL_CLASS,
  LEVEL_LABEL,
  RESPONSES,
  ACTIVE_RISK_CATEGORIES,
  RISK_CATEGORIES,
  RISK_STATUS,
  riskLevel,
  SOLUTION_TYPES,
  STATUS,
  TIER_CLASS,
  TIER_LABEL,
} from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../LogoutButton";
import { addRisk, closeVetoTask, requestAcceptance, setBusinessOwner, cancelTierDrop, decideTierDrop, setCritical, setPrivacyRole, setRiskOwner, uncheckCritical } from "../actions";
import { TierDrop, type TierRequest } from "@/components/vendors/tier-drop";
import { AvisoProvaRepetida, type ProvaRepetida } from "@/components/risk/aviso-prova";
import { ValidadeAceite } from "@/components/vendors/validade-aceite";
import { VetoTaskCard, type VetoTask } from "@/components/vendors/veto-task";
import { approveRiskReview, reviewRisk } from "../findings-actions";
import { CloseRiskForm } from "@/components/vendors/close-risk-form";
import { dia, diaHora, hojeISO } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { plural } from "@/lib/plural";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fornecedor" };

type Risk = {
  id: string;
  title: string;
  category: keyof typeof RISK_CATEGORIES;
  likelihood: number;
  impact: number;
  inherent_score: number;
  residual_likelihood: number;
  residual_impact: number;
  residual_score: number;
  existing_controls: string | null;
  response: keyof typeof RESPONSES;
  owner_name: string | null;
  owner_change_reason: string | null;
  owner_transferred_at: string | null;
  due_date: string | null;
  status: keyof typeof RISK_STATUS;
  risk_owner_id: string | null;
  created_by: string | null;
  created_at: string;
  target_likelihood: number | null;
  target_impact: number | null;
  target_score: number | null;
  target_date: string | null;
  next_review_at: string | null;
  last_reviewed_at: string | null;
  last_review_note: string | null;
  // 041: closing record, written only by close_vendor_risk().
  closed_at: string | null;
  closure_reason: string | null;
  closure_evidence: string | null;
};

// 058 (C2.1): big-drop review waiting for CISO or committee.
type RiskReviewRequest = {
  id: string;
  risk_id: string;
  likelihood: number;
  impact: number;
  res_likelihood: number;
  res_impact: number;
  category: string;
  before_inherent: number;
  before_residual: number;
  note: string;
  requested_by: string;
  requested_at: string;
};

type Acceptance = {
  id: string;
  risk_id: string;
  requested_by: string | null;
  justification: string;
  valid_until: string;
  status: "pendente" | "aprovado" | "rejeitado" | "vencido" | "invalidado";
  decided_at: string | null;
  required_levels: string[];
};

type Approval = { id: string; acceptance_id: string; level: string; approver_id: string; decision: string; note: string | null; decided_at: string };
type Member = { user_id: string; display_name: string; role: string; area_id: string | null; is_active: boolean };

type AuditRow = { id: number; at: string; actor_id: string | null; action: string; entity: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null };

const fmt = (d: string | null) => (d ? dia(d) : "–");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function FornecedorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const { supabase, userId, name, role } = await requireStaff();

  const { data: vendor } = await supabase.from("vendors").select(VENDOR_COLUMNS as "*").eq("id", id).maybeSingle();
  if (!vendor) notFound();
  const { data: lastScan } = await supabase
    .from("external_scans")
    .select("score_total, grade, scanned_at")
    .eq("vendor_id", id)
    .order("scanned_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: decision } = await supabase
    .from("vendor_decisions")
    .select("final_score, grade, verdict, is_exception, valid_until")
    .eq("vendor_id", id)
    .eq("status", "vigente")
    .order("decided_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const assessments = await loadVendorAssessments(supabase, id);
  // UX-7: decisões do ciclo (pendente = exceção esperando CISO ou comitê) para as etapas da ficha.
  const { data: cicloData } = await supabase.from("vendor_decisions").select("assessment_id, status").eq("vendor_id", id).in("status", ["pendente", "vigente"]);
  const decisoesCiclo = (cicloData ?? []) as { assessment_id: string; status: string }[];

  const { data: riskData } = await supabase
    .from("vendor_risks")
    .select("*")
    .eq("vendor_id", id)
    .order("residual_score", { ascending: false })
    .order("created_at");
  const risks = (riskData ?? []) as Risk[];
  const numbered = risks.map((r, idx) => ({ ...r, n: idx + 1 }));
  // 046: files attached when closing a risk (download through /evidencia/<id>, 60-second signed link).
  const closedIds = risks.filter((r) => r.status === "encerrado").map((r) => r.id);
  const { data: closureFileData } = closedIds.length
    ? await supabase.from("risk_closure_files").select("id, risk_id, file_name, sha256, risk_closure_requests(status)").in("risk_id", closedIds).order("created_at")
    : { data: [] };
  // 097: o arquivo de um pedido recusado ou cancelado não é a prova do encerramento (sem pedido = anterior à 097).
  const closureFiles = (
    (closureFileData ?? []) as unknown as { id: string; risk_id: string; file_name: string; sha256: string; risk_closure_requests: { status: string } | null }[]
  ).filter((f) => !f.risk_closure_requests || f.risk_closure_requests.status === "aprovado");
  const { data: closingData } = risks.length
    ? await supabase.from("risk_closure_requests").select("risk_id").in("risk_id", risks.map((r) => r.id)).eq("status", "pendente")
    : { data: [] };
  const closing = new Set(((closingData ?? []) as { risk_id: string }[]).map((c) => c.risk_id));

  const { data: accData } = risks.length
    ? await supabase
        .from("risk_acceptances")
        .select("id, risk_id, requested_by, justification, valid_until, status, decided_at, required_levels")
        .in("risk_id", risks.map((r) => r.id))
        .order("created_at", { ascending: false })
    : { data: [] };
  const acceptances = (accData ?? []) as Acceptance[];
  // 103 (item 38): o mesmo arquivo como prova de dois riscos só avisa.
  const { data: provasData } = risks.length ? await supabase.rpc("shared_proofs", { p_risks: risks.map((r) => r.id) }) : { data: [] };
  const provas = (provasData ?? []) as ProvaRepetida[];

  const { data: rrData } = risks.length
    ? await supabase
        .from("risk_review_requests")
        .select("id, risk_id, likelihood, impact, res_likelihood, res_impact, category, before_inherent, before_residual, note, requested_by, requested_at")
        .in("risk_id", risks.map((r) => r.id))
        .eq("status", "pendente")
        .order("requested_at")
    : { data: [] };
  const riskReviews = (rrData ?? []) as RiskReviewRequest[];
  // The database decides (role, MFA, scope, not the requester); this only hides the form from who cannot sign.
  const canApproveDrop = role === "ciso" || role === "committee";

  const { data: apprData } = acceptances.length
    ? await supabase
        .from("acceptance_approvals")
        .select("id, acceptance_id, level, approver_id, decision, note, decided_at")
        .in("acceptance_id", acceptances.map((a) => a.id))
    : { data: [] };
  const approvals = (apprData ?? []) as Approval[];

  const { data: findingData } = await supabase
    .from("findings")
    .select("id, assessment_id, item_position, control_code, title, description, answer, review, is_blocker, severity, origin, status, due_date, due_extended, closure_note, closed_at, created_at, risk_waiver_reason")
    .eq("vendor_id", id);
  const findings = (findingData ?? []) as Finding[];
  const openFindings = findings.filter((f) => f.status !== "encerrado");
  const { data: linkData } = findings.length
    ? await supabase.from("finding_risks").select("finding_id, risk_id").in("finding_id", findings.map((f) => f.id))
    : { data: [] };
  const findingLinks = (linkData ?? []) as FindingLink[];
  // 098: histórico (reabertura e exceção) e prorrogação esperando o CISO.
  const [{ data: evData }, { data: extData }] = await Promise.all([
    supabase.from("finding_events").select("id, finding_id, kind, before, after, note, created_by, created_at").eq("vendor_id", id).order("created_at", { ascending: false }),
    supabase.from("finding_extension_requests").select("id, finding_id, old_due, new_due, reason, requested_by").eq("vendor_id", id).eq("status", "pendente"),
  ]);
  // R3 (100): queda de tier esperando o CISO, ou a última recusa (some quando houver outro pedido).
  const { data: tierData } = await supabase
    .from("vendor_tier_requests")
    .select("id, from_tier, to_tier, before, after, reason, status, requested_by, requested_at, decided_by, decided_at, decision_note")
    .eq("vendor_id", id)
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const tierRequest = tierData as TierRequest | null;
  // R14 (101): tarefa do veto. A concluída aparece enquanto o veto estiver em vigor.
  const { data: vetoData } = await supabase
    .from("vendor_veto_tasks")
    .select("id, due_date, status, outcome, note, closed_by, closed_at")
    .eq("vendor_id", id)
    .neq("status", "cancelada")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const vetoTask = vetoData as VetoTask | null;
  const findingEvents = (evData ?? []) as FindingEvent[];
  const findingExtensions = (extData ?? []) as FindingExtension[];
  const { data: actionData } = await supabase
    .from("remediation_actions")
    .select(ACTION_COLUMNS)
    .eq("vendor_id", id);
  const actions = (actionData ?? []) as RemediationAction[];
  // 107: pedidos de outro prazo das ações deste fornecedor.
  const { data: proposalData } = await supabase
    .from("action_proposals")
    .select(`${PROPOSAL_COLUMNS}, remediation_actions!inner(vendor_id)`)
    .eq("kind", "prazo")
    .eq("remediation_actions.vendor_id", id);
  const proposals = (proposalData ?? []) as unknown as ActionProposal[];
  const { data: evidenceData } = await supabase
    .from("evidence_files")
    .select("id, action_id, file_name, size_bytes, sha256, created_at")
    .eq("vendor_id", id)
    .order("created_at");
  const evidenceFiles = (evidenceData ?? []) as EvidenceFile[];
  const { data: linkRow } = await supabase
    .from("vendor_action_links")
    .select("expires_at, last_used_at, created_at")
    .eq("vendor_id", id)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  const actionLink = (linkRow ?? null) as ActionLink;
  const freshPlanLink = (await cookies()).get("plano_link")?.value;
  // Contatos do portal (038): só analista, admin e Encarregado leem. Para os demais o banco
  // devolve lista vazia; a tela esconde o bloco para não dizer "nenhum contato" sem ser verdade.
  const showContacts = canReadVendorContacts(role);
  const { data: contactData } = await supabase
    .from("vendor_contacts")
    .select("id, name, email, active, user_id, last_login_at, deactivated_at")
    .eq("vendor_id", id)
    .order("active", { ascending: false })
    .order("created_at");
  const contacts = (contactData ?? []) as VendorContact[];
  const activeContacts = contacts.filter((c) => c.active);

  const { data: memberData } = await supabase.rpc("list_members");
  const members = (memberData ?? []) as Member[];
  const memberName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name ?? null;
  const riskOwners = members.filter((m) => m.role === "risk_owner" && m.is_active);

  const { data: area } = vendor.area_id
    ? await supabase.from("business_areas").select("id, name, manager_id").eq("id", vendor.area_id).maybeSingle()
    : { data: null };
  const { data: request } = vendor.request_id
    ? await supabase.from("vendor_requests").select("id, requester_id, business_need, created_at").eq("id", vendor.request_id).maybeSingle()
    : { data: null };
  const businessOwner = memberName(vendor.business_owner_id);
  // 101: sem dono ativo, o analista responde pela tarefa do veto (private.veto_owner).
  const donoAtivo = members.some((m) => m.user_id === vendor.business_owner_id && m.is_active);
  const canEdit = role === "admin" || role === "analyst";
  // Papel no tratamento (035): the Encarregado also edits it, through set_vendor_privacy_role.
  const canEditPrivacy = canEdit || role === "dpo";
  const { data: privacyRefs } = await supabase
    .from("vendors")
    .select("id, name, privacy_role, privacy_role_parent_id")
    .or(`privacy_role.in.(operador,suboperador),privacy_role_parent_id.eq.${id}`)
    .order("name");
  const refs = (privacyRefs ?? []) as { id: string; name: string; privacy_role: string | null; privacy_role_parent_id: string | null }[];
  const privacyParent = vendor.privacy_role_parent_id
    ? (refs.find((r) => r.id === vendor.privacy_role_parent_id) ?? null)
    : null;
  const suboperators = refs.filter((r) => r.privacy_role_parent_id === id);
  const operators = refs.filter((r) => r.id !== id && (r.privacy_role === "operador" || r.privacy_role === "suboperador"));
  // 106: open privacy risks of those operations. The function answers with the operation code only.
  const { data: privRisks, error: privRisksErr } = await supabase.rpc("vendor_privacy_risks", { p_vendor: id });
  if (privRisksErr) console.error("[vendor_privacy_risks]", privRisksErr.message);
  const riscosPrivacidade = (privRisks ?? []) as RiscoPrivacidade[];
  // ROPA operations this vendor takes part in (036). Only for roles that read the ROPA; RLS filters
  // again (risk owner sees only own area). null = the card shows nothing about the ROPA.
  let ropaOps: { id: string; code: string; name: string; status: string }[] | null = null;
  if (canSeeRopa(role)) {
    const { data: ops } = await supabase
      .from("processing_activity_vendors")
      .select("processing_activities(id, code, name, status)")
      .eq("vendor_id", id)
      .is("ended_at", null);
    ropaOps = ((ops ?? []) as unknown as { processing_activities: { id: string; code: string; name: string; status: string } | null }[])
      .map((o) => o.processing_activities)
      .filter((o): o is { id: string; code: string; name: string; status: string } => !!o)
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  // audit_log is readable by admin and auditor (RLS, 064). The others see a note instead.
  let audit: AuditRow[] = [];
  if (canReadAuditLog(role)) {
    const { data } = await supabase
      .from("audit_log")
      .select("id, at, actor_id, action, entity, before, after")
      .in("entity_id", [id, ...risks.map((r) => r.id), ...acceptances.map((a) => a.id), ...approvals.map((x) => x.id), ...findings.map((f) => f.id), ...actions.map((x) => x.id)])
      .order("at", { ascending: false })
      .limit(12);
    audit = (data ?? []) as AuditRow[];
  }

  const open = numbered.filter((r) => r.status !== "encerrado");
  const high = open.filter((r) => r.residual_score >= 10 && r.residual_score < 20).length;
  const crit = open.filter((r) => r.residual_score >= 20).length;
  const today = hojeISO();
  const decisionValid = !!decision && decision.verdict !== "vetado" && !!decision.valid_until && decision.valid_until >= today;
  // 041: em offboarding o banco só aceita "Encerrado" sem risco aberto ou em tratamento.
  const offboarding = vendor.status === "em_offboarding" || vendor.status === "encerrado";
  const blocking = open.filter((r) => r.status === "aberto" || r.status === "em_tratamento").length;
  const overdueRisks = open.filter((r) => r.status !== "aceito" && r.due_date && r.due_date < today).length;
  // A request past its validity cannot be signed (the database refuses it); the daily job marks it "vencido".
  const pending = acceptances.filter((a) => a.status === "pendente" && a.valid_until >= today);

  // UX-7 (item 16): etapas, próximo passo e abas. A regra fica em lib/vendors/etapas.ts.
  const ultimaConcluida = assessments.rows.find((r) => r.status === "concluido") ?? null;
  const entrada: EntradaFicha = {
    vendorId: id,
    ultima: assessments.rows[0] ?? null,
    decididaUltima: !!ultimaConcluida && decisoesCiclo.some((d) => d.assessment_id === ultimaConcluida.id),
    vigente: decision ? { verdict: decision.verdict, valid_until: decision.valid_until } : null,
    excecaoPendente: decisoesCiclo.some((d) => d.status === "pendente"),
    semTier: vendor.tier == null,
    achadosAbertos: openFindings.length,
    proximaReavaliacao: vendor.next_review_at,
    hoje: today,
    staff: canEdit,
    decide: role === "analyst",
  };
  const passos = etapas(entrada);
  const passo = proximoPasso(entrada);
  const ESTADO_TEXTO = { feito: "Concluído", agora: "Agora", depois: "Depois" } as const;
  const sev = (["critico", "alto", "medio", "baixo"] as const).map((s) => ({ s, n: openFindings.filter((f) => f.severity === s).length })).filter((x) => x.n > 0);
  const proximoAchado = [...openFindings].sort((a, b) => (a.due_date < b.due_date ? -1 : 1))[0] ?? null;
  const abas = [
    { id: "resumo", label: "Resumo" },
    { id: "avaliacoes", label: "Avaliações", count: assessments.rows.length },
    { id: "achados", label: "Achados", count: openFindings.length },
    { id: "riscos", label: "Riscos", count: open.length },
    { id: "privacidade", label: "Privacidade", count: riscosPrivacidade.length || undefined },
    ...(showContacts ? [{ id: "contatos", label: "Contatos", count: activeContacts.length }] : []),
    { id: "historico", label: "Histórico" },
  ];

  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href="/painel/fornecedores" label="Voltar para fornecedores" />
          <Breadcrumbs items={[{ label: "Fornecedores", href: "/painel/fornecedores" }, { label: vendor.name }]} />
          <div data-tour="fornecedor" className="mt-1 rounded-lg flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                {vendor.name}
                {vendor.is_demo && <Badge variant="outline">DEMO</Badge>}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {[
                  vendor.service_category,
                  area && `Área ${area.name}`,
                  `Dono de negócio: ${businessOwner ?? "sem dono definido"}`,
                ]
                  .filter(Boolean)
                  .join(". ")}
                .
              </p>
            </div>
            <div className="flex flex-wrap items-start gap-2">
              {canEdit && (
                <Link href={`/painel/fornecedores/${id}/editar`} className={buttonVariants({ variant: "outline" })}>
                  <Pencil aria-hidden="true" /> Editar
                </Link>
              )}
              <details className="relative">
                <summary className={cn(buttonVariants({ variant: "outline" }), "list-none [&::-webkit-details-marker]:hidden")}>
                  Mais ações <ChevronDown aria-hidden="true" />
                </summary>
                <ul className="absolute right-0 z-30 mt-1 w-60 rounded-md border bg-card p-1 text-sm shadow-md">
                  <li>
                    <Link href={`/painel/fornecedores/${id}/perfil-risco`} className="flex items-center gap-2 rounded px-3 py-2 hover:bg-accent">
                      <Gauge className="size-4" aria-hidden="true" /> Perfil de risco
                    </Link>
                  </li>
                  <li>
                    <Link href={`/painel/fornecedores/${id}/rating-externo`} className="flex items-center gap-2 rounded px-3 py-2 hover:bg-accent">
                      <Globe className="size-4" aria-hidden="true" /> Nota externa
                    </Link>
                  </li>
                  {canEdit && (
                    <>
                      <li>
                        <Link href={`/painel/questionarios/montar?fornecedor=${id}`} className="flex items-center gap-2 rounded px-3 py-2 hover:bg-accent">
                          <Send className="size-4" aria-hidden="true" /> Enviar questionário
                        </Link>
                      </li>
                      <li>
                        <a href={`/painel/fornecedores/${id}?aba=riscos#novo-risco`} className="flex items-center gap-2 rounded px-3 py-2 hover:bg-accent">
                          <Plus className="size-4" aria-hidden="true" /> Registrar risco
                        </a>
                      </li>
                    </>
                  )}
                </ul>
              </details>
            </div>
          </div>
        </div>

        <FlashMessage ok={sp.ok} showError={sp.sec !== "tratamento"} />
        <AvisoSoEquipe aviso={sp.aviso} />

        <Card className="p-5">
          <h2 className="sr-only">Etapas do fornecedor</h2>
          <ol className="grid gap-4 sm:grid-cols-5">
            {passos.map((e) => (
              <li key={e.id} aria-current={e.estado === "agora" ? "step" : undefined} className="min-w-0">
                <span aria-hidden="true" className={cn("block h-1 rounded-full", e.estado === "depois" ? "bg-border" : "bg-primary")} />
                <span className="mt-2 block text-sm font-medium">{e.label}</span>
                <span className={cn("block text-xs", e.estado === "agora" ? "font-medium text-primary-text" : "text-muted-foreground")}>{ESTADO_TEXTO[e.estado]}</span>
              </li>
            ))}
          </ol>
        </Card>

        <section aria-labelledby="proximo-passo" className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-foreground p-5 text-background dark:border dark:border-primary dark:bg-card dark:text-foreground">
          <div className="min-w-0">
            <p className="text-xs font-medium opacity-80">Próximo passo</p>
            <h2 id="proximo-passo" className="mt-1 text-lg font-semibold">{passo.titulo}</h2>
            <p className="mt-1 text-sm opacity-90">{passo.texto}</p>
          </div>
          {passo.acao && (
            <Link href={passo.acao.href} className={buttonVariants()}>
              {passo.acao.label}
            </Link>
          )}
        </section>

        {offboarding && blocking > 0 && (
          <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
            {vendor.status === "encerrado"
              ? `Fornecedor encerrado com ${plural(blocking, "risco ainda aberto", "riscos ainda abertos")}, anterior à regra de offboarding. Encerre cada um com motivo e evidência.`
              : `Offboarding: para encerrar o fornecedor, trate ${plural(blocking, "risco aberto", "riscos abertos")}. Mitigue, peça aceite formal ou use "Encerrar risco" com motivo e evidência (ex.: certificado de destruição dos dados).`}{" "}
            <a href="#riscos" className="underline">Ver riscos</a>
          </p>
        )}

        {tierRequest && (tierRequest.status === "pendente" || (tierRequest.status === "recusado" && tierRequest.from_tier === vendor.tier)) && (
          <TierDrop
            pedido={tierRequest}
            quem={memberName}
            decide={role === "ciso" && tierRequest.requested_by !== userId ? decideTierDrop.bind(null, id, tierRequest.id) : undefined}
            cancela={tierRequest.requested_by === userId ? cancelTierDrop.bind(null, id, tierRequest.id) : undefined}
          />
        )}

        {vetoTask && (vetoTask.status === "aberta" || decision?.verdict === "vetado") && (
          <VetoTaskCard
            tarefa={vetoTask}
            hoje={today}
            dono={donoAtivo ? businessOwner : null}
            quem={memberName}
            emUso={vendor.status === "ativo" || vendor.status === "em_offboarding"}
            registra={(donoAtivo ? vendor.business_owner_id === userId : role === "analyst") ? closeVetoTask.bind(null, id, vetoTask.id) : undefined}
          />
        )}

        <Abas
          abas={abas}
          inicial={sp.aba ?? "resumo"}
          label="Seções do fornecedor"
          ancoras={ANCORA_ABA}
          paineis={{
            resumo: (
              <>
                <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
                  <Card className="p-5">
                    <h3 className="text-lg font-semibold">Classificação</h3>
                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground">Tier</dt>
                        <dd className="font-semibold">{vendor.tier ? `Tier ${vendor.tier}${vendor.tier_provisional ? " (provisório)" : ""}` : "Sem tiering"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Crítico</dt>
                        <dd className="font-semibold">{vendor.is_critical ? "Sim" : vendor.critical_suggested ? "Sugerido, falta confirmar" : vendor.tier == null ? "Falta classificar" : "Não"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Reavaliação</dt>
                        <dd className="font-semibold">{vendor.is_critical ? "Anual (crítico)" : vendor.tier ? ({ 1: "Anual", 2: "A cada 2 anos", 3: "A cada 3 anos" } as Record<number, string>)[vendor.tier] : "–"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Próxima</dt>
                        <dd className={cn("font-semibold", !!vendor.next_review_at && vendor.next_review_at < today && "text-destructive")}>{fmt(vendor.next_review_at)}</dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-xs text-muted-foreground">Situação</dt>
                        <dd className="font-semibold">{STATUS[vendor.status as keyof typeof STATUS]}</dd>
                      </div>
                    </dl>
                    {vendor.tier && (
                      <p className="mt-3 text-xs text-muted-foreground">
                        {TIER_LABEL[vendor.tier]}, {vendor.tier_score} pontos no tiering{vendor.tier === 1 && vendor.tier_score < 10 ? ", pelo piso de Tier 1 (dado sensível em escala ou acesso lógico)" : ""}.
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(vendor.status === "ativo" || vendor.status === "em_contratacao") && !decisionValid && (
                        <Badge variant="warning">{decision ? "Decisão vencida ou vetada: reavaliar" : "Sem decisão vigente"}</Badge>
                      )}
                      {vendor.integration_effective === "sim" && (
                        <Badge variant="outline" title={((vendor.integration_scenarios ?? []) as string[]).map((k) => INTEGRATION_SCENARIOS[k as keyof typeof INTEGRATION_SCENARIOS] ?? k).join(", ")}>
                          Integra com sistemas internos{vendor.integration_essential ? " (essencial)" : ""}
                        </Badge>
                      )}
                      {vendor.integration_effective === "nao_sei" && <Badge variant="warning">Integração entre sistemas em aberto</Badge>}
                      {vendor.integration_divergent && <Badge variant="warning">Integração divergente: analista × fornecedor</Badge>}
                      {vendor.solution_type && <Badge variant="outline">{SOLUTION_TYPES[vendor.solution_type as keyof typeof SOLUTION_TYPES]}</Badge>}
                      {((vendor.reg_flags ?? []) as string[]).map((f) => (
                        <Badge key={f} variant="outline">{REG_FLAG_SHORT[f] ?? f}</Badge>
                      ))}
                      {vendor.synthetic_tax_id && <Badge variant="outline">CNPJ fictício {vendor.synthetic_tax_id}</Badge>}
                    </div>
                  </Card>

                  <Card className="p-5">
                    <h3 className="text-lg font-semibold">Pontos abertos</h3>
                    {openFindings.length === 0 ? (
                      <p className="mt-3 text-sm text-muted-foreground">Nenhum achado aberto.</p>
                    ) : (
                      <>
                        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                          {sev.map(({ s, n }) => (
                            <li key={s} className="flex items-center gap-2">
                              <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", LEVEL_CLASS[s])}>{LEVEL_LABEL[s]}</span>
                              <span className="tabular-nums">{n}</span>
                            </li>
                          ))}
                        </ul>
                        {proximoAchado && (
                          <div className="mt-3 text-sm">
                            <p className="font-semibold">{proximoAchado.title}</p>
                            <p className={cn("text-xs", proximoAchado.due_date < today ? "font-medium text-destructive" : "text-muted-foreground")}>
                              Prazo {fmt(proximoAchado.due_date)}
                              {proximoAchado.due_date < today ? ", vencido" : ""}
                            </p>
                          </div>
                        )}
                      </>
                    )}
                    {/* <a>, não Link: na mesma página, o Link não troca a aba (padrão da UX-17g2). */}
                    <a href={`/painel/fornecedores/${id}?aba=achados`} className="mt-3 inline-block text-sm font-medium text-primary underline underline-offset-4">
                      Ver achados
                    </a>
                  </Card>

                  <Card className="p-5">
                    <h3 className="text-lg font-semibold">Dados pessoais</h3>
                    <dl className="mt-3 space-y-3 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground">Papel no tratamento</dt>
                        <dd className="font-semibold">
                          {vendor.privacy_role
                            ? (PRIVACY_ROLES[vendor.privacy_role as keyof typeof PRIVACY_ROLES]?.label ?? vendor.privacy_role)
                            : vendor.t_data_type === "pessoal" || vendor.t_data_type === "sensivel"
                              ? "Não classificado"
                              : "Não trata dado pessoal"}
                        </dd>
                        {vendor.privacy_role && vendor.privacy_role_at && (
                          <dd className="text-xs text-muted-foreground">
                            Definido por {memberName(vendor.privacy_role_by) ?? "carga de demonstração"}, em {dia(vendor.privacy_role_at)}
                          </dd>
                        )}
                      </div>
                      {ropaOps && (
                        <div>
                          <dt className="text-xs text-muted-foreground">Operações ligadas</dt>
                          <dd className="font-semibold">{ropaOps.length ? ropaOps.map((o) => o.code).join(", ") : "Nenhuma"}</dd>
                        </div>
                      )}
                    </dl>
                    <a href={`/painel/fornecedores/${id}?aba=privacidade`} className="mt-3 inline-block text-sm font-medium text-primary underline underline-offset-4">
                      Ver em Privacidade
                    </a>
                  </Card>
                </div>

                <Card className="flex flex-wrap items-start justify-between gap-4 p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden="true">
                      <UserRoundCheck className="size-4" />
                    </span>
                    <div className="text-sm">
                      <p className="text-xs text-muted-foreground">Dono de negócio</p>
                      <p className="font-semibold">{businessOwner ?? "Sem dono definido"}</p>
                      <p className="text-xs text-muted-foreground">
                        {vendor.owner_transferred_at
                          ? vendor.owner_change_reason
                          : request
                            ? `Herdado da solicitação de ${memberName(request.requester_id) ?? "contratação"} em ${fmt(request.created_at)}`
                            : area?.manager_id && area.manager_id === vendor.business_owner_id
                              ? `Gestor da área ${area.name}`
                              : vendor.owner_change_reason ?? (area ? `Área ${area.name}` : "Defina a área no cadastro")}
                      </p>
                      {vendor.owner_transferred_at && (
                        <Badge variant="warning" className="mt-2">
                          <ArrowRightLeft className="size-3" aria-hidden="true" /> Dono transferido em {fmt(vendor.owner_transferred_at)}: confirme ou troque
                        </Badge>
                      )}
                      {!vendor.business_owner_id && (
                        <p className="mt-2 text-xs font-medium text-destructive">Sem dono, os riscos novos ficam sem dono e não podem ser aceitos.</p>
                      )}
                    </div>
                  </div>
                  {canEdit && (
                    <details className="w-full text-sm sm:w-80">
                      <summary className="cursor-pointer text-primary">Trocar dono de negócio</summary>
                      <ActionForm action={setBusinessOwner.bind(null, id)} className="mt-2 space-y-2">
                        <Label htmlFor="business_owner_id" className="text-xs">Novo dono</Label>
                        <Select id="business_owner_id" name="business_owner_id" required defaultValue="">
                          <option value="" disabled>Escolha</option>
                          {riskOwners.filter((m) => m.user_id !== vendor.business_owner_id).map((m) => (
                            <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                          ))}
                        </Select>
                        <Label htmlFor="owner-reason" className="text-xs">Justificativa (vai para a trilha de auditoria)</Label>
                        <Textarea id="owner-reason" name="reason" required minLength={10} maxLength={500} />
                        <p className="text-xs text-muted-foreground">Os riscos já registrados mantêm o dono atual. Troque um a um se precisar.</p>
                        <Button type="submit" size="sm" variant="outline">Salvar dono</Button>
                      </ActionForm>
                    </details>
                  )}
                </Card>

                <Card id="criticidade" className="scroll-mt-6 p-5">
                  <h2 className="font-semibold">Criticidade</h2>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {Object.entries(CRITICALITY).map(([k, l]) => (
                      <li key={k} className="flex justify-between gap-3 border-b pb-1.5 last:border-0">
                        <span className="text-muted-foreground">{l}</span>
                        <span className="font-medium">{vendor[k] ? "Sim" : "Não"}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-sm">
                    Sugestão do sistema: <strong>{vendor.critical_suggested ? "crítico" : "não crítico"}</strong>
                    {vendor.critical_confirmed_at && (
                      <span className="text-muted-foreground"> · decisão humana em {fmt(vendor.critical_confirmed_at)}</span>
                    )}
                  </p>
                  {vendor.is_critical && !vendor.exit_plan && (
                    <p className="mt-2 text-sm font-medium text-destructive">Fornecedor crítico sem plano de saída.</p>
                  )}
                  {!vendor.exit_plan && open.some((r) => r.category === "concentracao") && (
                    <p className="mt-2 text-sm font-medium text-warning-text">Há risco de concentração em aberto, e o limite dele só vale com plano de saída.</p>
                  )}
                  <ActionForm action={setCritical.bind(null, id)} className={cn("mt-4 space-y-3 border-t pt-4", !canEdit && "hidden")}>
                    {vendor.is_critical ? (
                      <>
                        {/* R3 (100): desmarcar crítico é só do comitê; aqui a marca segue. */}
                        <input type="hidden" name="is_critical" value="on" />
                        <p className="text-sm font-medium">Fornecedor crítico</p>
                        <p className="text-xs text-muted-foreground">Só o comitê desmarca. Enquanto a marca valer, o comitê assina a decisão, a reavaliação é a cada 12 meses e os bloqueios de Tier 1 valem para ele.</p>
                      </>
                    ) : (
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input type="checkbox" name="is_critical" className="size-4" />
                        Fornecedor crítico (confirmado por mim)
                      </label>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="critical_justification">Justificativa (obrigatória ao mudar)</Label>
                      <Textarea id="critical_justification" name="critical_justification" defaultValue={vendor.critical_justification ?? ""} maxLength={1000} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="exit_plan">Plano de saída</Label>
                      <Textarea id="exit_plan" name="exit_plan" defaultValue={vendor.exit_plan ?? ""} maxLength={2000} placeholder="Alternativa, prazo de transição, devolução dos dados" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="executive_owner">Dono executivo</Label>
                      <Input id="executive_owner" name="executive_owner" defaultValue={vendor.executive_owner ?? ""} maxLength={120} />
                    </div>
                    <Button type="submit" variant="outline">Salvar criticidade</Button>
                  </ActionForm>
                  {vendor.is_critical && role === "committee" && (
                    <ActionForm action={uncheckCritical.bind(null, id)} className="mt-4 space-y-2 border-t pt-4">
                      <Label htmlFor="uncheck_justification">Desmarcar crítico (só o comitê)</Label>
                      <p id="uncheck-dica" className="text-xs text-muted-foreground">Pedido de decisão que já espera assinatura continua com o comitê.</p>
                      <Textarea id="uncheck_justification" aria-describedby="uncheck-dica" name="justification" required minLength={10} maxLength={1000} placeholder="Por que deixou de ser crítico (vai para a auditoria)" />
                      <Button type="submit" variant="outline">Desmarcar crítico</Button>
                    </ActionForm>
                  )}
                </Card>
              </>
            ),
            avaliacoes: (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Kpi
                    label="Perfil de risco"
                    value={decision ? `${decision.final_score ?? "–"} · ${decision.grade ?? "–"}` : "–"}
                    note={decision ? `${VERDICT_SHORT[decision.verdict] ?? decision.verdict}${decision.is_exception ? " (exceção)" : ""}${decision.valid_until ? (decision.valid_until < today ? ` · vencida em ${fmt(decision.valid_until)}` : ` · vale até ${fmt(decision.valid_until)}`) : ""}` : "sem decisão registrada"}
                    muted={!decision}
                    warn={decision?.verdict === "vetado"}
                  />
                  <Kpi
                    label="Nota externa"
                    value={lastScan?.score_total != null ? `${lastScan.score_total} · ${lastScan.grade}` : "–"}
                    note={lastScan ? `de fora, em ${fmt(lastScan.scanned_at)}` : "domínio não analisado"}
                    muted={!lastScan}
                  />
                </div>
                <OpenAssessmentBanner data={assessments} />
                <VendorAssessmentsCard data={assessments} vendorId={id} canSend={canEdit} />
              </>
            ),
            achados: (
              <>
                <FindingsSection
                  vendorId={id}
                  findings={findings}
                  links={findingLinks}
                  events={findingEvents}
                  extensions={findingExtensions}
                  risks={numbered}
                  canEdit={canEdit}
                  today={today}
                  actions={actions}
                  files={evidenceFiles}
                  members={members}
                  userId={userId}
                  canException={role === "ciso" || role === "committee"}
                  canExtend={role === "ciso"}
                  proposals={proposals}
                  canDecide={role === "analyst"}
                />

                <AvisoProvaRepetida provas={provas} />
                <ActionsSection
                  vendorId={id}
                  actions={actions}
                  files={evidenceFiles}
                  findings={findings
                    .filter((f) => f.status !== "encerrado" || actions.some((x) => x.finding_id === f.id))
                    .map((f) => ({ id: f.id, label: `Achado: ${f.title}` }))}
                  risks={numbered
                    .filter((r) => r.status !== "encerrado" || actions.some((x) => x.risk_id === r.id)) // só para dar nome às ações antigas
                    .map((r) => ({ id: r.id, label: `Risco #${r.n}: ${r.title}`, closed: r.status === "encerrado" }))}
                  members={members}
                  userId={userId}
                  isStaff={canEdit}
                  today={today}
                  link={actionLink}
                  freshLink={freshPlanLink}
                  proposals={proposals}
                  canDecide={role === "analyst"}
                />
              </>
            ),
            riscos: (
              <>
                {riscosPrivacidade.length > 0 && (
                  <p className="text-sm">
                    {riscosPrivacidade.length === 1 ? "Há também 1 risco de privacidade" : `Há também ${riscosPrivacidade.length} riscos de privacidade`} nas operações com este fornecedor.{" "}
                    <a href="?aba=privacidade#riscos-privacidade" className="font-medium text-primary-text underline underline-offset-2">Ver em Privacidade</a>
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Kpi label="Riscos abertos" value={String(open.length)} note={`${plural(high, "alto", "altos")} · ${plural(crit, "crítico", "críticos")}`} warn={crit > 0} />
                  <Kpi label="Riscos com prazo vencido" value={String(overdueRisks)} note="sem aceite formal" warn={overdueRisks > 0} />
                </div>
                <section id="riscos" aria-labelledby="riscos-title" className="grid scroll-mt-6 gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
                  <Card className="p-5">
                    <h2 id="riscos-title" className="mb-4 font-semibold">Matriz de risco</h2>
                    <RiskMatrix risks={open} />
                  </Card>

                  <Card className="rola-x relative overflow-x-auto p-5">
                    <h2 className="mb-3 font-semibold">Registro de riscos</h2>
                    <table className="w-full text-sm">
                      <caption className="sr-only">Riscos do fornecedor</caption>
                      <thead className="border-b text-left text-muted-foreground">
                        <tr>
                          <th scope="col" className="py-2 pr-2 font-medium">#</th>
                          <th scope="col" className="py-2 pr-2 font-medium">Risco</th>
                          <th scope="col" className="py-2 pr-2 font-medium">Inerente → residual · alvo</th>
                          <th scope="col" className="py-2 pr-2 font-medium">Resposta</th>
                          <th scope="col" className="py-2 pr-2 font-medium">Dono</th>
                          <th scope="col" className="py-2 font-medium">Prazo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {numbered.map((r) => {
                          const lvl = riskLevel(r.residual_score);
                          const acc = acceptances.find((a) => a.risk_id === r.id && (a.status === "pendente" || a.status === "aprovado"));
                          // Latest acceptance that lapsed (expired or invalidated): the risk is back for review.
                          const lapsed = !acc ? acceptances.find((a) => a.risk_id === r.id && (a.status === "vencido" || a.status === "invalidado")) : undefined;
                          return (
                            <tr key={r.id} id={`risco-${r.n}`} className={cn("scroll-mt-24 border-b align-top last:border-0 target:bg-accent/50", r.status === "encerrado" && "opacity-60")}>
                              <td className="py-2.5 pr-2 tabular-nums">{r.n}</td>
                              <td className="py-2.5 pr-2">
                                <span className="font-medium">{r.title}</span>
                                <span className="block text-xs text-muted-foreground">
                                  {RISK_CATEGORIES[r.category]} · {RISK_STATUS[r.status]}
                                </span>
                                {r.status === "encerrado" && r.closure_reason && (
                                  <span className="block max-w-64 text-xs text-muted-foreground">
                                    encerrado em {fmt(r.closed_at)}: {r.closure_reason}
                                    {r.closure_evidence ? ` · evidência: ${r.closure_evidence}` : ""}
                                    {closureFiles.filter((f) => f.risk_id === r.id).map((f) => (
                                      <a key={f.id} href={`/evidencia/${f.id}`} className="block text-primary underline" title={`SHA-256 ${f.sha256}`}>
                                        {f.file_name}
                                      </a>
                                    ))}
                                  </span>
                                )}
                                {canEdit && r.status !== "aceito" && r.status !== "encerrado" && !acc && !closing.has(r.id) && (() => {
                                  const rule = approvalRule(r.residual_score, vendor.is_critical);
                                  return r.risk_owner_id ? (
                                    <details className="mt-1 text-xs">
                                      <summary className="cursor-pointer text-primary">Pedir aceite formal</summary>
                                      <ActionForm action={requestAcceptance.bind(null, id, r.id)} className="mt-2 space-y-2">
                                        <p className="text-muted-foreground">
                                          Alçada: {rule.levels.map((l) => APPROVAL_LEVEL[l]).join(" + ")} · validade máxima {rule.months} meses. Acima do apetite da categoria, o banco exige o comitê (3 meses).
                                        </p>
                                        <Label htmlFor={`j-${r.id}`} className="text-xs">Justificativa (mín. 20 caracteres)</Label>
                                        <Textarea id={`j-${r.id}`} name="justification" required minLength={20} maxLength={2000} />
                                        <Label htmlFor={`c-${r.id}`} className="text-xs">Controles compensatórios e condições (mín. 20 caracteres)</Label>
                                        <Textarea id={`c-${r.id}`} name="compensating_controls" required minLength={20} maxLength={2000} placeholder="Ex.: contingência manual testada; revisão trimestral; multa contratual" />
                                        <ValidadeAceite id={`v-${r.id}`} prazo={r.due_date} />
                                        <Button type="submit" size="sm" variant="outline">Enviar para a alçada</Button>
                                      </ActionForm>
                                    </details>
                                  ) : (
                                    <span className="mt-1 block text-xs text-muted-foreground">Defina o dono para pedir aceite.</span>
                                  );
                                })()}
                              </td>
                              <td className="py-2.5 pr-2 tabular-nums">
                                <span className="whitespace-nowrap">
                                  <span className="text-muted-foreground">{r.inherent_score} → </span>
                                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_CLASS[lvl])}>
                                    {r.residual_score} · {LEVEL_LABEL[lvl]}
                                  </span>
                                </span>
                                {r.target_score != null && (
                                  <span className="block text-xs text-muted-foreground">alvo {r.target_score}{r.target_date ? ` até ${fmt(r.target_date)}` : ""}</span>
                                )}
                                {r.status !== "encerrado" && r.next_review_at && (
                                  <span className={cn("block text-xs", r.next_review_at < today ? "font-medium text-destructive" : "text-muted-foreground")}>
                                    revisar até {fmt(r.next_review_at)}
                                  </span>
                                )}
                                {(() => {
                                  const linked = findingLinks.filter((l) => l.risk_id === r.id).map((l) => findings.find((f) => f.id === l.finding_id));
                                  return r.status !== "encerrado" && linked.length > 0 && r.residual_score === r.inherent_score &&
                                    linked.every((f) => f && (f.status === "encerrado" || f.status === "descartado")) ? (
                                    <span className="block text-xs font-medium text-warning">achados corrigidos: reveja o residual</span>
                                  ) : null;
                                })()}
                                {r.last_review_note && (
                                  <span className="block max-w-56 text-xs text-muted-foreground">última revisão {fmt(r.last_reviewed_at)}: {r.last_review_note}</span>
                                )}
                                {(() => {
                                  const rr = riskReviews.find((q) => q.risk_id === r.id);
                                  return rr ? (
                                    <a href="#quedas" className="block max-w-56 text-xs font-medium text-warning">
                                      queda pendente: residual {rr.before_residual} → {rr.res_likelihood * rr.res_impact}, aguarda CISO ou comitê
                                    </a>
                                  ) : null;
                                })()}
                                {closing.has(r.id) && (
                                  <Link href={`/painel/riscos/${r.id}#decidir`} className="block max-w-56 text-xs font-medium text-warning">
                                    encerramento pedido, esperando assinatura
                                  </Link>
                                )}
                                {canEdit && r.status !== "encerrado" && !closing.has(r.id) && (
                                  <details className="mt-1 text-xs">
                                    <summary className="cursor-pointer text-primary">Revisar risco</summary>
                                    <ActionForm action={reviewRisk.bind(null, id, r.id)} className="mt-1 w-56 space-y-1">
                                      {/* 058 (C2.1): queda de dois níveis ou mais de 8 pontos vira pedido para CISO ou comitê. */}
                                      <p className="text-muted-foreground">Inerente (P × I)</p>
                                      <div className="flex gap-1">
                                        <Input name="likelihood" type="number" min={1} max={5} required defaultValue={r.likelihood} aria-label="Probabilidade inerente" className="h-8 text-xs" />
                                        <Input name="impact" type="number" min={1} max={5} required defaultValue={r.impact} aria-label="Impacto inerente" className="h-8 text-xs" />
                                      </div>
                                      <p className="text-muted-foreground">Residual (P × I, até o inerente)</p>
                                      <div className="flex gap-1">
                                        <Input name="residual_likelihood" type="number" min={1} max={5} required defaultValue={r.residual_likelihood} aria-label="Probabilidade residual" className="h-8 text-xs" />
                                        <Input name="residual_impact" type="number" min={1} max={5} required defaultValue={r.residual_impact} aria-label="Impacto residual" className="h-8 text-xs" />
                                      </div>
                                      <Select name="category" defaultValue={r.category in ACTIVE_RISK_CATEGORIES ? r.category : ""} aria-label="Categoria" className="h-8 text-xs">
                                        {!(r.category in ACTIVE_RISK_CATEGORIES) && <option value="">{RISK_CATEGORIES[r.category]} (manter)</option>}
                                        {Object.entries(ACTIVE_RISK_CATEGORIES).map(([k, l]) => (
                                          <option key={k} value={k}>{l}</option>
                                        ))}
                                      </Select>
                                      <p className="text-muted-foreground">Alvo (opcional) e data</p>
                                      <div className="flex gap-1">
                                        <Input name="target_likelihood" type="number" min={1} max={r.likelihood} defaultValue={r.target_likelihood ?? ""} aria-label="Probabilidade alvo" className="h-8 text-xs" />
                                        <Input name="target_impact" type="number" min={1} max={r.impact} defaultValue={r.target_impact ?? ""} aria-label="Impacto alvo" className="h-8 text-xs" />
                                      </div>
                                      <Input name="target_date" type="date" defaultValue={r.target_date ?? ""} aria-label="Data alvo" className="h-8 text-xs" />
                                      <Input name="note" required minLength={10} maxLength={1000} placeholder="O que mudou (vai para a auditoria)" aria-label="Nota da revisão" className="h-8 text-xs" />
                                      <p className="text-muted-foreground">Queda de dois níveis, de mais de 8 pontos ou que entra no limite aceito vai para CISO ou comitê aprovar.</p>
                                      <Button type="submit" size="sm" variant="outline">Registrar revisão</Button>
                                    </ActionForm>
                                  </details>
                                )}
                                {canEdit && r.status !== "encerrado" && !closing.has(r.id) && !riskReviews.some((q) => q.risk_id === r.id) && (
                                  <details className="mt-1 text-xs">
                                    <summary className="cursor-pointer text-primary">Encerrar risco</summary>
                                    {/* 097: o banco exige motivo e prova, e só fecha com as assinaturas do aceite. */}
                                    <CloseRiskForm vendorId={id} riskId={r.id} />
                                  </details>
                                )}
                              </td>
                              <td className="py-2.5 pr-2">
                                {RESPONSES[r.response]}
                                {acc && (
                                  <span className="block text-xs text-muted-foreground">
                                    {acc.status === "pendente" ? `aceite pendente (pedido até ${fmt(acc.valid_until)})` : `aceito até ${fmt(acc.valid_until)}`}
                                  </span>
                                )}
                                {lapsed && r.status === "aberto" && (
                                  <span className="block text-xs font-medium text-warning">
                                    {lapsed.status === "vencido" ? "aceite vencido: revisar" : "aceite invalidado (risco piorou): revisar"}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 pr-2">
                                {memberName(r.risk_owner_id) ?? r.owner_name ?? "–"}
                                {r.owner_transferred_at && r.status !== "encerrado" && (
                                  <span className="block text-xs font-medium text-warning">transferido em {fmt(r.owner_transferred_at)}</span>
                                )}
                                {canEdit && r.status !== "encerrado" && r.status !== "aceito" && (
                                  <details className="mt-1 text-xs">
                                    <summary className="cursor-pointer text-primary">{r.risk_owner_id ? "Trocar" : "Definir dono"}</summary>
                                    <ActionForm action={setRiskOwner.bind(null, id, r.id)} className="mt-1 w-48 space-y-1">
                                      <label htmlFor={`o-${r.id}`} className="sr-only">Dono do risco</label>
                                      <Select id={`o-${r.id}`} name="risk_owner_id" className="h-8 py-0 text-xs" required defaultValue="">
                                        <option value="" disabled>Escolha</option>
                                        {riskOwners.filter((m) => m.user_id !== r.risk_owner_id).map((m) => (
                                          <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                                        ))}
                                      </Select>
                                      {r.risk_owner_id && (
                                        <Input name="reason" required minLength={10} maxLength={500} placeholder="Justificativa" aria-label="Justificativa da troca" className="h-8 text-xs" />
                                      )}
                                      <Button type="submit" size="sm" variant="outline">Salvar</Button>
                                    </ActionForm>
                                  </details>
                                )}
                              </td>
                              <td className={cn("whitespace-nowrap py-2.5 tabular-nums", r.status !== "aceito" && r.status !== "encerrado" && r.due_date && r.due_date < today && "font-medium text-destructive")}>
                                {fmt(r.due_date)}
                              </td>
                            </tr>
                          );
                        })}
                        {numbered.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-muted-foreground">Nenhum risco registrado.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </Card>
                </section>

                {riskReviews.length > 0 && (
                  <Card id="quedas" className="scroll-mt-6 space-y-3 p-5">
                    <div>
                      <h2 className="font-semibold">Quedas de risco aguardando aprovação</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Queda de dois níveis, de mais de 8 pontos ou que põe o risco dentro do limite aceito só vale com CISO ou comitê. Até lá o risco não muda. Quem pediu não aprova.
                      </p>
                    </div>
                    {riskReviews.map((q) => {
                      const r = numbered.find((x) => x.id === q.risk_id);
                      const after = q.res_likelihood * q.res_impact;
                      return (
                        <div key={q.id} className="space-y-2 rounded-lg border p-4 text-sm">
                          <p>
                            <span className="font-medium">#{r?.n} {r?.title}</span> · inerente {q.before_inherent} → {q.likelihood * q.impact} · residual{" "}
                            {q.before_residual} ({LEVEL_LABEL[riskLevel(q.before_residual)]}) → {after} ({LEVEL_LABEL[riskLevel(after)]})
                            {r && q.category !== r.category ? ` · categoria → ${ACTIVE_RISK_CATEGORIES[q.category as keyof typeof ACTIVE_RISK_CATEGORIES] ?? q.category}` : ""}
                          </p>
                          <p className="text-muted-foreground">{q.note}</p>
                          <p className="text-xs text-muted-foreground">Pedido por {memberName(q.requested_by) ?? "–"} em {fmt(q.requested_at)}</p>
                          {canApproveDrop && q.requested_by !== userId ? (
                            <form className="space-y-2">
                              <Input name="note" required minLength={10} maxLength={1000} placeholder="Justificativa (vai para a auditoria)" aria-label="Justificativa" className="h-8" />
                              <div className="flex gap-2">
                                <Button type="submit" formAction={approveRiskReview.bind(null, id, q.id, true)} size="sm">Aprovar queda</Button>
                                <Button type="submit" formAction={approveRiskReview.bind(null, id, q.id, false)} size="sm" variant="outline">Recusar</Button>
                              </div>
                            </form>
                          ) : (
                            <p className="text-xs text-muted-foreground">Aguardando CISO ou comitê.</p>
                          )}
                        </div>
                      );
                    })}
                  </Card>
                )}

                {pending.length > 0 && (
                  <Card id="aceites" className="scroll-mt-6 space-y-3 p-5">
                    <h2 className="font-semibold">Aceites aguardando a alçada</h2>
                    <p className="text-sm text-muted-foreground">
                      Baixo e moderado: dono do risco. Alto: dono + CISO. Crítico ou fornecedor crítico: dono + comitê. Quem registrou o
                      risco ou pediu o aceite não assina, e ninguém assina dois níveis. O banco garante as regras.
                    </p>
                    {pending.map((a) => {
                      const r = numbered.find((x) => x.id === a.risk_id);
                      const mine = a.requested_by === userId || r?.created_by === userId;
                      const signedByMe = approvals.some((x) => x.acceptance_id === a.id && x.approver_id === userId);
                      return (
                        <div key={a.id} className="space-y-3 rounded-lg border p-4">
                          <div>
                            <p className="text-sm">
                              <span className="font-medium">#{r?.n} {r?.title}</span> · residual {r?.residual_score} · válido até {fmt(a.valid_until)}
                            </p>
                            <p className="mt-1 text-sm text-muted-foreground">{a.justification}</p>
                            <p className="mt-1 text-xs text-muted-foreground">Pedido por {memberName(a.requested_by) ?? "carga de demonstração"}</p>
                          </div>
                          <ol className="grid gap-2 sm:grid-cols-2">
                            {a.required_levels.map((level) => {
                              const sig = approvals.find((x) => x.acceptance_id === a.id && x.level === level);
                              const canSign =
                                !sig && !mine && !signedByMe &&
                                ((level === "owner" && r?.risk_owner_id === userId) || (level !== "owner" && role === level));
                              return (
                                <li key={level} className="rounded-md border p-3 text-sm">
                                  <p className="font-medium">{APPROVAL_LEVEL[level]}</p>
                                  {sig ? (
                                    <p className="text-xs text-muted-foreground">
                                      {sig.decision === "aprovado" ? "Aprovado" : "Rejeitado"} por {memberName(sig.approver_id) ?? "–"} em {fmt(sig.decided_at)}
                                    </p>
                                  ) : canSign ? (
                                    <Link href={`/painel/riscos/aceites?id=${a.id}`} className="text-sm font-medium text-primary-text underline underline-offset-2">
                                      Falta você: ver e assinar
                                    </Link>
                                  ) : (
                                    <p className="text-xs text-muted-foreground">
                                      Aguardando{level === "owner" && r?.risk_owner_id ? `: ${memberName(r.risk_owner_id) ?? "dono do risco"}` : ""}
                                    </p>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      );
                    })}
                  </Card>
                )}

                {canEdit && (
                <Card id="novo-risco" className="scroll-mt-6 p-5">
                  <h2 className="font-semibold">Registrar risco</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Probabilidade × impacto de 1 a 5. O residual considera os controles existentes e não pode ser maior que o inerente.
                  </p>
                  <ActionForm action={addRisk.bind(null, id)} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="title">Risco</Label>
                      <Input id="title" name="title" required minLength={3} maxLength={200} placeholder="Ex.: chave de API sem rotação" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="category">Categoria</Label>
                      <Select id="category" name="category" required>
                        {Object.entries(ACTIVE_RISK_CATEGORIES).map(([k, l]) => (
                          <option key={k} value={k}>{l}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="response">Resposta</Label>
                      <Select id="response" name="response">
                        <option value="tratar">Tratar</option>
                        <option value="transferir">Transferir</option>
                        <option value="evitar">Evitar</option>
                      </Select>
                    </div>
                    <Scale id="likelihood" label="Probabilidade inerente" />
                    <Scale id="impact" label="Impacto inerente" />
                    <Scale id="residual_likelihood" label="Probabilidade residual" />
                    <Scale id="residual_impact" label="Impacto residual" />
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="existing_controls">Controles existentes</Label>
                      <Textarea id="existing_controls" name="existing_controls" maxLength={2000} aria-describedby="controles-ajuda" />
                      <p id="controles-ajuda" className="text-xs text-muted-foreground">
                        Obrigatório quando o residual é menor que o inerente. Se o residual entrar no limite aceito ou cair muito, o risco nasce com a nota do inerente e o CISO ou o comitê decide a nota menor.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="risk_owner_id">Dono do risco</Label>
                      <Select id="risk_owner_id" name="risk_owner_id" defaultValue="">
                        <option value="">{businessOwner ? `Herdar do fornecedor: ${businessOwner}` : "Herdar do fornecedor (sem dono)"}</option>
                        {riskOwners.map((m) => (
                          <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="due_date">Prazo</Label>
                      <Input id="due_date" name="due_date" type="date" />
                    </div>
                    <div className="flex justify-end sm:col-span-2 lg:col-span-4">
                      <Button type="submit">Registrar risco</Button>
                    </div>
                  </ActionForm>
                </Card>
                )}
              </>
            ),
            privacidade: (
              <>
              {riscosPrivacidade.length > 0 && (
                <Card id="riscos-privacidade" className="scroll-mt-6 p-5">
                  <h2 className="font-semibold">Risco de privacidade nas operações com este fornecedor</h2>
                  <p className="mt-1 text-sm text-muted-foreground">O risco é da operação de tratamento (ROPA), e não entra na contagem de riscos do fornecedor. Quem decide sobre o fornecedor também vê este aviso.</p>
                  <RiscosDaOperacao itens={riscosPrivacidade} />
                </Card>
              )}
              <PrivacyRoleCard
                action={setPrivacyRole.bind(null, id)}
                role={vendor.privacy_role}
                parent={privacyParent && { id: privacyParent.id, name: privacyParent.name }}
                note={vendor.privacy_role_note}
                setAt={vendor.privacy_role_at}
                dataType={vendor.t_data_type}
                suboperators={suboperators.map((r) => ({ id: r.id, name: r.name }))}
                operators={operators.map((r) => ({ id: r.id, name: r.name }))}
                canEdit={canEditPrivacy}
                ropaOps={ropaOps}
                showError={sp.sec === "tratamento"}
                saved={sp.ok === "papel_tratamento"}
              />
              </>
            ),
            contatos: showContacts ? (
              <ContactsCard vendorId={id} contacts={contacts} canEdit={canEdit} isDemo={Boolean(vendor.is_demo)} />
            ) : null,
            historico: (
              <Card id="historico" className="scroll-mt-6 p-5">
                <h2 className="font-semibold">Histórico (trilha de auditoria)</h2>
                {!canReadAuditLog(role) ? (
                  <p className="mt-3 text-sm text-muted-foreground">A trilha de auditoria é visível apenas para administradores e auditores.</p>
                ) : audit.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">Sem registros.</p>
                ) : (
                  <ol className="mt-3 space-y-2 text-sm">
                    {audit.map((e) => (
                      <li key={e.id} className="border-b pb-2 last:border-0">
                        <span className="font-medium">{describe(e)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {diaHora(e.at)} · {e.actor_id ? (e.actor_id === userId ? "você" : memberName(e.actor_id) ?? "outro usuário") : "carga de demonstração"}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>
            ),
          }}
        />
      </div>
    </AppShell>
  );
}

/** Links antigos da ficha (#âncora em e-mails, avisos e outras telas) e a aba de cada um (UX-7). */
const ANCORA_ABA: Record<string, string> = {
  "dono-negocio": "resumo",
  criticidade: "resumo",
  avaliacoes: "avaliacoes",
  achados: "achados",
  plano: "achados",
  riscos: "riscos",
  quedas: "riscos",
  aceites: "riscos",
  "novo-risco": "riscos",
  tratamento: "privacidade",
  contatos: "contatos",
  historico: "historico",
};

const VERDICT_SHORT: Record<string, string> = {
  aprovado: "Aprovado",
  condicional_b: "Aprovação condicional B",
  condicional_a: "Aprovação condicional A",
  vetado: "Vetado",
};

function Kpi({ label, value, note, warn, muted }: { label: string; value: string; note: string; warn?: boolean; muted?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums", warn && "text-destructive", muted && "text-muted-foreground")}>{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </Card>
  );
}

function Scale({ id, label }: { id: string; label: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} name={id} defaultValue="3">
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </Select>
    </div>
  );
}

const ENTITY: Record<string, string> = {
  vendors: "Fornecedor",
  vendor_risks: "Risco",
  risk_acceptances: "Aceite de risco",
  acceptance_approvals: "Assinatura de aceite",
};
const IGNORE = new Set(["owner_transferred_at", "updated_at", "tier_score", "critical_confirmed_at", "critical_confirmed_by", "decided_at", "decided_by"]);

const FIELD: Record<string, string> = {
  risk_owner_id: "dono do risco",
  business_owner_id: "dono de negócio",
  area_id: "área",
  status: "status",
  is_critical: "crítico",
};

function describe(e: AuditRow): string {
  const what = ENTITY[e.entity] ?? e.entity;
  const title = (e.after?.title ?? e.before?.title ?? "") as string;
  if (e.action === "INSERT") return `${what} criado${title ? `: ${title}` : ""}`;
  if (e.action === "DELETE") return `${what} excluído${title ? `: ${title}` : ""}`;
  const changed = Object.keys(e.after ?? {}).filter(
    (k) => !IGNORE.has(k) && JSON.stringify(e.after?.[k]) !== JSON.stringify(e.before?.[k]),
  );
  if (e.entity === "risk_acceptances" && e.after?.status) return `Aceite ${e.after.status}`;
  const reason = changed.includes("owner_change_reason") && e.after?.owner_change_reason ? ` · motivo: ${e.after.owner_change_reason}` : "";
  const fields = changed.filter((k) => k !== "owner_change_reason").map((k) => FIELD[k] ?? k);
  return `${what} alterado${title ? ` (${title})` : ""}: ${fields.slice(0, 4).join(", ") || "sem mudança visível"}${reason}`;
}
