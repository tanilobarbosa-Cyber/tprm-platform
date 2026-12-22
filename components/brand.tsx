import { cn } from "@/lib/utils";

/**
 * Símbolo Centerline (identidade aprovada em 20/12/2026): placa grafite com a linha central e três nós;
 * o nó do centro, com anel teal, é risco + privacidade. Cores pelos tokens (--brand, --brand-accent).
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="64" height="64" rx="14" className="fill-brand" />
      <path d="M8 32H56" strokeWidth="3" strokeLinecap="round" className="stroke-muted-foreground" />
      <circle cx="16" cy="32" r="4.5" className="fill-brand-foreground" />
      <circle cx="48" cy="32" r="4.5" className="fill-brand-foreground" />
      <circle cx="32" cy="32" r="10" strokeWidth="2.5" className="fill-brand stroke-brand-accent" />
      <circle cx="32" cy="32" r="5" className="fill-brand-accent" />
    </svg>
  );
}

/** Logotipo: símbolo + "centerline" e, opcional, a assinatura "· GRC". */
export function Brand({ className, tagline = false }: { className?: string; tagline?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <BrandMark />
      <span>
        centerline
        {tagline && <span className="font-normal text-muted-foreground"> · GRC</span>}
      </span>
    </span>
  );
}
