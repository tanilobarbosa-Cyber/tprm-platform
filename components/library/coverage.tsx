import { cn } from "@/lib/utils";

export type Coverage = { framework_id: string; code: string; name: string; total: number; covered: number };

/** Share of each framework's mapped requirements covered by the questionnaire. */
export function CoverageBars({ rows }: { rows: Coverage[] }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const pct = r.total ? Math.round((r.covered / r.total) * 100) : 0;
        return (
          <li key={r.framework_id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{r.name}</span>
              <span className="tabular-nums text-muted-foreground">
                {r.covered}/{r.total} · <span className="font-medium text-foreground">{pct}%</span>
              </span>
            </div>
            <div
              className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Cobertura de ${r.name}`}
            >
              <div className={cn("h-full rounded-full", pct >= 80 ? "bg-primary" : pct >= 50 ? "bg-warning" : "bg-destructive")} style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
