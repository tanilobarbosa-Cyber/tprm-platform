import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type Crumb = { label: string; href?: string };

/**
 * Trail shown at the top of every painel page (NN/g: start at home, current page last
 * and not a link). "Visão geral" is always the first step.
 */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const trail: Crumb[] = [{ label: "Visão geral", href: "/painel" }, ...items];
  return (
    <nav aria-label="Você está em" className="mb-1 print:hidden">
      <ol className="flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
        {trail.map((c, i) => {
          const last = i === trail.length - 1;
          return (
            <li key={`${i}-${c.label}`} className="flex min-w-0 items-center gap-x-1">
              {i > 0 && <ChevronRight className="size-3.5 shrink-0" aria-hidden />}
              {last || !c.href ? (
                <span aria-current={last ? "page" : undefined} className={last ? "truncate font-medium text-foreground" : undefined}>
                  {c.label}
                </span>
              ) : (
                <Link href={c.href} className="inline-flex min-h-8 items-center rounded px-1 hover:bg-muted hover:text-foreground">
                  {c.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
