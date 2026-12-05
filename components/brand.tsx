import { cn } from "@/lib/utils";

/** Logo: geometric shield with three connected nodes (the organization and its third parties). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="7" className="fill-brand" />
      <path
        d="M16 5.5l8.5 3.2v6.4c0 5.3-3.6 9.7-8.5 11.4-4.9-1.7-8.5-6.1-8.5-11.4V8.7z"
        fill="none"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M16 11.2L12.2 18.3M16 11.2l3.8 7.1M12.2 18.3h7.6" stroke="#5eead4" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="16" cy="11.2" r="1.9" fill="#fff" />
      <circle cx="12.2" cy="18.3" r="1.9" fill="#fff" />
      <circle cx="19.8" cy="18.3" r="1.9" fill="#fff" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <BrandMark />
      TPRM Platform
    </span>
  );
}
