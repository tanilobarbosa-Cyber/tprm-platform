import Link from "next/link";
import type { Metadata } from "next";
import { CircleAlert, CircleCheck, Download, Info, TriangleAlert } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IndicatorCard } from "@/components/indicators/indicator-card";
import { IndicatorStatusBadge } from "@/components/indicators/status-badge";
import { Sparkline } from "@/components/indicators/sparkline";
import {
  INDICATOR_GROUPS,
  STATUS_LABEL,
  bySeverity,
  canSeeDetail,
  formatValue,
  groupOf,
  hasAreaTrend,
  isMeasured,
  isOff,
  summarize,
  sumAreaSnapshots,
  trendOf,
  type AreaSnapshot,
  type IndicatorRow,
  type Snapshot,
  type Trend,
} from "@/lib/indicators/catalog";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../LogoutButton";
import { dia } from "@/lib/datas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Indicadores" };

const TREND_DAYS = 30;

export default async function IndicadoresPage() {
  const { supabase, name, role } = await requireStaff();
  // O banco calcula, aplica o escopo do papel e grava a foto do dia (migrações 043 e 045).
  const [priv, core] = await Promise.all([supabase.rpc("privacy_indicators"), supabase.rpc("tprm_risk_indicators")]);
  const failed = { privacidade: !!priv.error, tprm: !!core.error, riscos: !!core.error };
  const rows = [...((priv.data ?? []) as IndicatorRow[]), ...((core.data ?? []) as IndicatorRow[])];
  const scope = rows[0]?.scope;
  const refDate = rows[0]?.ref_date;
  const privacyNumbersOnly = rows.length > 0 && !canSeeDetail("PRIV-01", role);

  // Tendência pela foto diária. Quem vê a empresa inteira lê a foto da empresa (043/045). O dono
  // de risco não pode ler essa foto (047): lê a foto por área (048), que o RLS limita às áreas
  // dele, e a tela soma as áreas dia a dia. Indicadores em dias e informativos ficam sem tendência.
  const trends = new Map<string, Trend>();
  const areaTrend = role === "risk_owner";
  if (refDate) {
    const since = new Date(`${refDate}T12:00:00Z`);
    since.setUTCDate(since.getUTCDate() - TREND_DAYS);
    const sinceDay = since.toISOString().slice(0, 10);
    const snaps: Snapshot[] = areaTrend
      ? sumAreaSnapshots(
          ((
            await supabase
              .from("indicator_area_snapshots")
              .select("code, area_id, ref_date, value, denominator")
              .gte("ref_date", sinceDay)
              .order("ref_date")
          ).data ?? []) as AreaSnapshot[],
        )
      : (((
          await supabase
            .from("indicator_snapshots")
            .select("code, ref_date, value, denominator")
            .gte("ref_date", sinceDay)
            .order("ref_date")
        ).data ?? []) as Snapshot[]);
    const byCode = new Map<string, Snapshot[]>();
    for (const s of snaps) byCode.set(s.code, [...(byCode.get(s.code) ?? []), s]);
    for (const r of rows) {
      if (areaTrend && !hasAreaTrend(r)) continue;
      trends.set(r.code, trendOf(r, byCode.get(r.code) ?? []));
    }
  }

  const measured = rows.filter(isMeasured);
  const off = measured.filter(isOff);
  const notMeasured = rows.filter((r) => !isMeasured(r));
  const urgent = rows.filter((r) => r.status === "vermelho").sort(bySeverity);
  const byGroup = (id: string) => rows.filter((r) => groupOf(r.code) === id);

  return (
    <AppShell active="/painel/indicadores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Indicadores" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Indicadores</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {refDate && <>Referência {dia(refDate)} · </>}
              {scope === "minhas_areas" ? "só o seu escopo" : "empresa inteira"} · fichas ISO/IEC 27004 e NIST SP 800-55
            </p>
          </div>
          {rows.length > 0 && (
            <a href="/painel/indicadores/csv" className={buttonVariants({ variant: "outline", size: "sm" })} download>
              <Download aria-hidden /> Exportar CSV dos números
            </a>
          )}
        </div>

        {/* Resumo: responde "como estamos?" sem rolar (9241-11, 9241-110). */}
        {rows.length > 0 && (
          <section aria-label="Resumo" data-tour="indicadores" className="flex flex-wrap gap-4">
            <Card className="flex min-w-0 flex-[1_1_220px] flex-col gap-1 p-5">
              <p className="text-sm text-muted-foreground">Fora da meta</p>
              <p className="text-4xl font-semibold tabular-nums">
                {off.length} <span className="text-lg font-normal text-muted-foreground">de {measured.length} medidos</span>
              </p>
              {notMeasured.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {notMeasured.length} sem meta ou sem fonte ({notMeasured.map((r) => r.code).join(", ")})
                </p>
              )}
            </Card>
            {INDICATOR_GROUPS.map((g) => {
              const s = summarize(byGroup(g.id));
              const total = s.red + s.amber + s.green || 1;
              return (
                <a
                  key={g.id}
                  href={`#grupo-${g.id}`}
                  className="flex min-w-0 flex-[1_1_220px] flex-col gap-3 rounded-xl border bg-card p-5 text-card-foreground shadow-sm hover:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="font-medium">{g.title}</span>
                  {failed[g.id] ? (
                    <span className="text-sm text-muted-foreground">Não carregou</span>
                  ) : (
                    <>
                      <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                        <span className="inline-flex items-center gap-1 text-destructive"><CircleAlert aria-hidden className="size-4" />{s.red} críticos</span>
                        <span className="inline-flex items-center gap-1 text-warning-text"><TriangleAlert aria-hidden className="size-4" />{s.amber} fora</span>
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><CircleCheck aria-hidden className="size-4" />{s.green} na meta</span>
                      </span>
                      <span aria-hidden className="flex h-2 overflow-hidden rounded-full bg-muted">
                        <span className="bg-destructive" style={{ width: `${(100 * s.red) / total}%` }} />
                        <span className="bg-amber-500" style={{ width: `${(100 * s.amber) / total}%` }} />
                        <span className="bg-emerald-500" style={{ width: `${(100 * s.green) / total}%` }} />
                      </span>
                    </>
                  )}
                </a>
              );
            })}
          </section>
        )}

        {/* Atenção primeiro: só os vermelhos, do mais grave ao menos grave (9241-112). */}
        {urgent.length > 0 && (
          <section aria-labelledby="atencao" className="space-y-3">
            <div>
              <h2 id="atencao" className="text-xl font-semibold tracking-tight">Atenção primeiro</h2>
              <p className="text-sm text-muted-foreground">
                Críticos fora da meta, do mais grave ao menos grave: primeiro quantos itens críticos estão fora, depois a distância da meta.
              </p>
            </div>
            <Card className="rola-x relative overflow-x-auto p-0">
              <ol className="min-w-[640px] divide-y">
                {urgent.map((r) => {
                  const t = trends.get(r.code);
                  return (
                    <li key={r.code}>
                      <Link
                        href={`/painel/indicadores/${r.code}`}
                        className="grid grid-cols-[88px_minmax(0,1fr)_110px_150px_150px] items-center gap-4 px-5 py-3 hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      >
                        <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                        <span className="font-medium">{r.name}</span>
                        <span className="text-xl font-semibold tabular-nums">{formatValue(r).main}</span>
                        <span className="inline-flex items-center gap-1 text-sm text-destructive">
                          <CircleAlert aria-hidden className="size-4" />
                          {r.critical_value ?? 0} {r.critical_value === 1 ? "crítico fora" : "críticos fora"}
                        </span>
                        <span>{t ? <Sparkline trend={t} /> : null}</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </Card>
            {trends.size > 0 && (
              <p className="text-xs text-muted-foreground">
                Tendência dos últimos {TREND_DAYS} dias pela foto diária
                {areaTrend && <>, somando as fotos das suas áreas (indicadores em dias ficam sem tendência)</>}. Com menos de 3
                fotos, aparece &quot;Poucos dias&quot;.
              </p>
            )}
          </section>
        )}

        {INDICATOR_GROUPS.map((group) => {
          const all = byGroup(group.id);
          const shown = all.filter(isOff).sort(bySeverity);
          const rest = all.filter((r) => !isOff(r)).sort(bySeverity);
          return (
            <section key={group.id} id={`grupo-${group.id}`} aria-labelledby={`titulo-${group.id}`} className="scroll-mt-6 space-y-4">
              <h2 id={`titulo-${group.id}`} className="border-b pb-2 text-xl font-semibold tracking-tight">{group.title}</h2>
              {group.id === "privacidade" && privacyNumbersOnly && !failed.privacidade && (
                // Autodescrição (9241-110): os números são reais, não zerados; a lista fica com quem age.
                <p className="flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-sm">
                  <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span>
                    Seu papel vê os <strong>totais reais</strong> de Privacidade, sem a lista de operações e fornecedores. A lista
                    mostra onde estão os dados pessoais e fica com o Encarregado, a equipe de GRC e o dono de risco da área
                    (necessidade de conhecer e minimização). Para agir num item, fale com o Encarregado.
                  </span>
                </p>
              )}
              {failed[group.id] ? (
                // Tolerância a erro (9241-110): diz o que aconteceu e o que fazer, sem expor o erro do banco.
                <Card role="alert" className="p-5 text-sm">
                  Não foi possível calcular os indicadores de {group.title} agora. Recarregue a página; se continuar, confira se o seu
                  acesso está ativo em Áreas e pessoas ou fale com o admin.
                </Card>
              ) : (
                // Flex com base de 300px: a última linha estica e a grade não fica com buracos.
                <div className="flex flex-wrap gap-4">
                  {shown.map((r) => (
                    <IndicatorCard key={r.code} row={r} trend={trends.get(r.code)} />
                  ))}
                  {rest.length > 0 && (
                    <details className="min-w-0 flex-[1_1_300px] rounded-xl border bg-card p-5 text-card-foreground shadow-sm">
                      <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
                        <CircleCheck aria-hidden className="size-4" />
                        {summaryLabel(rest)}
                      </summary>
                      <ul className="mt-3 space-y-2 text-sm">
                        {rest.map((r) => (
                          <li key={r.code} className="flex flex-wrap items-center justify-between gap-2">
                            <Link href={`/painel/indicadores/${r.code}`} className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                              <span className="font-mono text-xs text-muted-foreground">{r.code}</span> {r.name}
                            </Link>
                            <IndicatorStatusBadge status={r.status} />
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              )}
            </section>
          );
        })}

        {refDate && (
          <p className="text-xs text-muted-foreground">
            A foto diária da empresa inteira é gravada na primeira leitura do dia e não pode ser alterada. Fórmulas, metas e normas em{" "}
            <a
              href="https://github.com/tanilobarbosa-Cyber/tprm-platform/blob/main/docs/propostas/indicadores-privacidade.md"
              className="text-primary underline underline-offset-2"
              target="_blank"
              rel="noreferrer"
            >
              documentação dos indicadores (abre em outra aba)
            </a>
            .
          </p>
        )}
      </div>
    </AppShell>
  );
}

/** "4 na meta, 1 informativo, 1 sem dados" */
function summaryLabel(rows: IndicatorRow[]): string {
  const n = (s: IndicatorRow["status"]) => rows.filter((r) => r.status === s).length;
  const parts = [
    n("verde") && `${n("verde")} na meta`,
    n("acompanhar") && `${n("acompanhar")} ${n("acompanhar") === 1 ? "informativo" : "informativos"}`,
    n("sem_dados") && `${n("sem_dados")} sem dados`,
  ].filter(Boolean);
  return parts.join(", ") || STATUS_LABEL.verde.label;
}
