import { CELL_CLASS, riskLevel } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { ancoraRisco, numeroRisco } from "@/lib/riscos/filtro";

export type MatrixRisk = {
  code: string;
  title: string;
  likelihood: number;
  impact: number;
  residual_likelihood: number;
  residual_impact: number;
};

const SCALE = [1, 2, 3, 4, 5];

/** 5x5 heat map: solid dot = residual risk, dashed dot = inherent risk (before controls). */
export function RiskMatrix({ risks }: { risks: MatrixRisk[] }) {
  return (
    <figure>
      <div className="flex gap-2">
        <div className="flex w-5 items-center justify-center">
          <span className="-rotate-90 whitespace-nowrap text-xs text-muted-foreground">Probabilidade</span>
        </div>
        <div className="flex-1">
          <div className="grid grid-cols-[1.25rem_repeat(5,minmax(0,1fr))] gap-1">
            {[...SCALE].reverse().map((l) => (
              <Row key={l} l={l} risks={risks} />
            ))}
            <span />
            {SCALE.map((i) => (
              <span key={i} className="pt-1 text-center text-xs text-muted-foreground">{i}</span>
            ))}
          </div>
          <p className="mt-1 text-center text-xs text-muted-foreground">Impacto</p>
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-full bg-foreground" aria-hidden="true" /> residual (depois dos controles)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-full border-2 border-dashed border-foreground" aria-hidden="true" /> inerente (antes)
        </span>
        <span>Clique no número para abrir o risco.</span>
      </figcaption>
    </figure>
  );
}

function Row({ l, risks }: { l: number; risks: MatrixRisk[] }) {
  return (
    <>
      <span className="flex items-center justify-center text-xs text-muted-foreground">{l}</span>
      {SCALE.map((i) => {
        const residual = risks.filter((r) => r.residual_likelihood === l && r.residual_impact === i);
        const inherent = risks.filter(
          (r) =>
            r.likelihood === l &&
            r.impact === i &&
            (r.likelihood !== r.residual_likelihood || r.impact !== r.residual_impact),
        );
        const label =
          `Probabilidade ${l}, impacto ${i}, nota ${l * i}. ` +
          (residual.length ? `Residual: ${residual.map((r) => r.code).join(", ")}. ` : "") +
          (inherent.length ? `Inerente: ${inherent.map((r) => r.code).join(", ")}.` : "");
        return (
          <div
            key={i}
            aria-label={label}
            role="group"
            className={cn(
              "flex aspect-[5/4] flex-wrap content-center items-center justify-center gap-1 rounded-md p-1",
              CELL_CLASS[riskLevel(l * i)],
            )}
          >
            {inherent.map((r) => (
              <a
                key={`i${r.code}`}
                href={`#${ancoraRisco(r.code)}`}
                title={`${r.code} inerente: ${r.title}`}
                className="flex h-6 min-w-6 px-1 items-center justify-center rounded-full border-2 border-dashed border-foreground/80 text-[11px] font-semibold text-foreground"
              >
                <span className="sr-only">RISCO-</span>{numeroRisco(r.code)}
              </a>
            ))}
            {residual.map((r) => (
              <a
                key={`r${r.code}`}
                href={`#${ancoraRisco(r.code)}`}
                title={`${r.code} residual: ${r.title}`}
                className="flex h-6 min-w-6 px-1 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background ring-2 ring-background"
              >
                <span className="sr-only">RISCO-</span>{numeroRisco(r.code)}
              </a>
            ))}
          </div>
        );
      })}
    </>
  );
}
