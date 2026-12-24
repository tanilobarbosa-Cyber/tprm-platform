import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, Info } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Abas } from "@/components/ui/abas";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { IndicatorCard } from "@/components/indicators/indicator-card";
import { CartaoModulo, ModuloTag } from "@/components/indicators/modulo";
import { NucleoRiscos } from "@/components/indicators/nucleo";
import {
  INDICATOR_OBJECTIVE,
  bySeverity,
  canSeeDetail,
  formatValue,
  groupOf,
  hasAreaTrend,
  isMeasured,
  isOff,
  sumAreaSnapshots,
  trendOf,
  type AreaSnapshot,
  type IndicatorGroup,
  type IndicatorRow,
  type Snapshot,
  type Trend,
} from "@/lib/indicators/catalog";
import {
  ABAS_INDICADORES,
  fraseNucleo,
  metaCurta,
  montarNucleo,
  motivoSemDados,
  nomeTela,
  nucleoConfere,
  resumoItens,
  textoLink,
  type AbaIndicadores,
  type RiscoNucleo,
} from "@/lib/indicators/tela";
import { ACTIVE_RISK_CATEGORIES, ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../LogoutButton";
import { dia, hojeISO } from "@/lib/datas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Indicadores" };

const TREND_DAYS = 30;

export default async function IndicadoresPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  // O banco calcula, aplica o escopo do papel e grava a foto do dia (migrações 043 e 045).
  // O registro, os aceites e o apetite abrem o RISK-03 por assunto, com a RLS de quem está vendo.
  const [priv, core, registro, aceites, apetite] = await Promise.all([
    supabase.rpc("privacy_indicators"),
    supabase.rpc("tprm_risk_indicators"),
    supabase.from("risk_register").select("id, title, category, vendor_id, residual_score, status, appetite, above_appetite").limit(5000),
    supabase.from("risk_acceptances").select("risk_id").eq("status", "aprovado").gte("valid_until", hojeISO()).limit(5000),
    supabase.from("risk_appetite").select("category, max_residual").eq("status", "vigente"),
  ]);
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

  const off = rows.filter(isOff).sort(bySeverity);
  const byGroup = (id: IndicatorGroup) => rows.filter((r) => groupOf(r.code) === id);

  // De quem se trata: a lista de cada indicador fora da meta que o papel pode abrir (o banco recusa o resto).
  const itens = new Map<string, string[]>();
  await Promise.all(
    off
      .filter((r) => canSeeDetail(r.code, role))
      .map(async (r) => {
        const { data, error } = await supabase.rpc(
          groupOf(r.code) === "privacidade" ? "privacy_indicator_detail" : "tprm_risk_indicator_detail",
          { p_code: r.code },
        );
        if (!error) itens.set(r.code, ((data ?? []) as { item_name: string }[]).map((i) => i.item_name));
      }),
  );

  const principal = rows.find((r) => r.code === "RISK-03");
  const aberto = montarNucleo(
    (registro.data ?? []) as RiscoNucleo[],
    new Set(((aceites.data ?? []) as { risk_id: string }[]).map((a) => a.risk_id)),
    ACTIVE_RISK_CATEGORIES,
    Object.fromEntries(((apetite.data ?? []) as { category: string; max_residual: number }[]).map((a) => [a.category, a.max_residual])),
  );
  const lido = !registro.error && !aceites.error && !apetite.error;
  const nucleo = lido && nucleoConfere(aberto, principal?.value) ? aberto : null;
  if (principal && !nucleo) console.error("[indicadores] a abertura do RISK-03 por assunto não confere com o banco");

  const cartoes = (lista: IndicatorRow[]) =>
    lista.length === 0 ? (
      <EmptyState icon={CircleCheck} title="Nada fora da meta" description="Todos os indicadores medidos estão dentro da meta." />
    ) : (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
        {lista.map((r) => {
          const nomes = itens.get(r.code);
          return (
            <IndicatorCard
              key={r.code}
              row={r}
              trend={trends.get(r.code)}
              resumo={(nomes && resumoItens(nomes)) || INDICATOR_OBJECTIVE[r.code]}
              link={textoLink(r.code, nomes?.length ?? null)}
            />
          );
        })}
      </div>
    );

  const painel = (lista: IndicatorRow[]) => {
    const dentro = lista.filter((r) => isMeasured(r) && !isOff(r));
    const semDados = lista.filter((r) => !isMeasured(r));
    return (
      <>
        {cartoes(lista.filter(isOff).sort(bySeverity))}
        {dentro.length > 0 && <Tabela titulo={`Dentro da meta (${dentro.length})`} rows={dentro} />}
        {semDados.length > 0 && <Tabela titulo={`Ainda sem número (${semDados.length})`} rows={semDados} semDados />}
      </>
    );
  };

  // Tolerância a erro (9241-110): diz o que aconteceu e o que fazer, sem expor o erro do banco.
  const falhou = (
    <Card role="alert" className="p-5 text-sm">
      Não foi possível calcular estes indicadores agora. Recarregue a página; se continuar, confira se o seu acesso está ativo em
      Áreas e pessoas ou fale com o admin.
    </Card>
  );

  return (
    <AppShell active="/painel/indicadores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Indicadores" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Indicadores</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Onde estamos fora da meta e o que fazer.
              {refDate && <> Números de {dia(refDate)}, {scope === "minhas_areas" ? "só das suas áreas" : "empresa inteira"}.</>}
            </p>
          </div>
          {rows.length > 0 && (
            <a href="/painel/indicadores/csv" className={buttonVariants({ variant: "outline" })} download>
              Exportar CSV
            </a>
          )}
        </div>

        {principal ? (
          <NucleoRiscos principal={principal} riscos={byGroup("riscos")} nucleo={nucleo} trend={trends.get("RISK-03")} />
        ) : (
          <div data-tour="indicadores">{falhou}</div>
        )}

        <div className="space-y-3">
          <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <CartaoModulo
              grupo="privacidade"
              titulo="Privacidade (LGPD)"
              rows={byGroup("privacidade")}
              nucleo={nucleo && fraseNucleo(nucleo.privacidade, nucleo.acima, "privacidade")}
              erro={failed.privacidade}
            />
            <CartaoModulo
              grupo="tprm"
              titulo="Terceiros (TPRM)"
              rows={byGroup("tprm")}
              nucleo={nucleo && fraseNucleo(nucleo.terceiros, nucleo.acima, "tprm")}
              erro={failed.tprm}
            />
          </div>
          {nucleo && nucleo.privacidade + nucleo.terceiros > nucleo.acima && (
            <p className="text-sm text-muted-foreground">
              O mesmo risco pode ser de Privacidade e de um fornecedor. Por isso os dois módulos não somam {nucleo.acima}.
            </p>
          )}
        </div>

        <Abas
          label="Indicadores"
          inicial={ABAS_INDICADORES.some((a) => a.id === sp.aba) ? (sp.aba as AbaIndicadores) : "fora"}
          abas={ABAS_INDICADORES.map((a) => ({ id: a.id, label: a.label, count: a.id === "fora" ? off.length : byGroup(a.id).length }))}
          // Endereços da tela anterior (#grupo-..., #atencao) continuam abrindo a aba certa.
          ancoras={{ atencao: "fora", "grupo-riscos": "riscos", "grupo-privacidade": "privacidade", "grupo-tprm": "tprm" }}
          paineis={{
            fora: failed.tprm && failed.privacidade ? falhou : painel(rows),
            riscos: failed.riscos ? falhou : painel(byGroup("riscos")),
            privacidade: failed.privacidade ? (
              falhou
            ) : (
              <>
                {privacyNumbersOnly && (
                  // Autodescrição (9241-110): os números são reais, não zerados; a lista fica com quem age.
                  <p className="flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-sm">
                    <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <span>
                      Seu papel vê os <strong>totais reais</strong> de Privacidade, sem a lista de operações e fornecedores. A lista
                      mostra onde estão os dados pessoais e fica com o Encarregado, a equipe de GRC e o dono de risco da área. Para
                      agir num item, fale com o Encarregado.
                    </span>
                  </p>
                )}
                {painel(byGroup("privacidade"))}
              </>
            ),
            tprm: failed.tprm ? falhou : painel(byGroup("tprm")),
          }}
        />

        {refDate && (
          <p className="text-xs text-muted-foreground">
            A cada dia a plataforma guarda uma medida que ninguém altera. A tendência compara os últimos {TREND_DAYS} dias
            {areaTrend && " das suas áreas"} e aparece a partir de 3 medidas. Fórmulas, metas e normas na{" "}
            <a
              href="https://github.com/tanilobarbosa-Cyber/tprm-platform/blob/main/docs/propostas/indicadores-privacidade.md"
              className="text-primary-text underline underline-offset-2"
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

/** O que está bem fica embaixo, numa tabela só (página 30). */
function Tabela({ titulo, rows, semDados = false }: { titulo: string; rows: IndicatorRow[]; semDados?: boolean }) {
  return (
    <Card className="rola-x relative overflow-x-auto p-5">
      <h3 className="mb-2 text-lg font-semibold">{titulo}</h3>
      <table className="w-full min-w-[36rem] text-sm">
        <caption className="sr-only">{titulo}</caption>
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Indicador</th>
            <th scope="col" className="py-2 pr-3 font-medium">Módulo</th>
            <th scope="col" className="py-2 pr-3 font-medium">{semDados ? "Por quê" : "Valor"}</th>
            <th scope="col" className="py-2 font-medium">Meta</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const v = formatValue(r);
            return (
              <tr key={r.code} className="border-b last:border-0">
                <td className="py-2.5 pr-3">
                  <Link href={`/painel/indicadores/${r.code}`} className="font-medium hover:underline">{nomeTela(r)}</Link>
                </td>
                <td className="py-2.5 pr-3"><ModuloTag grupo={groupOf(r.code)} /></td>
                <td className="py-2.5 pr-3">
                  {semDados ? motivoSemDados(r) : <span className="tabular-nums">{v.main}{v.sub && <span className="text-muted-foreground"> ({v.sub})</span>}</span>}
                </td>
                <td className="whitespace-nowrap py-2.5">{metaCurta(r).replace(/^Meta: /, "")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
