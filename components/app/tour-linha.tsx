import { TOUR_MODULOS, type TourModulo } from "@/lib/demo/tour";
import { cn } from "@/lib/utils";

/** A linha do Centerline como progresso do tour: o anel marca o módulo da parada atual. */
export function TourLinha({ atual, className }: { atual: TourModulo; className?: string }) {
  const k = TOUR_MODULOS.indexOf(atual);
  return (
    <ol aria-label="Módulos do tour" className={cn("flex", className)}>
      {TOUR_MODULOS.map((m, i) => (
        <li key={m} aria-current={i === k ? "step" : undefined} className="flex-1 text-center">
          <span aria-hidden="true" className="relative flex h-6 items-center justify-center">
            <span className={cn("absolute inset-x-0 h-0.5", i < k ? "bg-brand-accent" : "bg-brand-panel-foreground/30")} />
            {i === k ? (
              <span className="relative flex size-6 items-center justify-center rounded-full border-[3px] border-brand-accent bg-brand-panel">
                <span className="size-2 rounded-full bg-brand-accent" />
              </span>
            ) : (
              <span className={cn("relative size-3 rounded-full", i < k ? "bg-brand-accent" : "bg-brand-panel-foreground")} />
            )}
          </span>
          <span className={cn("mt-1 block text-xs", i === k ? "font-semibold" : "text-brand-panel-foreground/75")}>{m}</span>
        </li>
      ))}
    </ol>
  );
}
