import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Visible "back" link for detail pages (breadcrumbs stay below it). */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline print:hidden"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {label}
    </Link>
  );
}
