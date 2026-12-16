import Link from "next/link";
import { Card } from "@/components/ui/card";
import { IndicatorStatusBadge } from "@/components/indicators/status-badge";
import { Sparkline } from "@/components/indicators/sparkline";
import { formatValue, metaLine, type IndicatorRow, type Trend } from "@/lib/indicators/catalog";

/**
 * Cartão leve (redesenho de 16/12/2026): código, faixa, nome, valor e uma linha de meta. O objetivo
 * da ficha fica no detalhe. Reusa Card e Badge (9241-161); faixa com ícone e texto (9241-171).
 */
export function IndicatorCard({ row, trend }: { row: IndicatorRow; trend?: Trend }) {
  const v = formatValue(row);
  return (
    <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-2 p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-muted-foreground">{row.code}</span>
        <IndicatorStatusBadge status={row.status} />
      </div>
      <h4 className="text-base font-medium leading-snug">
        <Link
          href={`/painel/indicadores/${row.code}`}
          className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {row.name}
        </Link>
      </h4>
      <p className="text-3xl font-semibold tabular-nums">
        {v.main}
        {v.sub && <span className="ml-2 text-sm font-normal text-muted-foreground">{v.sub}</span>}
      </p>
      <p className="text-sm text-muted-foreground">{metaLine(row)}</p>
      {trend && <Sparkline trend={trend} />}
    </Card>
  );
}
