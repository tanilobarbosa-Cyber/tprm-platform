import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Card } from "@/components/ui/card";
import { requireStaff } from "@/lib/vendors/session";
import { DOMAIN, ROLE_LABEL } from "@/lib/vendors/labels";
import {
  bandRanges,
  domainRows,
  lastChange,
  modelChecks,
  type ModelControl,
  type ScoreBand,
  type ScoreDomain,
  type ScoreVerdict,
} from "@/lib/vendors/scorecard-model";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Metodologia de avaliação" };

type Blocker = { id: string; reason: string; tier_max: number | null; only_sensitive: boolean; active: boolean; updated_at?: string | null };

// Cores fixas da régua (fundo escuro + texto claro, contraste acima de 4,5:1). Ordem: pior → melhor.
const GRADE_BAR: Record<string, string> = {
  E: "bg-red-800 text-red-50",
  D: "bg-orange-800 text-orange-50",
  C: "bg-yellow-800 text-yellow-50",
  B: "bg-green-700 text-green-50",
  A: "bg-green-800 text-green-50",
};
const VERDICT_BAR: Record<string, string> = {
  vetado: "bg-red-800 text-red-50",
  condicional_a: "bg-orange-800 text-orange-50",
  condicional_b: "bg-yellow-800 text-yellow-50",
  aprovado: "bg-green-800 text-green-50",
};
const VERDICT_SHORT: Record<string, string> = {
  vetado: "Vetado",
  condicional_a: "Cond. A",
  condicional_b: "Cond. B",
  aprovado: "Aprovado",
};

const STEPS = [
  { t: "Respostas", d: "Sim, parcial ou não, controle a controle, com evidência." },
  { t: "Nota por domínio", d: "Cada controle pesa de 1 a 5 pela criticidade." },
  { t: "Nota 0 a 100", d: "Média dos domínios pelo peso de cada um." },
  { t: "Conceito e veredito", d: "A nota cai numa faixa da régua." },
  { t: "Bloqueios", d: "Controle crítico não atendido leva a vetado." },
  { t: "Decisão humana", d: "Analista revisa e aprovador assina, com exceção governada." },
];

/**
 * Configuração › Metodologia de avaliação (etapas 2.1 e 2.1b do ROADMAP, decisão D1).
 * Só leitura: mostra como a nota do questionário vira conceito e veredito sugerido, com os dados que o
 * banco usa hoje (migração 018). "Scorecard" fica reservado ao perfil de risco, onde a nota do
 * questionário encontra a nota externa; daí o nome desta tela. Leitura liberada a todo membro pelo RLS
 * (is_member); nada aqui grava. Versão, motivo e aprovação vêm nas etapas 2.2 a 2.5.
 */
export default async function MetodologiaAvaliacaoPage() {
  const { supabase, name, role } = await requireStaff();

  const [{ data: dm }, { data: gr }, { data: vd }, { data: bl }, { data: ct }, { data: org }] = await Promise.all([
    supabase.from("score_domains").select("id, weight, dimension, updated_at"),
    supabase.from("score_grades").select("id, min_score, updated_at"),
    supabase.from("score_verdicts").select("id, label, rank, min_score, requires_plan, updated_at"),
    supabase.from("score_blockers").select("id, reason, tier_max, only_sensitive, active, updated_at").order("id"),
    supabase.from("controls").select("code, title, domain, weight, active"),
    supabase.from("org_settings").select("evidence_min_pct").maybeSingle(),
  ]);

  const domains = (dm ?? []) as ScoreDomain[];
  const grades = (gr ?? []) as ScoreBand[];
  const verdicts = (vd ?? []) as ScoreVerdict[];
  const blockers = (bl ?? []) as Blocker[];
  const activeBlockers = blockers.filter((b) => b.active);
  const controls = (ct ?? []) as ModelControl[];
  const evidenceMin = (org?.evidence_min_pct as number | undefined) ?? null;

  const rows = domainRows(domains, controls);
  const maxWeight = Math.max(1, ...rows.map((d) => d.weight));
  const checks = modelChecks(domains, grades, verdicts, controls);
  const okCount = checks.filter((c) => c.ok).length;
  const changed = lastChange(domains, grades, verdicts, blockers);
  const byDimension = (d: string) => domains.filter((x) => x.dimension === d).reduce((s, x) => s + x.weight, 0);
  const seg = byDimension("seguranca");
  const priv = byDimension("privacidade");
  // Régua da esquerda (0) para a direita (100).
  const gradeBands = bandRanges(grades).reverse();
  const verdictBands = bandRanges(verdicts).reverse();
  const planVerdicts = verdicts.filter((v) => v.requires_plan).map((v) => v.label);
  const empty = domains.length === 0;

  const chip = "rounded-full border px-3 py-1 text-xs";

  return (
    <AppShell active="/painel/metodologia-avaliacao" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-5xl space-y-5">
        <div>
          <Breadcrumbs items={[{ label: "Metodologia de avaliação" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Metodologia de avaliação</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Como as respostas do questionário viram nota, conceito e veredito sugerido. O sistema só sugere: o analista revisa e o
            aprovador decide.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className={cn(chip, "bg-muted/40")}>
              Versão vigente: <strong>sem versão</strong> (chega na etapa 2.2)
            </span>
            <span className={cn(chip, "bg-muted/40")}>
              Última mudança: {changed ? new Date(changed).toLocaleDateString("pt-BR") : "sem registro"}
            </span>
            {!empty && (
              <a
                href="#regras"
                className={cn(
                  chip,
                  okCount === checks.length ? "border-success/40 bg-success/10 text-success" : "border-destructive/40 bg-destructive/10 text-destructive",
                )}
              >
                {okCount === checks.length ? "✓" : "✗"} {okCount} de {checks.length} regras conferidas
              </a>
            )}
            <span className={cn(chip, "text-muted-foreground")}>Só leitura</span>
          </div>
        </div>

        {empty ? (
          <Card className="p-5 text-sm text-muted-foreground">Nenhum peso encontrado. Confira se a migração 018 foi aplicada.</Card>
        ) : (
          <>
            <Card className="p-5">
              <h2 className="font-semibold">Como a decisão é montada</h2>
              <ol className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {STEPS.map((s, i) => (
                  <li key={s.t} className="flex flex-col gap-1.5 rounded-lg border bg-background/60 p-3">
                    <span aria-hidden className="flex size-6 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                      {i + 1}
                    </span>
                    <span className="text-sm font-semibold">{s.t}</span>
                    <span className="text-xs leading-snug text-muted-foreground">{s.d}</span>
                  </li>
                ))}
              </ol>
            </Card>

            <Card className="p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">Peso de cada domínio na nota</h2>
                <p className="text-xs text-muted-foreground">Soma 100. Dentro do domínio, cada controle pesa de 1 a 5 pela criticidade.</p>
              </div>
              <div className="mt-3 flex h-7 overflow-hidden rounded-md text-xs font-semibold" role="img" aria-label={`Segurança ${seg}, Privacidade ${priv}`}>
                <div className="flex items-center bg-primary px-2.5 text-primary-foreground" style={{ flexGrow: seg }}>
                  Segurança {seg}
                </div>
                <div className="flex items-center bg-violet-300 px-2 text-violet-950" style={{ flexGrow: priv }}>
                  Privacidade {priv}
                </div>
              </div>
              <ul className="mt-4 grid gap-x-8 gap-y-1 md:grid-cols-2">
                {rows.map((d) => (
                  <li key={d.id}>
                    <details className="group">
                      <summary className="grid cursor-pointer grid-cols-[minmax(0,10rem)_1fr_2rem_5.5rem] items-center gap-2.5 py-1 text-sm">
                        <span className="truncate">{DOMAIN[d.id] ?? d.id}</span>
                        <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                          <span
                            className={cn("block h-full rounded-full", d.dimension === "privacidade" ? "bg-violet-300" : "bg-primary")}
                            style={{ width: `${(d.weight / maxWeight) * 100}%` }}
                          />
                        </span>
                        <span className="text-right font-semibold tabular-nums">{d.weight}</span>
                        <span className="text-xs text-primary underline-offset-2 group-open:underline">
                          {d.controls.length} controle{d.controls.length === 1 ? "" : "s"}
                        </span>
                      </summary>
                      {d.controls.length > 0 && (
                        <ul className="mb-2 ml-1 space-y-0.5 border-l pl-3 text-xs text-muted-foreground">
                          {d.controls.map((c) => (
                            <li key={c.code}>
                              <span className="font-mono">{c.code}</span> · {c.title} · peso {c.weight}
                            </li>
                          ))}
                        </ul>
                      )}
                    </details>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="space-y-3 p-5">
              <h2 className="font-semibold">Régua da nota (0 a 100)</h2>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Conceito</p>
                <div className="flex gap-0.5 overflow-hidden rounded-md text-xs font-semibold">
                  {gradeBands.map((g) => (
                    <div key={g.id} className={cn("flex h-8 items-center justify-center px-1 text-center", GRADE_BAR[g.id])} style={{ flexGrow: g.max - g.min_score + 1, flexBasis: 0 }}>
                      {g.id} · {g.min_score}–{g.max}
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Veredito sugerido</p>
                <div className="flex gap-0.5 overflow-hidden rounded-md text-xs font-semibold">
                  {verdictBands.map((v) => (
                    <div
                      key={v.id}
                      title={v.label}
                      className={cn("flex h-8 items-center justify-center px-1 text-center", VERDICT_BAR[v.id])}
                      style={{ flexGrow: v.max - v.min_score + 1, flexBasis: 0 }}
                    >
                      {VERDICT_SHORT[v.id] ?? v.label} · {v.min_score}–{v.max}
                      {v.requires_plan && " *"}
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {planVerdicts.length > 0 && <>* Exige plano de ação: {planVerdicts.join(", ")}. </>}
                {evidenceMin !== null && (
                  <>
                    Confiança da nota: com menos de {evidenceMin}% das respostas &quot;sim&quot; e &quot;parcial&quot; comprovadas pela
                    evidência, a confiança fica baixa e o perfil pede diligência adicional.
                  </>
                )}
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">Bloqueios: vetam qualquer que seja a nota</h2>
                <p className="text-xs text-muted-foreground">Resposta &quot;não&quot;, ou evidência que contradiz, num destes controles.</p>
              </div>
              {activeBlockers.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Nenhum bloqueio ativo.</p>
              ) : (
                <ul className="mt-3 grid gap-2.5 md:grid-cols-3">
                  {activeBlockers.map((b) => (
                    <li key={b.id} className="flex flex-col gap-2 rounded-lg border bg-background/60 p-3.5">
                      <span className="font-mono text-xs text-primary">{b.id}</span>
                      <span className="text-sm font-semibold leading-snug">{b.reason}</span>
                      <span className="text-xs text-muted-foreground">
                        Vale para: {b.tier_max ? `Tier 1${b.tier_max > 1 ? ` a ${b.tier_max}` : ""}` : "todos os tiers"}
                        {b.only_sensitive && ", só com dado pessoal sensível"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {blockers.length > activeBlockers.length && (
                <p className="mt-2 text-xs text-muted-foreground">{blockers.length - activeBlockers.length} bloqueio(s) inativo(s) não aparecem aqui.</p>
              )}
            </Card>

            <details id="regras" className="rounded-xl border bg-card p-4 text-sm" open={okCount !== checks.length}>
              <summary className="cursor-pointer font-semibold">
                Regras conferidas ({okCount} de {checks.length}) e limites desta tela
              </summary>
              <ul className="mt-3 space-y-1">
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
              <p className="mt-3 text-muted-foreground">
                Hoje a metodologia só muda direto no banco, sem versão, sem motivo e sem autor na trilha de auditoria. Edição com
                motivo, versão e aprovação: etapas 2.2 a 2.5 do ROADMAP.
              </p>
            </details>
          </>
        )}
      </div>
    </AppShell>
  );
}
