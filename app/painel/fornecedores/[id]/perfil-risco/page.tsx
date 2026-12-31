import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { soComite } from "@/lib/vendors/decisoes";
import { BackLink } from "@/components/app/back-link";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { AlertTriangle, Globe, Scale } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { ANSWER_LABEL, DECISION_STATUS, DOMAIN, EVIDENCE_REVIEW, GRADE_CLASS, LEVEL_LABEL, ROLE_LABEL, VERDICT_CLASS, VERDICT_EXTRA_LABEL, type RiskLevel } from "@/lib/vendors/labels";
import { fimDaValidade } from "@/lib/vendors/decision-sheet";
import { cn } from "@/lib/utils";
import { decisionModelLine, type DecisionModel } from "@/lib/vendors/scorecard-model";
import { LogoutButton } from "../../../LogoutButton";
import { decideVendor, reviewDecisionRule } from "../../risk-profile-actions";
import { dia, hojeISO, somarMeses } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { DecisionConfirm } from "@/components/vendors/decision-confirm";
import { DecisionContext } from "@/components/vendors/decision-context";
import { motivosTexto, QUADRO_VAZIO, seloVeredito, type QuadroDecisao } from "@/lib/vendors/quadro-decisao";
import { conclusao } from "@/lib/vendors/conclusao";
import { plural } from "@/lib/plural";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Perfil de risco" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmt = (d: string | null | undefined) => (d ? dia(d) : "–");

type VerdictCfg = { min: number; label: string; rank: number; requires_plan: boolean };
type Scorecard = {
  status: string;
  closed_at: string | null;
  tier: number | null;
  is_critical: boolean;
  final_score: number | null;
  security_score: number | null;
  privacy_score: number | null;
  grade: string | null;
  computed_verdict: string;
  blockers: { code: string; title: string; reason: string }[];
  /** Migração 056 (C1.4): nota exata (sem arredondar), piso por domínio crítico, cobertura e inconclusivo. */
  final_score_exact?: number | null;
  domain_floors?: { domain: string; score: number; effect: "veta" | "limita_condicional_a"; reason: string }[];
  scoring_coverage?: { pct: number; min_pct: number; scored_weight: number; total_weight: number };
  inconclusive_reasons?: string[];
  /** Migração 052: tier do questionário x tier atual do fornecedor. */
  tiering?: { assessment_tier: number | null; vendor_tier: number | null; outdated: boolean; rule: string };
  evidence: { with_evidence: number; comprova: number; so_declara: number; insuficiente: number; contradiz: number; nao_revisada: number; pct: number | null; min_pct: number };
  confidence: "alta" | "baixa" | null;
  domains: { domain: string; dimension: string; weight: number; score: number | null; scored: number; total: number; critical?: boolean; gate_na?: number }[];
  gaps: { position: number; code: string; title: string; domain: string; weight: number; answer: string; review: string | null; score: number }[];
  coverage: { code: string; name: string; total: number; covered: number; met: number }[];
  findings: { open: number; critico: number; alto: number; medio: number; baixo: number };
  risk: { open: number; max_residual: number | null; level: string | null };
  external: { domain: string; scanned_at: string; score: number | null; grade: string | null; findings: number } | null;
  divergences: { code: string | null; title: string; external: number | null }[];
  previous?: { assessment_id: string; closed_at: string; final_score: number | null; grade: string | null };
  config: { verdicts: Record<string, VerdictCfg>; grades: Record<string, number>; sim_sem_evidencia_score?: number; coverage_min_pct?: number };
};
/** Migração 057 (C1.5): linha de decisions_rule_drift(). */
type Drift = {
  decision_id: string;
  decision_rule: string | null;
  current_rule: string;
  computed_then: string;
  computed_now: string | null;
  verdict_changes: boolean;
  reviewed_outcome: string | null;
  reviewed_at: string | null;
};
type Decision = DecisionModel & {
  id: string;
  vendor_id: string;
  assessment_id: string;
  final_score: number | null;
  grade: string | null;
  computed_verdict: string;
  verdict: string;
  is_exception: boolean;
  justification: string;
  status: string;
  decided_by: string;
  decided_at: string;
  approved_by: string | null;
  approval_note: string | null;
  exception_valid_until: string | null;
  /** 099: por que pede assinatura; null em decisão anterior à regra. */
  approval_reasons: string[] | null;
  approved_by_name: string | null;
  valid_until: string | null; // 059 (C2.2): vale até a próxima reavaliação
};

export default async function PerfilRiscoPage({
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
  // Migração 051: só o analista decide; o admin administra o sistema, não aplica a régua de risco.
  const canDecide = role === "analyst";
  const approver = role === "ciso" || role === "committee";

  const { data: vendor } = await supabase.from("vendors").select("id, name").eq("id", id).maybeSingle();
  if (!vendor) notFound();
  const { data: asData } = await supabase
    .from("assessments")
    .select("id, status, closed_at, created_at")
    .eq("vendor_id", id)
    .in("status", ["em_revisao", "concluido"])
    .order("created_at", { ascending: false });
  const assessments = (asData ?? []) as { id: string; status: string; closed_at: string | null; created_at: string }[];
  const chosen = assessments.find((a) => a.id === sp.avaliacao) ?? assessments.find((a) => a.status === "concluido") ?? assessments[0];

  const shell = (children: ReactNode) => (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href={`/painel/fornecedores/${id}`} label="Voltar ao fornecedor" />
          <Breadcrumbs items={[{ label: "Fornecedores", href: "/painel/fornecedores" }, { label: vendor.name, href: `/painel/fornecedores/${id}` }, { label: "Perfil de risco" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Perfil de risco do fornecedor</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Junta as fontes num só lugar: a <strong>avaliação do questionário</strong> (o que o fornecedor declara), a <strong>qualidade da
            evidência</strong> (o quanto ele comprova) e a <strong>nota externa</strong> (o que se vê de fora). Mostra onde elas se contradizem, o
            veredito calculado e a decisão. Quem decide o veredito é a avaliação do questionário; a nota externa é um sinal de alerta.
          </p>
        </div>
        <FlashMessage ok={sp.ok} />
        {children}
      </div>
    </AppShell>
  );

  if (!chosen) {
    return shell(
      <Card className="p-5 text-sm text-muted-foreground">
        Ainda não há avaliação em revisão ou concluída para este fornecedor. Envie um questionário em{" "}
        <Link href="/painel/questionarios" className="text-primary-text underline underline-offset-2">Questionários</Link>.
      </Card>,
    );
  }

  const [{ data: sc, error: scErr }, { data: decData }, { data: driftData }] = await Promise.all([
    supabase.rpc("vendor_scorecard", { p_assessment: chosen.id }),
    supabase
      .from("vendor_decisions")
      .select("id, vendor_id, assessment_id, final_score, grade, computed_verdict, verdict, is_exception, justification, status, decided_by, decided_at, approved_by, approval_note, exception_valid_until, valid_until, approval_reasons, approved_by_name")
      .eq("vendor_id", id)
      .order("decided_at", { ascending: false }),
    // Migração 057 (C1.5): decisões vigentes que a regra atual mudaria (no escopo de quem vê).
    supabase.rpc("decisions_rule_drift"),
  ]);
  if (scErr || !sc) {
    console.error("[scorecard]", scErr?.message);
    return shell(<Card className="p-5 text-sm text-destructive">Não foi possível calcular o scorecard.</Card>);
  }
  const s = sc as Scorecard;
  // Migração 065 (D1 2.2): versão e hash do modelo em cada decisão. Consulta à parte: se a 065 ainda
  // não rodou no ambiente, a coluna não existe, o erro é ignorado e a tela segue sem a linha do modelo.
  const { data: modelData } = await supabase.from("vendor_decisions").select("id, model_version, config_sha256, model_hash_ok").eq("vendor_id", id);
  const modelById = new Map(((modelData ?? []) as (DecisionModel & { id: string })[]).map((m) => [m.id, m]));
  const decisions = ((decData ?? []) as Decision[]).map((d) => ({ ...d, ...modelById.get(d.id) }));
  const modelReady = modelData !== null;
  // Calendário de Brasília, igual ao banco (expire_vendor_decisions usa America/Sao_Paulo).
  const today = hojeISO();
  const expired = (d: Decision) =>
    d.status === "vigente" &&
    ((!!d.valid_until && d.valid_until < today) || (d.is_exception && !!d.exception_valid_until && d.exception_valid_until < today));
  const active = decisions.find((d) => d.assessment_id === chosen.id && (d.status === "vigente" || d.status === "pendente") && !expired(d));
  const drift = ((driftData ?? []) as Drift[]).find((r) => active && r.decision_id === active.id);
  const expiredNow = decisions.find((d) => d.assessment_id === chosen.id && expired(d));
  const { data: vcrit } = await supabase.from("vendors").select("is_critical, tier").eq("id", id).maybeSingle();
  // 099 (R2): o fornecedor inteiro, para quem decide ou assina.
  const { data: ctx, error: ctxErr } = await supabase.rpc("decision_context", { p_assessment: chosen.id });
  if (ctxErr) console.error("[decision_context]", ctxErr.message);
  const quadro = (ctx as QuadroDecisao | null) ?? QUADRO_VAZIO;
  // Mandatory controls (migration 031): a high score never hides a failed one. Missing function = older database: nothing shown.
  const { data: ms } = await supabase.rpc("mandatory_status", { p_assessment: chosen.id });
  const mandatoryOpen = ((ms ?? []) as { code: string; title: string; effect: string; result: string }[]).filter(
    (m) => m.result !== "atende" && m.result !== "aceito",
  );
  const mandatoryBlock = mandatoryOpen.filter((m) => m.effect === "eliminatorio");
  const mandatoryAccept = mandatoryOpen.filter((m) => m.effect !== "eliminatorio");
  // Mesma validade que decision_activate grava (100): crítico e Tier 1 12 meses, Tier 2 24, Tier 3 36.
  const mesesValidade = vcrit?.is_critical ? 12 : vcrit?.tier === 2 ? 24 : vcrit?.tier === 3 ? 36 : 12;
  const quemAprova = vcrit?.is_critical ? "do comitê" : "do CISO ou do comitê";
  const verdicts = Object.entries(s.config.verdicts).sort((a, b) => a[1].rank - b[1].rank);
  const vLabel = (k: string) => s.config.verdicts[k]?.label ?? VERDICT_EXTRA_LABEL[k] ?? k;
  const inconclusive = s.computed_verdict === "inconclusivo";
  const trend = s.previous?.final_score != null && s.final_score != null ? s.final_score - s.previous.final_score : null;
  const lowConfidence = s.confidence === "baixa" && (s.grade === "A" || s.grade === "B");
  const curto = (k: string) => vLabel(k).split(" (")[0];
  // Quando o banco só aceita "vetado" (decide_vendor, 052/056/072), a tela já sugere e avisa.
  const soVetado = mandatoryBlock.length > 0
    ? "há controle obrigatório eliminatório não atendido"
    : mandatoryAccept.length > 0
      ? "há controle obrigatório sem aceite formal de risco aprovado"
      : inconclusive
      ? "a avaliação é inconclusiva"
      : s.tiering?.outdated
        ? "o questionário é de outro tier"
        : undefined;
  // UX-7b (item 22, página 15): a conclusão vem primeiro; a conta que levou a ela vem depois.
  const topo = conclusao({
    calculado:
      mandatoryBlock.length > 0
        ? "Vetado (controle obrigatório)"
        : mandatoryAccept.length > 0
          ? `${curto(s.computed_verdict)}, só com aceite formal`
          : curto(s.computed_verdict),
    nota: s.final_score,
    conceito: s.grade,
    bloqueios: s.blockers.length + mandatoryBlock.length,
    achadosAbertos: s.findings.open,
    concluida: chosen.status === "concluido",
    avaliacaoHref: `/painel/avaliacoes/${chosen.id}`,
    decisao: active
      ? {
          veredito: curto(active.verdict),
          status: active.status === "vigente" ? "vigente" : "pendente",
          excecao: active.is_exception,
          valeAte: active.valid_until ? dia(active.valid_until) : null,
          fichaHref: `/painel/fornecedores/${id}/decisoes/${active.id}`,
          minha: active.decided_by === userId,
        }
      : null,
    quemAprova: active?.status === "pendente" && soComite({ is_critical: vcrit?.is_critical, approval_reasons: active.approval_reasons }) ? "do comitê" : quemAprova,
    decide: canDecide,
    aprova: approver,
    revisa: role === "analyst" || role === "admin",
  });

  return shell(
    <>
      <section
        aria-labelledby="conclusao"
        className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-foreground p-5 text-background dark:border dark:border-primary dark:bg-card dark:text-foreground"
      >
        <div className="min-w-0">
          <p className="text-xs font-medium opacity-80">{topo.rotulo}</p>
          <h2 id="conclusao" className="mt-1 text-lg font-semibold">{topo.titulo}</h2>
          <p className="mt-1 text-sm opacity-90">{topo.texto}</p>
        </div>
        {topo.acao && (
          <Link href={topo.acao.href} className={buttonVariants()}>
            {topo.acao.label}
          </Link>
        )}
      </section>

      {assessments.length > 1 && (
        <form className="flex flex-wrap items-end gap-2" method="get">
          <div className="space-y-1">
            <Label htmlFor="avaliacao" className="text-xs">Ciclo de avaliação</Label>
            <Select id="avaliacao" name="avaliacao" defaultValue={chosen.id} className="w-72">
              {assessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.status === "concluido" ? `Concluída em ${fmt(a.closed_at)}` : `Em revisão (aberta em ${fmt(a.created_at)})`}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" size="sm" variant="outline">Ver</Button>
        </form>
      )}

      {/* Headline: three sources side by side */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="flex flex-col items-center gap-2 p-6 text-center">
          <p className="text-xs text-muted-foreground">Avaliação do questionário · o que declara</p>
          <p className="text-5xl font-semibold tabular-nums">{s.final_score ?? "–"}</p>
          {s.grade && <span className={cn("rounded-full px-3 py-0.5 text-sm font-semibold", GRADE_CLASS[s.grade])}>Conceito {s.grade}</span>}
          <p className="text-xs text-muted-foreground">Segurança {s.security_score ?? "–"} · Privacidade {s.privacy_score ?? "–"}</p>
          {trend !== null && (
            <p className={cn("text-xs font-medium", trend < 0 ? "text-destructive" : trend > 0 ? "text-success" : "text-muted-foreground")}>
              {trend === 0 ? "Igual ao ciclo anterior" : `${trend > 0 ? "+" : ""}${trend} pontos vs. ciclo anterior (${s.previous?.final_score})`}
            </p>
          )}
        </Card>
        <Card className="flex flex-col items-center gap-2 p-6 text-center">
          <p className="text-xs text-muted-foreground">Qualidade da evidência · o que comprova</p>
          <p className="text-5xl font-semibold tabular-nums">{s.evidence.pct != null ? `${s.evidence.pct}%` : "–"}</p>
          {s.confidence && (
            <span className={cn("rounded-full px-3 py-0.5 text-sm font-semibold", s.confidence === "alta" ? "bg-success/12 text-success-text" : "bg-warning/15 text-warning-text")}>
              Confiança {s.confidence}
            </span>
          )}
          <p className="text-xs text-muted-foreground">
            {s.evidence.comprova} comprovam de {s.evidence.with_evidence} com evidência · mínimo {s.evidence.min_pct}%
          </p>
        </Card>
        <Card className="flex flex-col items-center gap-2 p-6 text-center">
          <p className="text-xs text-muted-foreground">Nota externa · o que se vê de fora</p>
          <p className="text-5xl font-semibold tabular-nums">{s.external?.score ?? "–"}</p>
          {s.external?.grade && <span className={cn("rounded-full px-3 py-0.5 text-sm font-semibold", GRADE_CLASS[s.external.grade])}>Conceito {s.external.grade}</span>}
          <p className="text-xs text-muted-foreground">
            {s.external ? `${s.external.domain} · ${fmt(s.external.scanned_at)}` : "Domínio não analisado"} ·{" "}
            <Link href={`/painel/fornecedores/${id}/rating-externo`} className="text-primary-text underline underline-offset-2">abrir</Link>
          </p>
        </Card>
      </div>

      {lowConfidence && (
        <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Nota alta com evidência fraca: confiança baixa. Peça diligência adicional antes de aprovar.
        </p>
      )}
      {s.divergences.length > 0 && (
        <Card className="space-y-2 border-warning/50 p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Globe className="size-4" aria-hidden="true" /> Contradições: declarado × visto de fora ({s.divergences.length})</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {s.divergences.map((d, i) => (
              <li key={i}>{d.title}{d.code && <span className="text-muted-foreground"> · {d.code}</span>}{d.external != null && <span className="text-muted-foreground"> · nota externa {d.external}</span>}</li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="font-semibold">Avaliação do questionário por domínio</h2>
          <p className="mb-3 text-xs text-muted-foreground">Nota de cada resposta: Sim 100, Parcial 50, Não 0, N/A fora; evidência que contradiz zera a pergunta.</p>
          <ul className="space-y-3">
            {s.domains.map((d) => (
              <li key={d.domain}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">
                    {DOMAIN[d.domain] ?? d.domain}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      {d.critical && "crítico · "}peso {d.weight} · {d.dimension === "privacidade" ? "privacidade" : "segurança"} · {d.scored}/{d.total} com nota
                    </span>
                  </span>
                  {/* 062: domínio só com N/A de pergunta de entrada aceito = não se aplica (não conta como sem nota) */}
                  <span className="tabular-nums">{d.score ?? (d.gate_na && d.gate_na >= d.total ? "não se aplica" : "N/A")}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={d.score ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={DOMAIN[d.domain] ?? d.domain}>
                  {d.score != null && (
                    <div className={cn("h-full rounded-full", d.score >= 80 ? "bg-primary" : d.score >= 50 ? "bg-warning" : "bg-destructive")} style={{ width: `${d.score}%` }} />
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="space-y-4 p-5">
          <div>
            <h2 className="flex items-center gap-2 font-semibold"><Scale className="size-4" aria-hidden="true" /> Veredito calculado</h2>
            <span className={cn("mt-2 inline-block rounded-full px-3 py-1 text-sm font-semibold", VERDICT_CLASS[s.computed_verdict], mandatoryOpen.length > 0 && "line-through opacity-60")}>{vLabel(s.computed_verdict)}</span>
            {mandatoryBlock.length > 0 ? (
              <span className={cn("ml-2 mt-2 inline-block rounded-full px-3 py-1 text-sm font-semibold", VERDICT_CLASS.vetado)}>Bloqueado: controle obrigatório</span>
            ) : mandatoryAccept.length > 0 ? (
              <span className="ml-2 mt-2 inline-block rounded-full bg-warning/15 px-3 py-1 text-sm font-semibold text-warning-text">Só aprova com aceite formal</span>
            ) : null}
          </div>
          {s.tiering?.outdated && (
            <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm" role="status">
              <p className="font-medium text-warning">Avaliação desatualizada</p>
              <p className="mt-1">
                O questionário foi do Tier {s.tiering.assessment_tier}, e o fornecedor agora é Tier {s.tiering.vendor_tier}. Para aprovar,
                reavalie com o questionário do tier atual; até lá, só cabe o veredito vetado.
              </p>
            </div>
          )}
          {mandatoryOpen.length > 0 && (
            <div className={cn("rounded-md border p-3 text-sm", mandatoryBlock.length > 0 ? "border-destructive/40 bg-destructive/5" : "border-warning/40 bg-warning/5")}>
              <p className={cn("font-medium", mandatoryBlock.length > 0 ? "text-destructive" : "text-warning")}>
                Controle obrigatório da empresa não atendido: a nota não basta
              </p>
              <ul className="mt-1 list-disc pl-5">
                {mandatoryBlock.map((m) => (
                  <li key={m.code}>{m.title} <span className="text-muted-foreground">({m.code}, eliminatório: {m.result === "nao_perguntado" ? "aprovado depois deste questionário, que não tem a pergunta; envie um questionário novo" : "só aprova com correção pelo fornecedor, ou veredito vetado"})</span></li>
                ))}
                {mandatoryAccept.map((m) => (
                  <li key={m.code}>{m.title} <span className="text-muted-foreground">({m.code}, exige aceite formal de risco pela alçada{m.result === "nao_perguntado" ? "; aprovado depois deste questionário, que não tem a pergunta: envie um questionário novo" : ""})</span></li>
                ))}
              </ul>
              <Link href={`/painel/avaliacoes/${chosen.id}#obrigatorios`} className="mt-1 inline-block text-xs text-primary hover:underline">Ver na avaliação</Link>
            </div>
          )}
          {inconclusive && (s.inconclusive_reasons?.length ?? 0) > 0 && (
            <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm" role="status">
              <p className="font-medium text-warning">Inconclusivo: não há base para a nota</p>
              <ul className="mt-1 list-disc pl-5">
                {s.inconclusive_reasons!.map((r) => <li key={r}>{r}</li>)}
              </ul>
              <p className="mt-1 text-xs text-muted-foreground">Devolva ao fornecedor para completar as respostas. Até lá, só cabe o veredito vetado.</p>
            </div>
          )}
          {(s.domain_floors?.length ?? 0) > 0 && (
            <div className={cn("rounded-md border p-3 text-sm", s.domain_floors!.some((f) => f.effect === "veta") ? "border-destructive/40 bg-destructive/5" : "border-warning/40 bg-warning/5")}>
              <p className={cn("font-medium", s.domain_floors!.some((f) => f.effect === "veta") ? "text-destructive" : "text-warning")}>Piso por domínio crítico: a média não compensa</p>
              <ul className="mt-1 list-disc pl-5">
                {s.domain_floors!.map((f) => (
                  <li key={f.domain}>
                    {DOMAIN[f.domain] ?? f.domain}: nota {f.score}.{" "}
                    <span className="text-muted-foreground">{f.effect === "veta" ? "Tier 1 abaixo de 25: veta." : "Abaixo de 50: no máximo condicional A (plano obrigatório)."}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {s.blockers.length > 0 && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="font-medium text-destructive">Regra de bloqueio: força o veto</p>
              <ul className="mt-1 list-disc pl-5">
                {s.blockers.map((b) => (
                  <li key={b.code}>{b.reason} <span className="text-muted-foreground">({b.code})</span></li>
                ))}
              </ul>
            </div>
          )}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {s.final_score_exact != null && (
              <>
                <dt className="text-muted-foreground">Nota exata</dt>
                <dd className="tabular-nums">{s.final_score_exact.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} <span className="text-xs text-muted-foreground">(compara sem arredondar)</span></dd>
              </>
            )}
            {s.scoring_coverage && (
              <>
                <dt className="text-muted-foreground">Cobertura pontuável</dt>
                <dd className={cn("tabular-nums", s.scoring_coverage.pct < s.scoring_coverage.min_pct && "text-warning")}>{s.scoring_coverage.pct}% <span className="text-xs text-muted-foreground">(mínimo {s.scoring_coverage.min_pct}%)</span></dd>
              </>
            )}
            <dt className="text-muted-foreground">Tier (inerente)</dt>
            <dd>{s.tier ? `Tier ${s.tier}` : "–"}{s.is_critical && " · fornecedor crítico"}</dd>
            <dt className="text-muted-foreground">Maior risco residual</dt>
            <dd>{s.risk.max_residual ?? "–"}{s.risk.level && ` (${(LEVEL_LABEL[s.risk.level as RiskLevel] ?? s.risk.level).toLowerCase()})`}</dd>
            <dt className="text-muted-foreground">Achados abertos</dt>
            <dd>{s.findings.open}{s.findings.open > 0 && ` (${plural(s.findings.critico, "crítico", "críticos")}, ${plural(s.findings.alto, "alto", "altos")})`}</dd>
          </dl>
          <p className="text-xs text-muted-foreground">
            Faixas: {verdicts.map(([k, v]) => `${v.label.split(" (")[0]} ≥ ${v.min}`).join(" · ")}
          </p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Principais lacunas</h2>
          {s.gaps.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma pergunta abaixo de 100.</p>
          ) : (
            <ul className="divide-y text-sm">
              {s.gaps.map((g) => (
                <li key={g.position} className="flex items-start justify-between gap-3 py-2">
                  <span>
                    <span className="block font-medium">{g.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {g.code} · {DOMAIN[g.domain] ?? g.domain} · peso {g.weight} · resposta {ANSWER_LABEL[g.answer] ?? g.answer}
                      {g.review && ` · evidência ${EVIDENCE_REVIEW[g.review]?.label.toLowerCase()}`}
                    </span>
                  </span>
                  <span className="tabular-nums font-semibold">{g.score}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Cobertura por framework</h2>
          <ul className="space-y-3">
            {s.coverage.map((c) => {
              const cov = c.total ? Math.round((c.covered / c.total) * 100) : 0;
              const met = c.total ? Math.round((c.met / c.total) * 100) : 0;
              return (
                <li key={c.code} className="text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{c.name}</span>
                    <span className="tabular-nums text-muted-foreground">coberto {cov}% · atendido <span className="font-medium text-foreground">{met}%</span></span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={met} aria-valuemin={0} aria-valuemax={100} aria-label={`Requisitos atendidos de ${c.name}`}>
                    <div className="h-full rounded-full bg-primary/30" style={{ width: `${cov}%` }}>
                      <div className="h-full rounded-full bg-primary" style={{ width: cov ? `${(met / cov) * 100}%` : "0%" }} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Evidência: {Object.entries(EVIDENCE_REVIEW).map(([k, v]) => `${v.label} ${s.evidence[k as keyof typeof s.evidence] ?? 0}`).join(" · ")} · Não revisada {s.evidence.nao_revisada}
          </p>
        </Card>
      </div>

      <Card id="decisao" className="space-y-4 p-5">
        <h2 className="font-semibold">Decisão</h2>
        {expiredNow && !active && (
          <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
            A decisão venceu em {fmt(expiredNow.valid_until ?? expiredNow.exception_valid_until)}. Faça a reavaliação e registre uma nova decisão.
          </p>
        )}
        {chosen.status === "concluido" && !ctxErr && (!active || active.status === "pendente") && (
          <DecisionContext q={quadro} vendorId={id} />
        )}
        {active ? (
          <>
            <DecisionCard d={active} vLabel={vLabel} modelReady={modelReady} />
            {drift && (
              <div className={cn("space-y-2 rounded-md border p-3 text-sm", drift.verdict_changes ? "border-warning/40 bg-warning/5" : "border-border")} role="status">
                <p className="font-medium">
                  {drift.verdict_changes ? "A regra nova da nota mudaria esta decisão" : "Decisão tomada em outra versão da regra"}
                </p>
                <p>
                  Decidida na regra {drift.decision_rule ?? "anterior"}, com veredito calculado {vLabel(drift.computed_then).split(" (")[0]}. Na regra
                  atual ({drift.current_rule}), o calculado é {vLabel(drift.computed_now ?? "-").split(" (")[0]}. A foto da decisão não muda; a revisão
                  fica registrada ao lado dela, na trilha.
                </p>
                {drift.reviewed_outcome ? (
                  <p className="text-muted-foreground">
                    Revisada em {fmt(drift.reviewed_at)}: {drift.reviewed_outcome === "confirmada" ? "decisão confirmada por escrito" : "fornecedor enviado para reavaliação"}.
                  </p>
                ) : canDecide ? (
                  <ActionForm action={reviewDecisionRule.bind(null, id, chosen.id, drift.decision_id)} className="grid gap-2 md:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="outcome" className="text-xs">Resultado da revisão</Label>
                      <Select id="outcome" name="outcome" required defaultValue="">
                        <option value="" disabled>Escolha</option>
                        <option value="confirmada">Confirmar a decisão (com o motivo)</option>
                        <option value="reavaliar">Reavaliar o fornecedor</option>
                      </Select>
                    </div>
                    <div className="space-y-1 md:col-span-2">
                      <Label htmlFor="rule-note" className="text-xs">Justificativa (mín. 10 caracteres)</Label>
                      <Textarea id="rule-note" name="note" required minLength={10} maxLength={2000} rows={2} />
                      <Button type="submit" size="sm" variant="outline">Registrar revisão</Button>
                    </div>
                  </ActionForm>
                ) : (
                  <p className="text-muted-foreground">Aguardando a revisão por escrito do analista.</p>
                )}
              </div>
            )}
          </>
        ) : canDecide && chosen.status === "concluido" ? (
          <ActionForm action={decideVendor.bind(null, id, chosen.id)} className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="verdict" className="text-xs">Veredito</Label>
              <Select id="verdict" name="verdict" defaultValue={soVetado ? "vetado" : s.computed_verdict} required>
                {verdicts.map(([k, v]) => (
                  <option key={k} value={k}>{v.label}{k === s.computed_verdict ? " (calculado)" : ""}</option>
                ))}
              </Select>
              <p className="text-xs text-muted-foreground">
                Mais brando que o calculado, ou com risco acima do limite, vira <strong>exceção</strong>, com validade de até 12 meses. Tier 1 e fornecedor crítico pedem assinatura. Aqui quem assina é {vcrit?.is_critical ? "o comitê" : "o CISO ou o comitê"}. Vetar vale na hora.
              </p>
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="justification" className="text-xs">Justificativa (mín. 10 caracteres)</Label>
              <Textarea id="justification" name="justification" required minLength={10} maxLength={2000} rows={3} />
              <DecisionConfirm
                fornecedor={vendor.name}
                nota={s.final_score}
                calculadoId={soVetado ? "vetado" : s.computed_verdict}
                calculadoLabel={topo.titulo}
                opcoes={verdicts.map(([k, v]) => ({ id: k, label: v.label, rank: v.rank }))}
                valeAte={dia(somarMeses(today, mesesValidade))}
                quemAprova={quemAprova}
                riscosAcima={quadro.risks_above.length}
                tier={vcrit?.tier ?? null}
                critico={!!vcrit?.is_critical}
                soVetado={soVetado}
              />
            </div>
          </ActionForm>
        ) : (
          <p className="text-sm text-muted-foreground">Sem decisão para este ciclo.</p>
        )}
        {active?.status === "pendente" && approver && active.decided_by !== userId && (
          // UX-8: aprovar e recusar ficam num lugar só, com o pedido inteiro ao lado.
          <Link href={`/painel/decisoes?aba=esperando&d=${active.id}`} className={buttonVariants({ size: "sm" })}>
            {active.is_exception ? "Aprovar ou recusar a exceção" : "Assinar ou recusar a decisão"}
          </Link>
        )}
        {active?.status === "pendente" && active.decided_by === userId && (
          <p className="text-xs text-muted-foreground">Segregação de funções: quem decidiu não assina a própria decisão.</p>
        )}

        {decisions.length > 0 && (
          <div className="rola-x relative overflow-x-auto">
            <h3 className="mb-2 text-sm font-medium">Histórico de decisões</h3>
            <table className="w-full text-sm">
              <caption className="sr-only">Histórico de decisões do fornecedor</caption>
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Data</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Nota (foto)</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Calculado</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Decidido</th>
                  <th scope="col" className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {decisions.map((d) => (
                  <tr key={d.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 tabular-nums"><Link href={`/painel/fornecedores/${id}/decisoes/${d.id}`} className="text-primary hover:underline" aria-label={`Ficha da decisão de ${fmt(d.decided_at)}`}>{fmt(d.decided_at)}</Link></td>
                    <td className="py-2 pr-3 tabular-nums">{d.final_score ?? "–"} {d.grade && `· ${d.grade}`}</td>
                    <td className="py-2 pr-3">{vLabel(d.computed_verdict).split(" (")[0]}</td>
                    <td className="py-2 pr-3">{seloVeredito(d.status, vLabel(d.verdict).split(" (")[0]).texto}{d.is_exception && " · exceção"}</td>
                    <td className="py-2">{DECISION_STATUS[d.status] ?? d.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>,
  );
}

function DecisionCard({ d, vLabel, modelReady = false }: { d: Decision; vLabel: (k: string) => string; modelReady?: boolean }) {
  const selo = seloVeredito(d.status, vLabel(d.verdict));
  return (
    <div className="space-y-2 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded-full px-3 py-1 font-semibold", selo.neutro ? "bg-muted text-foreground" : VERDICT_CLASS[d.verdict])}>{selo.texto}</span>
        <span className="text-muted-foreground">{DECISION_STATUS[d.status]}</span>
        {d.is_exception && <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-text">Exceção · calculado {vLabel(d.computed_verdict).split(" (")[0]}</span>}
      </p>
      {(d.approval_reasons?.length ?? 0) > 0 && <p className="text-muted-foreground">Pede assinatura porque {motivosTexto(d.approval_reasons!)}.</p>}
      <p>{d.justification}</p>
      {d.approval_note && <p className="text-muted-foreground">{d.status === "pendente" ? "Situação" : "Assinatura"}: {d.approval_note}</p>}
      {d.exception_valid_until && <p className="text-muted-foreground">Exceção válida até {dia(d.exception_valid_until)}.</p>}
      {d.valid_until && <p className="text-muted-foreground">Decisão vale até {dia(d.valid_until)} ({fimDaValidade(d)}).</p>}
      <p className="text-xs text-muted-foreground">Foto da nota no momento da decisão: {d.final_score ?? "–"} · conceito {d.grade ?? "–"}. Mudanças de pesos depois não alteram esta decisão.</p>
      <p className="text-xs">
        <Link href={`/painel/fornecedores/${d.vendor_id}/decisoes/${d.id}`} className="text-primary hover:underline">Ver a ficha da decisão</Link>
      </p>
      {modelReady && (() => {
        const m = decisionModelLine(d);
        return <p className={cn("text-xs", m.tone === "warning" ? "font-medium text-warning" : "text-muted-foreground")}>{m.text}</p>;
      })()}
    </div>
  );
}
