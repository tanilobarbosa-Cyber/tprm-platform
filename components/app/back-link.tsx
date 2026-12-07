import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/**
 * "Voltar" for detail pages: looks like a button and has a 40px tap target, so it is
 * easy to find and to hit. First-level pages don't get one (the side menu covers them).
 */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="mb-3 inline-flex min-h-10 items-center gap-2 rounded-md border bg-background px-3 text-sm font-medium text-primary shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {label}
    </Link>
  );
}
