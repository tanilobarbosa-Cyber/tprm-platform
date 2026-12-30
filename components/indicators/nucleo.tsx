import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IndicatorStatusBadge } from "@/components/indicators/status-badge";
import { Sparkline } from "@/components/indicators/sparkline";
import { cn } from "@/lib/utils";
import { formatValue, type IndicatorRow, type Trend } from "@/lib/indicators/catalog";
import { metaCurta, nomeTela, textoLink, type Nucleo } from "@/lib/indicators/tela";

/** Os outros indicadores do núcleo que ficam sempre à vista: avaliação, revisão, dono e aceite. */
const APOIO: [string, string][] = [
  ["RISK-04", "Sem avaliação há mais de 30 dias"],
  ["RISK-01", "Revisão em dia (altos e críticos)"],
  ["RISK-05", "Sem dono"],
  ["RISK-09", "Aceites vencidos"],
];
const COR: Partial<Record<IndicatorRow["status"], string>> = {
  vermelho: "text-destructive",
  amarelo: "text-warning-text",
  verde: "text-success-text",
};

/** Riscos no centro (pedido de Tanilo, 23/12/2026): o RISK-03 grande, aberto por assunto com o limite de cada um. */
export function NucleoRiscos({ principal, riscos, nucleo, trend }: { principal: IndicatorRow; riscos: IndicatorRow[]; nucleo: Nucleo | null; trend?: Trend }) {
  const v = formatValue(principal);
  const total = Number(principal.value ?? 0);
  const maior = Math.max(1, ...(nucleo?.porAssunto.map((a) => a.n) ?? [1]));
  const apoio = APOIO.flatMap(([code, label]) => {
    const r = riscos.find((x) => x.code === code);
    return r ? [{ r, label }] : [];
  });
  return (
    <Card className="border-t-4 border-t-module-risk p-5 sm:p-6" data-tour="indicadores">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-module-risk">Riscos · núcleo</p>
          <h2 className="text-lg font-semibold">{nomeTela(principal)}</h2>
        </div>
        <IndicatorStatusBadge status={principal.status} />
      </div>

      <div className="mt-3 grid gap-6 lg:grid-cols-2 lg:gap-10 [&>*]:min-w-0">
        <div>
          <p className="text-6xl font-semibold leading-tight tabular-nums">
            {v.main}
            {nucleo && (
              <span className="ml-3 text-base font-normal text-muted-foreground">
                de {nucleo.abertos} {nucleo.abertos === 1 ? "risco aberto" : "riscos abertos"}
              </span>
            )}
          </p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {metaCurta(principal)}. Só conta risco sem aceite válido.
            {trend && trend.label !== "Poucos dias" && <Sparkline trend={trend} />}
          </p>
          {nucleo?.maisAlto && (
            <p className="mt-3 text-sm">
              O mais alto: <strong>{nucleo.maisAlto.title}</strong>, nota residual {nucleo.maisAlto.residual}
              {nucleo.maisAlto.limite !== null && <> para um limite de {nucleo.maisAlto.limite}</>}.
            </p>
          )}
          <Link href="/painel/indicadores/RISK-03" className={cn(buttonVariants({ variant: total > 0 ? "default" : "outline" }), "mt-4")}>
            {textoLink("RISK-03", total)}
          </Link>
        </div>

        {nucleo && (
          <div>
            <h3 className="text-sm font-semibold">Riscos acima do limite de cada assunto</h3>
            <ul className="mt-2 space-y-1">
              {nucleo.porAssunto.map((a) => (
                <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-1 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_1.5rem_auto]">
                  <span>{a.label}</span>
                  <span aria-hidden="true" className="hidden h-3.5 overflow-hidden rounded bg-muted sm:block">
                    <span className="block h-full rounded bg-module-risk" style={{ width: `${(100 * a.n) / maior}%` }} />
                  </span>
                  <span className="text-right font-semibold tabular-nums">
                    {a.n}
                    <span className="sr-only"> {a.n === 1 ? "risco" : "riscos"}</span>
                  </span>
                  <span className="w-28 text-xs text-muted-foreground">{a.limite === null ? "sem limite" : `acima da nota ${a.limite}`}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <ul className="mt-5 grid grid-cols-2 gap-4 border-t pt-4 lg:grid-cols-4 [&>*]:min-w-0">
        {apoio.map(({ r, label }) => {
          const a = formatValue(r);
          return (
            <li key={r.code}>
              <Link href={`/painel/indicadores/${r.code}`} className="text-sm hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                {label}
              </Link>
              <p className={cn("text-2xl font-semibold tabular-nums", COR[r.status])}>{a.main}</p>
              <p className="text-xs text-muted-foreground">
                {a.sub ? `${a.sub}. ` : ""}
                {metaCurta(r)}
              </p>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
