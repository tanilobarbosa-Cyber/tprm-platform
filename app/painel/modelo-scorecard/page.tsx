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
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Modelo do scorecard" };

type Blocker = { id: string; reason: string; tier_max: number | null; only_sensitive: boolean; active: boolean; updated_at?: string | null };

const DIMENSION: Record<string, string> = { seguranca: "Segurança", privacidade: "Privacidade" };
const pct = (n: number) => `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/**
 * Configurações › Modelo do scorecard (fatia 2.1 do ROADMAP, decisão D1).
 * Só leitura: mostra o modelo que o banco usa hoje no cálculo (migração 018) e confere as regras.
 * Leitura liberada a todo membro pelo RLS (is_member); nada aqui grava. Desde a 065 (fatia 2.2)
 * mostra a versão vigente e confere o hash; propor e aprovar versão nova vêm na 2.4, a trava na 2.5.
 */
export default async function ModeloScorecardPage() {
  const { supabase, name, role } = await requireStaff();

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
            {changed ? `Última mudança no modelo: ${new Date(changed).toLocaleString("pt-BR")}.` : "Sem data de mudança registrada."}
          </p>
        </div>

        {model && (
          <Card className={cn("p-5 text-sm", !model.matches && "border-destructive/40 bg-destructive/5")}>
            <h2 className="font-semibold">Versão do modelo</h2>
            <p className="mt-1">
              Versão vigente <span className="font-semibold">{model.version}</span>, desde {new Date(model.valid_from).toLocaleDateString("pt-BR")}.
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
            <p className="mt-2 text-muted-foreground">
              Decisões no seu escopo: {model.decisions_total}. Anteriores ao versionamento: {model.decisions_unversioned}. Com modelo que não
              conferia: {model.decisions_hash_mismatch}. Cada decisão nova grava a versão, o hash e o modelo inteiro na foto.
            </p>
          </Card>
        )}

        <Card className="border-warning/40 bg-warning/5 p-4 text-sm" role="note">
          <p className="font-medium">Tela só de leitura</p>
          <p className="mt-1 text-muted-foreground">
            Cada decisão já grava a versão e o hash do modelo, mas o modelo ainda só muda direto no banco (SQL Editor), sem motivo e sem
            aprovação. A proposta pelo CISO, a aprovação pelo comitê e a trava contra mudança direta chegam nas próximas etapas do{" "}
            <Link href="https://github.com/tanilobarbosa-Cyber/tprm-platform/blob/main/ROADMAP.md" className="underline">
              ROADMAP
            </Link>
            .
          </p>
        </Card>

        {empty ? (
          <Card className="p-5 text-sm text-muted-foreground">Nenhum peso encontrado. Confira se a migração 018 foi aplicada.</Card>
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
                <p className="mt-3 text-sm text-destructive">
                  O modelo tem problema. A nota dos fornecedores pode não fazer sentido até isso ser corrigido.
                </p>
              )}
            </Card>

            <Card className="overflow-x-auto p-5">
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
                            <summary className="cursor-pointer">{d.controls.length} controle(s)</summary>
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

            <div className="grid gap-6 md:grid-cols-2">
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

            <Card className="overflow-x-auto p-5">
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

            <Card className="overflow-x-auto p-5">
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
      </div>
    </AppShell>
  );
}
