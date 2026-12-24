import Link from "next/link";
import { Card } from "@/components/ui/card";
import { IndicatorStatusBadge } from "@/components/indicators/status-badge";
import { ModuloTag } from "@/components/indicators/modulo";
import { Sparkline } from "@/components/indicators/sparkline";
import { formatValue, groupOf, type IndicatorRow, type Trend } from "@/lib/indicators/catalog";
import { metaCurta, nomeTela, textoCriticos } from "@/lib/indicators/tela";

/**
 * Cartão de indicador fora da meta (página 30): módulo, faixa, nome, valor com a meta ao lado, de quem
 * se trata e o link para a lista que explica o número. A faixa tem ícone e texto (9241-171).
 */
export function IndicatorCard({ row, trend, resumo, link }: { row: IndicatorRow; trend?: Trend; resumo: string; link: string }) {
  const v = formatValue(row);
  const nome = nomeTela(row);
  // "8, 8 críticos" não diz nada a mais: o recorte só aparece quando é diferente do número grande.
  const criticos = row.unit === "contagem" && Number(row.critical_value) === Number(row.value) ? "" : textoCriticos(row);
  const sub = [v.sub, criticos].filter(Boolean).join(", ");
  return (
    <Card className="flex min-w-0 flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ModuloTag grupo={groupOf(row.code)} />
        <IndicatorStatusBadge status={row.status} />
      </div>
      <h3 className="mt-3 font-semibold leading-snug">{nome}</h3>
      <p className="mt-1 text-3xl font-semibold tabular-nums">
        {v.main}
        {sub && <span className="ml-2 text-sm font-normal text-muted-foreground">{sub}</span>}
      </p>
      <p className="text-sm text-muted-foreground">{metaCurta(row)}</p>
      <p className="mt-3 text-sm">{resumo}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <Link
          href={`/painel/indicadores/${row.code}`}
          aria-label={`${link}: ${nome}`}
          className="rounded-sm text-sm font-semibold text-primary-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {link}
        </Link>
        {trend && trend.label !== "Poucos dias" && <Sparkline trend={trend} />}
      </div>
    </Card>
  );
}
