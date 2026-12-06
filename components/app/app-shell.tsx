import Link from "next/link";
import { NotificationBell } from "@/components/notifications/bell";
import {
  BarChart3,
  Building2,
  ClipboardList,
  FilePlus2,
  FileSignature,
  LayoutDashboard,
  ListChecks,
  Library,
  ShieldAlert,
  Stamp,
  UserLock,
  Users,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { Badge } from "@/components/ui/badge";

const nav = [
  { href: "/painel", label: "Visão geral", icon: LayoutDashboard, ready: true },
  { href: "/painel/solicitacoes", label: "Solicitações", icon: FilePlus2, ready: true },
  { href: "/painel/fornecedores", label: "Fornecedores", icon: Building2, ready: true },
  { href: "/painel/riscos", label: "Registro de riscos", icon: ShieldAlert, ready: true },
  { href: "/painel/riscos/aceites", label: "Aceites de risco", icon: Stamp, ready: true },
  { href: "/painel/questionarios", label: "Questionários", icon: ListChecks, ready: true },
  { href: "/painel/avaliacoes", label: "Avaliações", icon: ClipboardList, ready: true },
  { href: "#", label: "Privacidade", icon: UserLock, ready: false },
  { href: "/painel/biblioteca", label: "Biblioteca de controles", icon: Library, ready: true },
  { href: "#", label: "Contratos", icon: FileSignature, ready: false },
  { href: "#", label: "Indicadores", icon: BarChart3, ready: false },
  { href: "/painel/areas", label: "Áreas e pessoas", icon: Users, ready: true },
];

export function AppShell({
  user,
  logout,
  children,
  active = "/painel",
}: {
  active?: string;
  user: { name: string; role: string };
  logout: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh">
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-card md:flex" aria-label="Navegação principal">
        <div className="flex h-16 items-center border-b px-5">
          <Link href="/painel" className="rounded-md">
            <Brand className="text-sm" />
          </Link>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {nav.map(({ href, label, icon: Icon, ready }) =>
            ready ? (
              <Link
                key={label}
                href={href}
                aria-current={href === active ? "page" : undefined}
                className={
                  href === active
                    ? "flex items-center gap-3 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground"
                    : "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                }
              >
                <Icon className="size-4" aria-hidden="true" /> {label}
              </Link>
            ) : (
              <span
                key={label}
                aria-disabled="true"
                className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground"
              >
                <Icon className="size-4" aria-hidden="true" /> {label}
                <Badge variant="outline" className="ml-auto text-[10px]">em breve</Badge>
              </span>
            ),
          )}
        </nav>
        <div className="border-t p-4 text-xs text-muted-foreground">Ambiente com dados sintéticos</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b bg-card px-4 sm:px-6">
          <Link href="/painel" className="rounded-md md:hidden">
            <Brand className="text-sm" />
          </Link>
          <div className="ml-auto flex items-center gap-3">
            <NotificationBell />
            <div className="text-right leading-tight">
              <p className="text-sm font-medium">{user.name}</p>
              <p className="text-xs text-muted-foreground">{user.role}</p>
            </div>
            <span
              aria-hidden="true"
              className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
            >
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            {logout}
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-8">{children}</main>
      </div>
    </div>
  );
}

