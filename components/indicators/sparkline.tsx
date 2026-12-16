import type { Trend } from "@/lib/indicators/catalog";

/**
 * Tendência dos últimos 30 dias pela foto diária. O leitor de tela ouve o rótulo ("Melhorando",
 * "Piorando", "Estável" ou "Poucos dias"), e o texto aparece ao lado: nunca só a linha (9241-171).
 */
export function Sparkline({ trend, width = 96, height = 24 }: { trend: Trend; width?: number; height?: number }) {
  const v = trend.values;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || 1;
  const step = v.length > 1 ? width / (v.length - 1) : 0;
  const points = v.map((y, i) => `${(i * step).toFixed(1)},${(height - 2 - ((y - min) / span) * (height - 4)).toFixed(1)}`).join(" ");
  const tone =
    trend.label === "Piorando" ? "text-destructive" : trend.label === "Melhorando" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground";
  return (
    <span className={`inline-flex items-center gap-2 text-xs ${tone}`}>
      {v.length > 1 && (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="shrink-0">
          <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      )}
      <span>{trend.label}</span>
    </span>
  );
}
