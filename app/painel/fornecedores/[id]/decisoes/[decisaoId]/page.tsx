import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { BackLink } from "@/components/app/back-link";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Card } from "@/components/ui/card";
import { requireStaff } from "@/lib/vendors/session";
import { ANSWER_LABEL, ANY_REVIEW, DECISION_STATUS, DOMAIN, LEVEL_LABEL, ROLE_LABEL, VERDICT_CLASS, VERDICT_EXTRA_LABEL } from "@/lib/vendors/labels";
import { effectiveWeights, fimDaValidade, motivoDoVeto, personLine, sheetWarnings, type DecisionSheet } from "@/lib/vendors/decision-sheet";
import { shortHash } from "@/lib/vendors/scorecard-model";
import { DecisionContext } from "@/components/vendors/decision-context";
import { motivosTexto, quadroDaFoto, seloVeredito } from "@/lib/vendors/quadro-decisao";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../../../LogoutButton";
import { dia } from "@/lib/datas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ficha da decisão" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = (d: string | null | undefined) => (d ? dia(d) : "–");
const when = (d: string | null | undefined) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "–");
// UX-5, item 26: o mesmo nome de nível em todas as telas (LEVEL_LABEL).
const SEVERITY: Record<string, string> = LEVEL_LABEL;

type Snap = {
  final_score?: number | null;
  security_score?: number | null;
  privacy_score?: number | null;
  grade?: string | null;
  computed_verdict?: string;
  confidence?: string | null;
  evidence?: { pct: number | null; min_pct: number };
  scoring_coverage?: { pct: number; min_pct: number };
  blockers?: { code: string; title: string; reason: string }[];
  domain_floors?: { domain: string; score: number; reason: string; effect?: string }[];
  inconclusive_reasons?: string[];
  domains?: { domain: string; weight: number; score: number | null }[];
  gaps?: { position: number; code: string; answer: string; review: string | null }[];
  answers?: { position: number; code: string; domain: string; weight: number; answer: string | null; review: string | null }[];
  findings_open?: { code: string | null; title: string; severity: string; is_blocker: boolean; due_date: string; actions: number }[];
  findings?: { open: number };
  external?: { domain: string; scanned_at: string; score: number | null; grade: string | null } | null;
  config?: { rule_version?: string; verdicts?: Record<string, { label: string; min?: number }> };
  model?: { version: string | null; sha256: string; hash_ok: boolean };
  tiering?: { assessment_tier: number | null; vendor_tier: number | null };
};

/**
 * Ficha da decisão (fatia 2.3 do ROADMAP, migração 066). Tudo aqui sai da foto gravada na decisão
 * (`decision_sheet`), com o nome e o papel de quem decidiu e de quem aprovou na hora. O cálculo de hoje
 * aparece só no fim, como prévia. Leitura de todo membro com MFA, no escopo do fornecedor; nada grava.
 */
export default async function FichaDecisaoPage({ params }: { params: Promise<{ id: string; decisaoId: string }> }) {
  const { id, decisaoId } = await params;
  if (!UUID.test(id) || !UUID.test(decisaoId)) notFound();
  const { supabase, name, role } = await requireStaff();
  const { data, error } = await supabase.rpc("decision_sheet", { p_decision: decisaoId });
  if (error) console.error("[decision_sheet]", error.message);
  const s = data as DecisionSheet | null;
  if (!s || s.decision.vendor_id !== id) notFound();
  const d = s.decision;
  const snap = s.snapshot as Snap;
  const effective = effectiveWeights(snap.domains ?? []);
  const vLabel = (k: string | null | undefined) =>
    !k ? "–" : (snap.config?.verdicts?.[k]?.label ?? VERDICT_EXTRA_LABEL[k] ?? k).split(" (")[0];
  const warnings = sheetWarnings(s);
  const answers = snap.answers ?? null;
  const quadro = quadroDaFoto(s.snapshot);
  const selo = seloVeredito(d.status, vLabel(d.verdict));
  const recusada = d.status === "recusada";
  const motivosPedido = d.approval_reasons ?? (d.is_exception ? ["veredito"] : []);
  const veto = motivoDoVeto({ ...snap, computed_verdict: d.computed_verdict }, d.final_score, DOMAIN);

  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <BackLink href={`/painel/fornecedores/${id}/perfil-risco?avaliacao=${d.assessment_id}`} label="Voltar ao perfil de risco" />
          <Breadcrumbs
            items={[
              { label: "Fornecedores", href: "/painel/fornecedores" },
              { label: d.vendor_name, href: `/painel/fornecedores/${id}` },
              { label: "Perfil de risco", href: `/painel/fornecedores/${id}/perfil-risco?avaliacao=${d.assessment_id}` },
              { label: "Ficha da decisão" },
            ]}
          />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Ficha da decisão</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            O registro da decisão como foi gravado em {when(d.decided_at)}: quem decidiu, com base em quê e com qual modelo. Nada aqui é
            recalculado; mudar um peso depois não muda esta ficha.
          </p>
        </div>

        {warnings.length > 0 && (
          <ul className="space-y-2" aria-label="Avisos da ficha">
            {warnings.map((w) => (
              <li
                key={w.text}
                className={cn("rounded-md border p-3 text-sm", w.tone === "warning" ? "border-warning/40 bg-warning/5 font-medium" : "bg-muted/40 text-muted-foreground")}
              >
                {w.text}
              </li>
            ))}
          </ul>
        )}

        <Card data-tour="decisao" className="p-5">
          <h2 className="font-semibold">Decisão</h2>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className={cn("rounded-full px-3 py-1 font-semibold", selo.neutro ? "bg-muted text-foreground" : VERDICT_CLASS[d.verdict])}>{selo.texto}</span>
            <span className="text-muted-foreground">{DECISION_STATUS[d.status] ?? d.status}</span>
            {d.is_exception && (
              <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-text">Exceção · calculado {vLabel(d.computed_verdict)}</span>
            )}
          </p>
          <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Quem decidiu</dt><dd>{personLine(s.decided_by, ROLE_LABEL)}, em {when(d.decided_at)}</dd></div>
            <div>
              <dt className="text-muted-foreground">{recusada ? "Quem recusou" : d.is_exception ? "Quem aprovou a exceção" : "Quem assinou"}</dt>
              <dd>{s.approved_by ? `${personLine(s.approved_by, ROLE_LABEL)}, em ${when(d.approved_at)}` : motivosPedido.length > 0 ? "Ainda sem assinatura" : d.approval_reasons === null ? "Ninguém: a regra ainda não existia" : "Não se aplica (não pedia assinatura)"}</dd>
            </div>
            <div><dt className="text-muted-foreground">Veredito calculado</dt><dd>{vLabel(d.computed_verdict)}{veto && `: ${veto}`}</dd></div>
            {motivosPedido.length > 0 && <div className="sm:col-span-2"><dt className="text-muted-foreground">Por que pede assinatura</dt><dd>Porque {motivosTexto(motivosPedido)}.</dd></div>}
            <div><dt className="text-muted-foreground">Vale até</dt><dd>{d.valid_until ? `${day(d.valid_until)} (${fimDaValidade(d)})` : recusada ? "Não entrou em vigor" : "Só depois da assinatura"}</dd></div>
            {d.is_exception && d.exception_valid_until && <div><dt className="text-muted-foreground">Exceção válida até</dt><dd>{day(d.exception_valid_until)}</dd></div>}
            <div className="sm:col-span-2"><dt className="text-muted-foreground">Justificativa</dt><dd className="whitespace-pre-line">{d.justification}</dd></div>
            {d.approval_note && <div className="sm:col-span-2"><dt className="text-muted-foreground">{recusada ? "Motivo da recusa" : d.status === "pendente" ? "Situação" : "Nota da assinatura"}</dt><dd className="whitespace-pre-line">{d.approval_note}</dd></div>}
          </dl>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold">Base da decisão (foto)</h2>
          <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            <div><dt className="text-muted-foreground">Nota</dt><dd className="tabular-nums">{d.final_score ?? "–"} · conceito {d.grade ?? "–"}</dd></div>
            <div><dt className="text-muted-foreground">Segurança e privacidade</dt><dd className="tabular-nums">{snap.security_score ?? "–"} e {snap.privacy_score ?? "–"}</dd></div>
            <div><dt className="text-muted-foreground">Evidência que comprova</dt><dd className="tabular-nums">{snap.evidence?.pct ?? "–"}% (mínimo {snap.evidence?.min_pct ?? "–"}%) · confiança {snap.confidence ?? "–"}</dd></div>
            {snap.scoring_coverage && <div><dt className="text-muted-foreground">Cobertura da nota</dt><dd className="tabular-nums">{snap.scoring_coverage.pct}% (mínimo {snap.scoring_coverage.min_pct}%)</dd></div>}
            {snap.tiering && <div><dt className="text-muted-foreground">Tier</dt><dd>questionário Tier {snap.tiering.assessment_tier ?? "–"}, fornecedor Tier {snap.tiering.vendor_tier ?? "–"}</dd></div>}
            <div><dt className="text-muted-foreground">Regra de cálculo</dt><dd>{d.rule_version ?? snap.config?.rule_version ?? "–"}</dd></div>
          </dl>
          {(snap.blockers?.length ?? 0) > 0 && (
            <div className="mt-4 text-sm">
              <h3 className="font-medium">Bloqueios acionados</h3>
              <ul className="mt-1 list-disc pl-5">{snap.blockers!.map((b) => <li key={b.code}>{b.code}: {b.reason}</li>)}</ul>
            </div>
          )}
          {(snap.domain_floors?.length ?? 0) > 0 && (
            <div className="mt-4 text-sm">
              <h3 className="font-medium">Domínios críticos abaixo do piso</h3>
              <ul className="mt-1 list-disc pl-5">{snap.domain_floors!.map((f) => <li key={f.domain}>{DOMAIN[f.domain] ?? f.domain} ({f.score}): {f.reason}</li>)}</ul>
            </div>
          )}
          {(snap.inconclusive_reasons?.length ?? 0) > 0 && (
            <p className="mt-4 text-sm">Inconclusivo: {snap.inconclusive_reasons!.join("; ")}.</p>
          )}
        </Card>

        {quadro && (
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">O fornecedor inteiro na data</h2>
            <DecisionContext q={quadro} vendorId={id} foto />
          </Card>
        )}

        {!quadro && <Card className="rola-x relative overflow-x-auto p-5 text-sm">
          <h2 className="font-semibold">Condições: achados abertos desta avaliação na data</h2>
          <p className="mt-1 text-muted-foreground">A foto desta decisão guarda só os achados da avaliação dela. Todos os do fornecedor estão em <Link className="text-primary-text underline underline-offset-2" href={`/painel/fornecedores/${id}?aba=achados`}>Achados</Link>.</p>
          {snap.findings_open ? (
            snap.findings_open.length === 0 ? (
              <p className="mt-2 text-muted-foreground">Nenhum achado aberto quando a decisão foi gravada.</p>
            ) : (
              <table className="mt-3 w-full">
                <caption className="sr-only">Achados abertos na data da decisão</caption>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Controle</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Achado</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Severidade</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Prazo</th>
                    <th scope="col" className="py-2 font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.findings_open.map((f, i) => (
                    <tr key={`${f.code}-${i}`} className="border-b last:border-0">
                      <td className="py-2 pr-3 font-mono text-xs">{f.code ?? "–"}</td>
                      <td className="py-2 pr-3">{f.title}{f.is_blocker && " · bloqueio"}</td>
                      <td className="py-2 pr-3">{SEVERITY[f.severity] ?? f.severity}</td>
                      <td className="py-2 pr-3 tabular-nums">{day(f.due_date)}</td>
                      <td className="py-2 tabular-nums">{f.actions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : (
            <p className="mt-2 text-muted-foreground">
              Decisão registrada antes da ficha completa: a foto guarda só a contagem ({snap.findings?.open ?? "–"} abertos). A lista atual está no{" "}
              <Link className="text-primary hover:underline" href={`/painel/fornecedores/${id}`}>cadastro do fornecedor</Link>.
            </p>
          )}
        </Card>}

        <Card className="rola-x relative overflow-x-auto p-5 text-sm">
          <h2 className="font-semibold">Modelo do scorecard usado</h2>
          {d.model_version ? (
            <>
              <p className="mt-2">
                Versão <span className="font-semibold">{d.model_version}</span> · hash <code className="rounded bg-muted px-1">{shortHash(d.config_sha256)}</code>{" "}
                {d.model_hash_ok ? "(conferido com a versão registrada)" : "(não conferia com a versão registrada)"}.
              </p>
              {snap.domains && (
                <table className="mt-3 w-full">
                  <caption className="sr-only">Peso e nota de cada domínio na foto</caption>
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Domínio</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Peso</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Peso que valeu</th>
                      <th scope="col" className="py-2 font-medium">Nota</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snap.domains.map((m) => (
                      <tr key={m.domain} className="border-b last:border-0">
                        <td className="py-2 pr-3">{DOMAIN[m.domain] ?? m.domain}</td>
                        <td className="py-2 pr-3 tabular-nums">{m.weight}</td>
                        <td className="py-2 pr-3 tabular-nums">
                          {effective[m.domain] != null
                            ? `${effective[m.domain]!.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
                            : <span className="text-muted-foreground">fora da conta</span>}
                        </td>
                        <td className="py-2 tabular-nums">{m.score ?? "sem nota"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {snap.domains && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Peso que valeu: peso do domínio dividido pela soma dos pesos dos domínios com nota. Domínio sem resposta com nota
                  (não se aplica ou em branco) fica fora da conta, e o peso dele se divide entre os outros. Domínio sem pergunta para
                  este tipo de fornecedor não aparece na tabela.
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-muted-foreground">Anterior ao versionamento do modelo: a foto traz a nota por domínio, mas não a versão nem o hash.</p>
          )}
          {snap.external && (
            <p className="mt-3 text-muted-foreground">
              Nota externa na data: {snap.external.domain}, coleta de {day(snap.external.scanned_at)}, nota {snap.external.score ?? "–"} ({snap.external.grade ?? "–"}).
            </p>
          )}
        </Card>

        <Card className="rola-x relative overflow-x-auto p-5 text-sm">
          <h2 className="font-semibold">{answers ? "Respostas na data" : "Lacunas na data"}</h2>
          {!answers && <p className="mt-1 text-muted-foreground">Decisão registrada antes do versionamento do modelo: a foto guarda só as respostas que perderam ponto.</p>}
          <table className="mt-3 w-full">
            <caption className="sr-only">Respostas do questionário na data da decisão</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">#</th>
                <th scope="col" className="py-2 pr-3 font-medium">Controle</th>
                {answers && <th scope="col" className="py-2 pr-3 font-medium">Domínio</th>}
                {answers && <th scope="col" className="py-2 pr-3 font-medium">Peso</th>}
                <th scope="col" className="py-2 pr-3 font-medium">Resposta</th>
                <th scope="col" className="py-2 font-medium">Parecer</th>
              </tr>
            </thead>
            <tbody>
              {(answers ?? snap.gaps ?? []).map((a) => (
                <tr key={a.position} className="border-b last:border-0">
                  <td className="py-2 pr-3 tabular-nums">{a.position}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{a.code}</td>
                  {answers && <td className="py-2 pr-3">{DOMAIN[(a as { domain: string }).domain] ?? (a as { domain: string }).domain}</td>}
                  {answers && <td className="py-2 pr-3 tabular-nums">{(a as { weight: number }).weight}</td>}
                  <td className="py-2 pr-3">{a.answer ? (ANSWER_LABEL[a.answer] ?? a.answer) : "sem resposta"}</td>
                  <td className="py-2">{a.review ? (ANY_REVIEW[a.review]?.label ?? a.review) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {s.preview && (
          <Card className="border-dashed p-5 text-sm">
            <h2 className="font-semibold">Prévia: o cálculo de hoje</h2>
            <p className="mt-1 text-muted-foreground">
              Só para comparação. Com as regras e os pesos de hoje, a mesma avaliação daria nota {s.preview.final_score ?? "–"}, conceito{" "}
              {s.preview.grade ?? "–"} e veredito sugerido {vLabel(s.preview.computed_verdict)} (regra {s.preview.rule_version ?? "–"}). A decisão
              registrada acima não muda; para mudar, só com nova avaliação ou nova decisão.
            </p>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
