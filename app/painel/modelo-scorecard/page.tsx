import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { requireStaff } from "@/lib/vendors/session";
import { DOMAIN, GRADE_CLASS, ROLE_LABEL, VERDICT_CLASS, VERDICT_EXTRA_LABEL } from "@/lib/vendors/labels";
import {
  bandRanges,
  domainRows,
  lastChange,
  modelChecks,
  weightDistribution,
  shortHash,
  type ModelControl,
  type ScoreBand,
  type ScoreDomain,
  type ScoreVerdict,
} from "@/lib/vendors/scorecard-model";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FlashMessage } from "@/components/vendors/flash";
import { ModelProposalForm } from "@/components/scorecard/model-proposal-form";
import { PARAM_LABEL, PROPOSAL_STATUS, modelDiff, type ModelConfig } from "@/lib/vendors/model-proposal";
import { cancelModelProposal, decideModel, reviewModel } from "./actions";
import { LogoutButton } from "../LogoutButton";
import { ActionForm } from "@/components/ui/action-form";
import { plural } from "@/lib/plural";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Modelo do scorecard" };

type Blocker = { id: string; reason: string; tier_max: number | null; only_sensitive: boolean; active: boolean; updated_at?: string | null };

const DIMENSION: Record<string, string> = { seguranca: "Segurança", privacidade: "Privacidade" };
const pct = (n: number) => `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

type Proposal = {
  id: string; base_version: string; changes: unknown; config: ModelConfig; config_sha256: string; reason: string; status: string;
  proposed_by: string; proposed_by_name: string | null; proposed_at: string; decided_by_name: string | null; decided_at: string | null;
  decision_note: string | null; approved_version: string | null;
};
type ModelVersion = { version: string; config: ModelConfig; config_sha256: string; status: string; note: string; valid_from: string; valid_to: string | null; approved_at: string | null };

const VERDICT_SHORT: Record<string, string> = { aprovado: "Aprovado", condicional_b: "Condicional B", condicional_a: "Condicional A", vetado: "Vetado" };
const diffLabel = (section: string, key: string) =>
  section === "domains" ? `Peso de ${DOMAIN[key] ?? key}` : section === "grades" ? `Conceito ${key} a partir de` : section === "params" ? PARAM_LABEL[key] ?? key : `${VERDICT_SHORT[key] ?? key} a partir de`;
// Sempre no horário de Brasília: a página é montada no servidor (UTC). Achado da homologação da 067.
const TZ = "America/Sao_Paulo";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TZ }) : "–");

/**
 * Configurações › Modelo do scorecard (fatia 2.1 do ROADMAP, decisão D1).
 * Mostra o modelo que o banco usa hoje no cálculo (migração 018) e confere as regras; leitura para todo
 * membro pelo RLS (is_member). Desde a 065 (2.2) mostra a versão vigente e confere o hash. Desde a 067
 * (2.4) o CISO propõe versão nova e o comitê aprova ou recusa aqui; o banco confere papel, MFA,
 * segregação e regras. A trava contra mudança direta no banco vem na 2.5.
 */
export default async function ModeloScorecardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role, userId } = await requireStaff();

  const [{ data: dm }, { data: gr }, { data: vd }, { data: bl }, { data: ct }, { data: org }] = await Promise.all([
    supabase.from("score_domains").select("*"),
    supabase.from("score_grades").select("id, min_score, updated_at"),
    supabase.from("score_verdicts").select("id, label, rank, min_score, requires_plan, updated_at"),
    supabase.from("score_blockers").select("id, reason, tier_max, only_sensitive, active, updated_at").order("id"),
    supabase.from("controls").select("code, title, domain, weight, active"),
    // "*" (e não a lista de colunas): a tela segue de pé se a migração 056 ainda não rodou no ambiente.
    supabase.from("org_settings").select("*").maybeSingle(),
  ]);
  // Migração 057 (C1.5): decisões vigentes que a regra atual mudaria, no escopo de quem vê (erro = migração ainda não rodou).
  const { data: driftData } = await supabase.rpc("decisions_rule_drift");
  const drift = (driftData ?? []) as {
    decision_id: string; vendor_id: string; vendor_name: string; assessment_id: string; decided_at: string;
    decision_rule: string | null; current_rule: string; computed_then: string; computed_now: string | null;
    verdict_changes: boolean; reviewed_outcome: string | null;
  }[];

  // Migração 065 (D1 2.2): versão vigente, hash registrado x hash de hoje e decisões por situação.
  // Erro = a 065 ainda não rodou no ambiente: a tela segue sem o quadro da versão.
  const { data: statusData } = await supabase.rpc("scorecard_model_status");
  const model = ((statusData ?? []) as {
    version: string; registered_sha256: string; current_sha256: string; matches: boolean; valid_from: string; note: string;
    decisions_total: number; decisions_unversioned: number; decisions_hash_mismatch: number;
  }[])[0];

  // Migração 067 (D1 2.4): propostas e histórico de versões. Erro = a 067 ainda não rodou: a tela segue sem o fluxo.
  const [{ data: prData, error: prErr }, { data: mvData }] = await Promise.all([
    supabase.from("scorecard_model_proposals")
      .select("id, base_version, changes, config, config_sha256, reason, status, proposed_by, proposed_by_name, proposed_at, decided_by_name, decided_at, decision_note, approved_version")
      .order("proposed_at", { ascending: false }).limit(20),
    supabase.from("scorecard_models").select("version, config, config_sha256, status, note, valid_from, valid_to, approved_at").order("valid_from", { ascending: false }),
  ]);
  const flowReady = !prErr;
  const proposals = (prData ?? []) as Proposal[];
  const versions = (mvData ?? []) as ModelVersion[];
  const pending = proposals.find((p) => p.status === "pendente");
  const vigente = versions.find((v) => v.status === "vigente");
  const byVersion = new Map(proposals.filter((p) => p.approved_version).map((p) => [p.approved_version as string, p]));
  const canPropose = flowReady && role === "ciso" && !pending && !!vigente && !!model?.matches;

  // Migração 071 (D1 2.7): última revisão do modelo vigente (versão nova ou revisão sem mudança pelo comitê).
  // Erro = a 071 ainda não rodou: a tela segue sem o quadro da revisão.
  const [{ data: lastReviewAt, error: lrErr }, { data: rvData }] = await Promise.all([
    supabase.rpc("scorecard_model_last_review"),
    supabase.from("scorecard_model_reviews").select("version, note, reviewed_by_name, reviewed_at").order("reviewed_at", { ascending: false }).limit(1),
  ]);
  const reviewReady = !lrErr && typeof lastReviewAt === "string";
  const lastReview = ((rvData ?? []) as { version: string; note: string; reviewed_by_name: string | null; reviewed_at: string }[]).find((r) => r.version === vigente?.version);
  const reviewDue = reviewReady ? new Date(new Date(lastReviewAt as string).setFullYear(new Date(lastReviewAt as string).getFullYear() + 1)) : null;
  const reviewLate = !!reviewDue && reviewDue.getTime() < Date.now();
  const canReview = reviewReady && role === "committee" && !pending && !!model?.matches;

  const domains = (dm ?? []) as ScoreDomain[];
  const grades = (gr ?? []) as ScoreBand[];
  const verdicts = (vd ?? []) as ScoreVerdict[];
  const blockers = (bl ?? []) as Blocker[];
  const controls = (ct ?? []) as ModelControl[];
  const evidenceMin = (org?.evidence_min_pct as number | undefined) ?? null;
  // Migração 056 (C1.4): desconto, cobertura mínima e domínios críticos.
  const simDiscount = (org?.sim_sem_evidencia_score as number | undefined) ?? null;
  const coverageMin = (org?.coverage_min_pct as number | undefined) ?? null;
  const criticalDomains = (dm ?? []).filter((d) => (d as { critical?: boolean }).critical).map((d) => DOMAIN[(d as ScoreDomain).id] ?? (d as ScoreDomain).id);

  const vl = (k: string) => verdicts.find((v) => v.id === k)?.label.split(" (")[0] ?? VERDICT_EXTRA_LABEL[k] ?? k;
  const rows = domainRows(domains, controls);
  const dist = weightDistribution(controls);
  const checks = modelChecks(domains, grades, verdicts, controls);
  const changed = lastChange(domains, grades, verdicts, blockers);
  const byDimension = (d: string) => domains.filter((x) => x.dimension === d).reduce((s, x) => s + x.weight, 0);
  const allOk = checks.every((c) => c.ok);
  const empty = domains.length === 0;

  return (
    <AppShell active="/painel/modelo-scorecard" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Modelo do scorecard" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Modelo do scorecard</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Os pesos, as faixas e os bloqueios que o sistema usa hoje para calcular a nota, o conceito e o veredito sugerido de cada
            fornecedor. A decisão final continua humana: o analista revisa e o aprovador assina.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {changed ? `Última mudança no modelo: ${new Date(changed).toLocaleString("pt-BR", { timeZone: TZ })}.` : "Sem data de mudança registrada."}
          </p>
        </div>

        {model && (
          <Card className={cn("p-5 text-sm", !model.matches && "border-destructive/40 bg-destructive/5")}>
            <h2 className="font-semibold">Versão do modelo</h2>
            <p className="mt-1">
              Versão vigente <span className="font-semibold">{model.version}</span>, desde {new Date(model.valid_from).toLocaleDateString("pt-BR", { timeZone: TZ })}.
              Hash registrado <code className="rounded bg-muted px-1">{shortHash(model.registered_sha256)}</code>.
            </p>
            {model.matches ? (
              <p className="mt-1 text-success">✓ O modelo em uso hoje é exatamente o da versão registrada.</p>
            ) : (
              <p className="mt-1 font-medium text-destructive">
                ✗ O modelo em uso hoje (hash <code>{shortHash(model.current_sha256)}</code>) não confere com a versão registrada: alguém mexeu
                nos pesos, faixas, vereditos, bloqueios ou parâmetros direto no banco. As decisões novas saem marcadas.
              </p>
            )}
            <p className="mt-2 text-muted-foreground">{model.note}</p>
            {reviewReady && reviewDue && (
              <div className="mt-3 border-t pt-3">
                <p className={cn(reviewLate ? "font-medium text-destructive" : "text-muted-foreground")}>
                  Última revisão do comitê: {new Date(lastReviewAt as string).toLocaleDateString("pt-BR", { timeZone: TZ })}
                  {lastReview ? ` (sem mudança, por ${lastReview.reviewed_by_name ?? "comitê"}: ${lastReview.note})` : " (aprovação desta versão)"}.{" "}
                  {reviewLate
                    ? `Revisão vencida desde ${reviewDue.toLocaleDateString("pt-BR", { timeZone: TZ })}: o indicador TPRM-11 está vermelho.`
                    : `Próxima revisão até ${reviewDue.toLocaleDateString("pt-BR", { timeZone: TZ })}.`}
                </p>
                {canReview && (
                  <ActionForm action={reviewModel} className="mt-2 flex flex-wrap items-center gap-2">
                    <Input name="note" required minLength={10} maxLength={1000} placeholder="Parecer da revisão (mínimo 10 caracteres)" className="h-9 w-96" aria-label="Parecer da revisão" />
                    <Button type="submit" size="sm" variant="outline">Registrar revisão sem mudança</Button>
                  </ActionForm>
                )}
              </div>
            )}
            <p className="mt-2 text-muted-foreground">
              Decisões no seu escopo: {model.decisions_total}. Anteriores ao versionamento: {model.decisions_unversioned}. Com modelo que não
              conferia: {model.decisions_hash_mismatch}. Cada decisão nova grava a versão, o hash e o modelo inteiro na foto.
            </p>
          </Card>
        )}

        <FlashMessage ok={sp.ok} />

        {flowReady ? (
          <Card id="proposta" className="space-y-4 p-5">
            <div>
              <h2 className="font-semibold">Mudar o modelo</h2>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                O CISO propõe uma versão nova com o motivo; o comitê aprova ou recusa, e quem propôs nunca decide. Aprovada, ela passa a valer
                para as decisões seguintes; as decisões já gravadas guardam a versão que usaram. Mudança direta no banco é recusada.
              </p>
            </div>

            {pending && vigente && (
              <div className="rounded-md border border-warning/40 bg-warning/5 p-4 text-sm">
                <p className="font-medium">Proposta aguardando o comitê</p>
                <p className="mt-1 text-muted-foreground">
                  Proposta por {pending.proposed_by_name ?? "CISO"} em {when(pending.proposed_at)}, a partir da versão {pending.base_version}.
                </p>
                <p className="mt-2"><span className="font-medium">Motivo:</span> {pending.reason}</p>
                <table className="mt-3 w-full max-w-xl text-sm">
                  <caption className="sr-only">O que muda na proposta</caption>
                  <thead className="border-b text-left text-muted-foreground">
                    <tr><th scope="col" className="py-1 pr-3 font-medium">Item</th><th scope="col" className="py-1 pr-3 text-right font-medium">Hoje</th><th scope="col" className="py-1 text-right font-medium">Proposto</th></tr>
                  </thead>
                  <tbody>
                    {modelDiff(vigente.config, pending.config).map((r) => (
                      <tr key={r.section + r.key} className="border-b last:border-0">
                        <td className="py-1 pr-3">{diffLabel(r.section, r.key)}</td>
                        <td className="py-1 pr-3 text-right tabular-nums">{r.from}</td>
                        <td className="py-1 text-right font-medium tabular-nums">{r.to}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-muted-foreground">Hash do modelo proposto: <code>{shortHash(pending.config_sha256)}</code>.</p>
                {role === "committee" && pending.proposed_by !== userId && (
                  <form className="mt-3 flex flex-wrap items-center gap-2">
                    <Input name="note" required minLength={10} maxLength={1000} placeholder="Parecer do comitê (mínimo 10 caracteres)" className="h-9 w-80" aria-label="Parecer do comitê" />
                    <Button type="submit" size="sm" formAction={decideModel.bind(null, pending.id, true)}>Aprovar versão nova</Button>
                    <Button type="submit" size="sm" variant="outline" formAction={decideModel.bind(null, pending.id, false)}>Recusar</Button>
                  </form>
                )}
                {role === "ciso" && pending.proposed_by === userId && (
                  <ActionForm action={cancelModelProposal.bind(null, pending.id)} className="mt-3 flex flex-wrap items-center gap-2">
                    <Input name="note" required minLength={10} maxLength={1000} placeholder="Por que cancelar (mínimo 10 caracteres)" className="h-9 w-72" aria-label="Motivo do cancelamento" />
                    <Button type="submit" size="sm" variant="outline">Cancelar proposta</Button>
                  </ActionForm>
                )}
                {role !== "committee" && !(role === "ciso" && pending.proposed_by === userId) && (
                  <p className="mt-3 text-xs text-muted-foreground">Só o comitê aprova ou recusa.</p>
                )}
              </div>
            )}

            {canPropose && vigente && <ModelProposalForm current={vigente.config} />}
            {!pending && role !== "ciso" && (
              <p className="text-sm text-muted-foreground">Nenhuma proposta pendente. Só o CISO propõe versão nova.</p>
            )}
            {!pending && role === "ciso" && model && !model.matches && (
              <p className="text-sm text-destructive">O modelo em uso não confere com a versão vigente. Acerte isso antes de propor uma versão nova.</p>
            )}
          </Card>
        ) : (
          <Card className="border-warning/40 bg-warning/5 p-4 text-sm" role="note">
            <p className="font-medium">Tela só de leitura</p>
            <p className="mt-1 text-muted-foreground">
              O fluxo de proposta pelo CISO e aprovação pelo comitê ainda não está ligado neste ambiente. Fale com o dono da plataforma.
            </p>
          </Card>
        )}

        {empty ? (
          <Card className="p-5 text-sm text-muted-foreground">Nenhum peso encontrado. O modelo ainda não foi configurado neste ambiente: fale com o dono da plataforma.</Card>
        ) : (
          <>
            <Card className="p-5">
              <h2 className="font-semibold">Conferência do modelo</h2>
              <ul className="mt-3 space-y-1 text-sm">
                {checks.map((c) => (
                  <li key={c.text} className={cn("flex items-start gap-2", c.ok ? "text-success" : "text-destructive")}>
                    <span aria-hidden>{c.ok ? "✓" : "✗"}</span>
                    <span>
                      <span className="sr-only">{c.ok ? "Certo: " : "Problema: "}</span>
                      {c.text}
                    </span>
                  </li>
                ))}
              </ul>
              {!allOk && (
                // Só a régua única pendente não estraga a nota: a letra fica desalinhada do veredito (achado da homologação da 2.4b).
                <p className={cn("mt-3 text-sm", checks.slice(0, 4).every((c) => c.ok) ? "text-muted-foreground" : "text-destructive")}>
                  {checks.slice(0, 4).every((c) => c.ok)
                    ? "A nota e o veredito seguem certos; só a letra do conceito ainda usa outra régua. Proponha uma versão alinhada."
                    : "O modelo tem problema. A nota dos fornecedores pode não fazer sentido até isso ser corrigido."}
                </p>
              )}
            </Card>

            <Card className="rola-x relative overflow-x-auto p-5">
              <h2 className="font-semibold">Peso por domínio</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Segurança soma {byDimension("seguranca")} e Privacidade soma {byDimension("privacidade")}. Dentro de cada domínio, cada
                controle pesa pela sua criticidade (1 a 5). Domínio sem pergunta respondida sai da conta e os pesos restantes são
                redistribuídos.
              </p>
              <table className="mt-3 w-full text-sm">
                <caption className="sr-only">Peso de cada domínio no cálculo da nota</caption>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Domínio</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Dimensão</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Peso</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Participação</th>
                    <th scope="col" className="py-2 font-medium">Controles ativos</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className="border-b align-top last:border-0">
                      <td className="py-2 pr-3 font-medium">{DOMAIN[d.id] ?? d.id}</td>
                      <td className="py-2 pr-3">{DIMENSION[d.dimension] ?? d.dimension}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{d.weight}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{pct(d.share)}</td>
                      <td className="py-2">
                        {d.controls.length === 0 ? (
                          <span className="text-muted-foreground">nenhum</span>
                        ) : (
                          <details>
                            <summary className="cursor-pointer">{plural(d.controls.length, "controle", "controles")}</summary>
                            <ul className="mt-1 space-y-0.5 text-xs">
                              {d.controls.map((c) => (
                                <li key={c.code}>
                                  <span className="font-mono">{c.code}</span> · {c.title} · peso {c.weight}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted-foreground">
                Criticidade dos controles ativos:{" "}
                {([5, 4, 3, 2, 1] as const).map((w, i) => (
                  <span key={w}>
                    {i > 0 && " · "}peso {w}: {dist[w]}
                  </span>
                ))}
                .
              </p>
            </Card>

            <div className="grid gap-6 md:grid-cols-2 [&>*]:min-w-0">
              <Card className="p-5">
                <h2 className="font-semibold">Faixas de conceito</h2>
                <ul className="mt-3 space-y-1 text-sm">
                  {bandRanges(grades).map((g) => (
                    <li key={g.id} className="flex items-center gap-2">
                      <Badge className={cn("border-transparent", GRADE_CLASS[g.id])}>{g.id}</Badge>
                      <span className="tabular-nums">
                        {g.min_score} a {g.max}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card className="p-5">
                <h2 className="font-semibold">Faixas de veredito sugerido</h2>
                <ul className="mt-3 space-y-1 text-sm">
                  {bandRanges(verdicts).map((v) => (
                    <li key={v.id} className="flex flex-wrap items-center gap-2">
                      <Badge className={cn("border-transparent", VERDICT_CLASS[v.id])}>{v.label}</Badge>
                      <span className="tabular-nums">
                        {v.min_score} a {v.max}
                      </span>
                      {v.requires_plan && <span className="text-xs text-muted-foreground">exige plano de ação</span>}
                    </li>
                  ))}
                </ul>
                {evidenceMin !== null && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Confiança da nota: com menos de {evidenceMin}% das respostas &quot;sim&quot; e &quot;parcial&quot; comprovadas pela evidência,
                    a confiança fica baixa e o scorecard pede diligência adicional.
                  </p>
                )}
                {simDiscount !== null && (
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                    <li>&quot;Sim&quot; com parecer &quot;só declara&quot; ou &quot;insuficiente&quot; vale {simDiscount}, não 100. A confiança baixa também limita o veredito: as duas punições são intencionais (uma pesa na nota, a outra no grau de certeza).</li>
                    {criticalDomains.length > 0 && (
                      <li>Domínios críticos ({criticalDomains.join(", ")}): abaixo de 25 em fornecedor Tier 1, veta; abaixo de 50, no máximo condicional A. A média dos outros domínios não compensa.</li>
                    )}
                    {coverageMin !== null && (
                      <li>Inconclusivo: sem resposta que pontua, com menos de {coverageMin}% do peso respondido com nota (N/A não pontua), ou com domínio crítico sem nota em Tier 1 (N/A de pergunta de entrada aceito pelo analista conta como "não se aplica", não como sem nota). Só cabe vetado até completar.</li>
                    )}
                    <li>A faixa compara a nota exata, sem arredondar: 85,9 não atinge 86. A nota exibida é truncada.</li>
                  </ul>
                )}
              </Card>
            </div>

            <Card className="rola-x relative overflow-x-auto p-5">
              <h2 className="font-semibold">Bloqueios</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Falha num controle de bloqueio leva o veredito sugerido a vetado, qualquer que seja a nota. Falha é &quot;não&quot;, &quot;parcial&quot;,
                evidência insuficiente ou que contradiz, ou N/A recusado; controle de bloqueio não aceita N/A e, se faltar no questionário,
                conta como não avaliado.
              </p>
              {blockers.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Nenhum bloqueio cadastrado.</p>
              ) : (
                <table className="mt-3 w-full text-sm">
                  <caption className="sr-only">Controles que bloqueiam o veredito</caption>
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Controle</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Motivo</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Vale para</th>
                      <th scope="col" className="py-2 font-medium">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {blockers.map((b) => (
                      <tr key={b.id} className="border-b align-top last:border-0">
                        <td className="py-2 pr-3 font-mono">{b.id}</td>
                        <td className="py-2 pr-3">{b.reason}</td>
                        <td className="py-2 pr-3">
                          {b.tier_max ? `Tier 1${b.tier_max > 1 ? ` a ${b.tier_max}` : ""}` : "Todos os tiers"}
                          {b.only_sensitive && ", só com dado pessoal sensível"}
                        </td>
                        <td className="py-2">
                          {b.active ? <Badge variant="success">Ativo</Badge> : <Badge variant="outline">Inativo</Badge>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card className="rola-x relative overflow-x-auto p-5">
              <h2 className="font-semibold">Decisões afetadas pela regra atual</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Decisões vigentes tomadas em outra versão da regra, ou cujo veredito calculado hoje seria outro. A foto da decisão não muda: o
                analista confirma por escrito ou manda reavaliar, no perfil de risco do fornecedor.
              </p>
              {drift.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Nenhuma decisão vigente afetada.</p>
              ) : (
                <table className="mt-3 w-full text-sm">
                  <caption className="sr-only">Decisões vigentes afetadas pela regra atual da nota</caption>
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Fornecedor</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Regra da decisão</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Calculado na decisão</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Calculado hoje</th>
                      <th scope="col" className="py-2 font-medium">Revisão</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drift.map((d) => (
                      <tr key={d.decision_id} className="border-b align-top last:border-0">
                        <td className="py-2 pr-3">
                          <Link href={`/painel/fornecedores/${d.vendor_id}/perfil-risco?avaliacao=${d.assessment_id}`} className="text-primary hover:underline">{d.vendor_name}</Link>
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs">{d.decision_rule ?? "–"}</td>
                        <td className="py-2 pr-3">{vl(d.computed_then)}</td>
                        <td className={cn("py-2 pr-3", d.verdict_changes && "font-medium text-warning")}>{d.computed_now ? vl(d.computed_now) : "–"}</td>
                        <td className="py-2">{d.reviewed_outcome === "confirmada" ? "Confirmada" : d.reviewed_outcome === "reavaliar" ? "Reavaliar" : "Pendente"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </>
        )}

        {flowReady && versions.length > 0 && (
          <Card className="rola-x relative overflow-x-auto p-5">
            <h2 className="font-semibold">Histórico de versões</h2>
            <p className="mt-1 text-sm text-muted-foreground">Nenhuma versão se edita nem se apaga. Cada decisão aponta a versão que usou.</p>
            <table className="mt-3 w-full text-sm">
              <caption className="sr-only">Versões do modelo do scorecard</caption>
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Versão</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Vigência</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Proposta e aprovação</th>
                  <th scope="col" className="py-2 font-medium">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => {
                  const p = byVersion.get(v.version);
                  return (
                    <tr key={v.version} className="border-b align-top last:border-0">
                      <td className="py-2 pr-3">
                        <span className="font-semibold">{v.version}</span>{" "}
                        {v.status === "vigente" ? <Badge variant="success">Vigente</Badge> : <Badge variant="outline">Anterior</Badge>}
                        <div className="text-xs text-muted-foreground"><code>{shortHash(v.config_sha256)}</code></div>
                      </td>
                      <td className="py-2 pr-3 text-xs">{when(v.valid_from)} até {v.valid_to ? when(v.valid_to) : "hoje"}</td>
                      <td className="py-2 pr-3 text-xs">
                        {p ? (
                          <>Proposta por {p.proposed_by_name ?? "CISO"} ({when(p.proposed_at)}). Aprovada por {p.decided_by_name ?? "comitê"} ({when(p.decided_at)}): {p.decision_note}</>
                        ) : (
                          <span className="text-muted-foreground">Versão inicial, anterior ao fluxo de aprovação.</span>
                        )}
                      </td>
                      <td className="py-2 text-xs">{v.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {proposals.some((p) => p.status === "recusada" || p.status === "cancelada") && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer">Propostas que não viraram versão</summary>
                <ul className="mt-2 space-y-1 text-xs">
                  {proposals.filter((p) => p.status === "recusada" || p.status === "cancelada").map((p) => (
                    <li key={p.id}>
                      {when(p.proposed_at)} · {PROPOSAL_STATUS[p.status]} por {p.decided_by_name ?? "–"} em {when(p.decided_at)}: {p.decision_note}. Motivo da proposta: {p.reason}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>
        )}
      </div>
    </AppShell>
  );
}
