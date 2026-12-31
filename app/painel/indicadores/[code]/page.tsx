import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { GraficoEvolucao } from "@/components/indicators/evolucao";
import { ModuloTag } from "@/components/indicators/modulo";
import { IndicatorStatusBadge } from "@/components/indicators/status-badge";
import {
  INDICATOR_CODE,
  canSeeDetail,
  formatValue,
  groupOf,
  hasAreaTrend,
  isOff,
  sumAreaSnapshots,
  trendOf,
  type IndicatorRow,
  type Snapshot,
} from "@/lib/indicators/catalog";
import { FICHA, destino, diasSemMedida, evolucao, fonteDe, fraseAntes, mesmaConta, refVisivel, situacao, type Fontes, type ItemIndicador } from "@/lib/indicators/detalhe";
import { lerFotos } from "@/lib/indicators/fotos";
import { NOME_TELA, metaCurta, motivoSemDados, nomeTela, textoCriticos, tituloLista } from "@/lib/indicators/tela";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { cn } from "@/lib/utils";
import { dia, hojeISO, somarMeses } from "@/lib/datas";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: NOME_TELA[(await params).code] ?? "Indicador" };
}

const FONTE = {
  operacoes: ["processing_activities", "id, code"],
  triagens: ["ripd_screenings", "id, code"],
  fornecedores: ["vendors", "id, name"],
  riscos: ["risk_register", "id"],
  acoes: ["remediation_actions", "id, risk_id, vendor_id"],
} as const;

/** Detalhe do indicador, UX-17h2 (página 31): o número, como é calculado, a evolução e a lista que o explica. */
export default async function IndicadorDetalhePage({ params }: Props) {
  const { code } = await params;
  if (!INDICATOR_CODE.test(code) || !NOME_TELA[code]) notFound();
  const { supabase, name, role } = await requireStaff();
  const grupo = groupOf(code);
  const privacy = grupo === "privacidade";
  // Itens: em Privacidade o banco recusa CISO e comitê (043); em Terceiros e Riscos todo membro lê, no próprio escopo (045).
  const allowed = canSeeDetail(code, role);
  // O dono de risco não lê a foto da empresa (047): lê a foto por área (048), que a RLS limita às áreas dele.
  const porArea = role === "risk_owner";
  const desde = `${somarMeses(hojeISO(), -5).slice(0, 7)}-01`;
  const fonte = allowed ? fonteDe(code) : null;

  const [todos, lista, fotos, origem] = await Promise.all([
    supabase.rpc(privacy ? "privacy_indicators" : "tprm_risk_indicators"),
    allowed ? supabase.rpc(privacy ? "privacy_indicator_detail" : "tprm_risk_indicator_detail", { p_code: code }) : null,
    lerFotos(supabase, porArea, desde, code),
    fonte ? supabase.from(FONTE[fonte][0]).select(FONTE[fonte][1]).limit(5000) : null,
  ]);
  const ind = ((todos.data ?? []) as IndicatorRow[]).find((r) => r.code === code);
  const rows = (lista?.data ?? []) as ItemIndicador[];
  const fontes: Fontes = fonte && origem?.data ? { [fonte]: origem.data } : {};

  const semSerie = porArea && ind && !hasAreaTrend(ind);
  const conta = mesmaConta(fotos, ind?.formula_version ?? 1, hojeISO());
  const snaps: Snapshot[] = porArea ? sumAreaSnapshots(conta.snaps) : conta.snaps;
  const evo = ind && !semSerie ? evolucao(ind.unit, snaps, porArea ? undefined : ind) : null;
  const buracos = evo ? diasSemMedida(evo) : 0;
  const antes = ind && evo ? fraseAntes(ind.unit, evo) : "";
  const tendencia = ind && evo && evo.barras.length >= 3
    ? trendOf({ unit: "contagem", direction: ind.direction }, evo.barras.map((b) => ({ code, ref_date: b.dia, value: b.valor, denominator: null }))).label
    : null;

  const v = ind ? formatValue(ind) : null;
  const criticos = ind ? textoCriticos(ind) : "";
  const medido = ind && ind.status !== "sem_dados" && ind.value !== null;
  const ficha = FICHA[code];
  const titulo = ind ? nomeTela(ind) : NOME_TELA[code];

  return (
    <AppShell active="/painel/indicadores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <Breadcrumbs items={[{ label: "Indicadores", href: "/painel/indicadores" }, { label: titulo }]} />
            <h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <ModuloTag grupo={grupo} />
              {ind && <span>{metaCurta(ind)}</span>}
              <span>Código {code}</span>
            </p>
          </div>
          {allowed && rows.length > 0 && (
            <a href={`/painel/indicadores/${code}/csv`} className={buttonVariants({ variant: "outline" })} download>
              Exportar CSV
            </a>
          )}
        </div>

        {!ind || !v ? (
          <Card role="alert" className="p-5 text-sm">
            Não foi possível calcular este indicador agora. Recarregue a página; se continuar, fale com o admin.
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] [&>*]:min-w-0">
            <Card className="p-5">
              <h2 className="text-sm text-muted-foreground">Hoje{ind.scope === "minhas_areas" && ", no que é seu"}</h2>
              {medido ? (
                <>
                  <p className="mt-1 text-5xl font-semibold tracking-tight tabular-nums">{v.main}</p>
                  {(v.sub || (criticos && ind.critical_value !== ind.value)) && (
                    <p className="mt-1 text-sm text-muted-foreground">{[v.sub, criticos && ind.critical_value !== ind.value ? `${criticos} fora` : ""].filter(Boolean).join("; ")}</p>
                  )}
                  <div className="mt-3"><IndicatorStatusBadge status={ind.status} /></div>
                  {antes && (
                    <p className="mt-3 text-sm">
                      {antes}{" "}
                      {tendencia && (
                        <strong className={cn(tendencia === "Melhorando" && "text-success-text", tendencia === "Piorando" && "text-destructive")}>{tendencia}</strong>
                      )}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-sm">
                  <strong className="block text-lg">Ainda sem número</strong>
                  {motivoSemDados(ind)}
                </p>
              )}
              <dl className="mt-4 space-y-3 border-t pt-4 text-sm">
                <div><dt className="text-muted-foreground">Como é calculado</dt><dd className="mt-0.5 font-medium">{ficha.calculo}</dd></div>
                <div><dt className="text-muted-foreground">Quem responde</dt><dd className="mt-0.5 font-medium">{ficha.dono}</dd></div>
                <div><dt className="text-muted-foreground">Quem acompanha</dt><dd className="mt-0.5 font-medium">{ficha.acompanha}</dd></div>
              </dl>
            </Card>

            <Card className="p-5">
              <h2 className="text-lg font-semibold">Evolução</h2>
              {conta.desde && (
                <p className="text-sm text-muted-foreground">
                  A conta deste indicador mudou. A evolução começa em {dia(conta.desde)}, sem as medidas da conta antiga.
                </p>
              )}
              {evo && evo.barras.length >= 2 ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    {evo.por === "mes" ? "A última medida de cada mês." : "Uma medida por dia. Vira uma barra por mês quando houver 2 meses de história."}
                    {porArea && " Soma só as suas áreas, então pode diferir do número de hoje, que também conta o que é seu em outras áreas."}
                  </p>
                  {buracos > 0 && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {buracos === 1 ? "Falta 1 dia" : `Faltam ${buracos} dias`} neste gráfico: a medida não foi gravada {buracos === 1 ? "nesse dia" : "nesses dias"}.
                    </p>
                  )}
                  <GraficoEvolucao evolucao={evo} unit={ind.unit} meta={ind.direction === "info" ? null : ind.target} grupo={grupo} />
                </>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  {semSerie
                    ? "Este indicador não tem evolução por área. Quem vê a empresa inteira acompanha a evolução."
                    : "Ainda não há medidas de dias diferentes para comparar. A plataforma guarda uma por dia."}
                </p>
              )}
            </Card>
          </div>
        )}

        {!allowed ? (
          <Card className="p-5 text-sm">
            Seu papel vê o total deste indicador, sem a lista. A lista mostra onde estão os dados pessoais e fica com o Encarregado, a
            equipe de GRC e o dono de risco da área. Para agir num item, fale com o Encarregado.
          </Card>
        ) : lista?.error ? (
          <Card role="alert" className="p-5 text-sm">Não foi possível carregar a lista agora. Recarregue a página.</Card>
        ) : rows.length === 0 ? (
          code !== "RISK-07" && <EmptyState icon={CircleCheck} title="Nada para resolver" description="Nenhum item deste indicador está na lista hoje." />
        ) : (
          <Card className="rola-x relative overflow-x-auto p-5">
            <h2 className="text-lg font-semibold">{tituloLista(code, rows.length)}</h2>
            <p className="mb-2 text-sm text-muted-foreground">
              {ind?.unit === "dias" ? "O que entrou na conta nos últimos 90 dias." : ind && !isOff(ind) ? "O indicador está dentro da meta, mas estes ainda pedem ação." : "O que resolver para voltar à meta."}
            </p>
            <table className="w-full text-sm">
              <caption className="sr-only">{titulo}: itens e onde resolver cada um</caption>
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Item</th>
                  <th scope="col" className="py-2 pr-3 font-medium max-sm:hidden">Situação</th>
                  <th scope="col" className="py-2 font-medium"><span className="sr-only">Onde resolver</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  // Quando todos são críticos, o selo não separa nada.
                  const texto = (
                    <>
                      {situacao(r.note)}
                      {r.critical && !rows.every((x) => x.critical) && <Badge variant="warning" className="ml-2">Crítico</Badge>}
                    </>
                  );
                  const d = destino(code, r, fontes);
                  const apoio = [refVisivel(r.item_ref), r.area_name].filter(Boolean).join(" · ");
                  return (
                    <tr key={`${r.item_ref ?? ""}-${r.item_name}-${i}`} className="border-b last:border-0">
                      <td className="py-3 pr-3">
                        <span className="font-medium">{r.item_name}</span>
                        {apoio && <span className="block text-xs text-muted-foreground">{apoio}</span>}
                        {/* No celular a situação fica embaixo do nome, para o botão caber na tela. */}
                        <span className="mt-1 block sm:hidden">{texto}</span>
                      </td>
                      <td className="py-3 pr-3 max-sm:hidden">{texto}</td>
                      <td className="py-3 text-right">
                        {d && (
                          <Link href={d.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
                            {d.label}<span className="sr-only">: {r.item_name}</span>
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
