import Link from "next/link";
import { Card } from "@/components/ui/card";
import { IndicatorStatusBadge } from "@/components/indicators/status-badge";
import { INDICATOR_OBJECTIVE, formatTarget, formatValue, type IndicatorRow } from "@/lib/indicators/catalog";

/**
 * Cartão de um indicador. Reusa Card e Badge (consistência, ISO 9241-161); a faixa tem ícone e
 * texto, nunca só cor (ISO 9241-171); o link tem foco visível e nome completo para leitor de tela.
 */
export function IndicatorCard({ row, detail }: { row: IndicatorRow; detail: boolean }) {
  const v = formatValue(row);
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-xs text-muted-foreground">{row.code}</p>
          <h4 className="font-medium leading-snug">{row.name}</h4>
        </div>
        <IndicatorStatusBadge status={row.status} />
      </div>
      <div>
        <p className="text-3xl font-semibold tabular-nums">{v.main}</p>
        {v.sub && <p className="text-xs text-muted-foreground">{v.sub}</p>}
      </div>
      <p className="text-sm text-muted-foreground">{INDICATOR_OBJECTIVE[row.code]}</p>
      <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-1 border-t pt-3 text-xs">
        <dt className="text-muted-foreground">Meta</dt>
        <dd className="text-right">{formatTarget(row)}</dd>
        {row.critical_value !== null && (
          <>
            <dt className="text-muted-foreground">Críticos fora da meta</dt>
            <dd className="text-right tabular-nums">{row.critical_value}</dd>
          </>
        )}
      </dl>
      {detail && (
        <Link
          href={`/painel/indicadores/${row.code}`}
          className="rounded-sm text-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Ver itens<span className="sr-only"> de {row.code}, {row.name}</span>
        </Link>
      )}
    </Card>
  );
}
