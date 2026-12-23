import { cn } from "@/lib/utils";

/**
 * A linha do Centerline (identidade aprovada em 20/12/2026, páginas 46 e 49 do desenho):
 * terceiros e indicadores nas pontas, riscos e privacidade no centro, com o anel teal.
 * Os rótulos são opcionais; sem eles, a linha é só ilustração (aria-hidden).
 */
export function LinhaCenterline({
  rotulos,
  className,
}: {
  rotulos?: { ponta1: string; centro: string; ponta2: string; detalhe?: [string, string, string] };
  className?: string;
}) {
  return (
    <div className={cn("w-full", className)}>
      <svg viewBox="0 0 600 60" aria-hidden="true" className="w-full" preserveAspectRatio="xMidYMid meet">
        <path d="M0 30H600" strokeWidth="3" strokeLinecap="round" className="stroke-brand-panel-foreground/30" />
        <circle cx="100" cy="30" r="10" className="fill-brand-panel-foreground" />
        <circle cx="500" cy="30" r="10" className="fill-brand-panel-foreground" />
        <circle cx="300" cy="30" r="24" strokeWidth="5" className="fill-brand-panel stroke-brand-accent" />
        <circle cx="300" cy="30" r="13" className="fill-brand-accent" />
      </svg>
      {rotulos && (
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
          {[rotulos.ponta1, rotulos.centro, rotulos.ponta2].map((r, i) => (
            <div key={r}>
              <dt className="font-semibold">{r}</dt>
              {rotulos.detalhe && <dd className="mt-1 text-brand-panel-foreground/75">{rotulos.detalhe[i]}</dd>}
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
