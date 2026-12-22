import { ROLE_LABEL } from "@/lib/vendors/labels";
import { ROPA_READERS } from "@/lib/privacy/ropa";
import { RIPD_READERS } from "@/lib/privacy/ripd";
import Link from "next/link";
import { NotificationBell } from "@/components/notifications/bell";
import { DemoTourLoader } from "@/components/app/demo-tour-loader";
import {
  BarChart3,
  Building2,
  ClipboardList,
  FilePlus2,
  FileSignature,
  FileText,
  Gauge,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Library,
  Menu,
  ScrollText,
  ShieldAlert,
  SlidersHorizontal,
  Stamp,
  UserLock,
  Users,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { AUDIT_LOG_READERS, CONFIG_MENU_ROLES } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";

type NavItem = { href: string; label: string; icon: LucideIcon; ready: boolean; adminOnly?: boolean; roles?: readonly string[] };
type NavGroup = { title?: string; hint?: string; items: NavItem[] };

/**
 * Navigation by module: Fornecedores and Privacidade feed the Riscos core.
 * Menu only: every page still checks session, MFA and role on the server, and RLS
 * filters the data. Hiding an item here is never the access control.
 */
const groups: NavGroup[] = [
  {
    items: [
      { href: "/painel", label: "Visão geral", icon: LayoutDashboard, ready: true },
      { href: "/painel/indicadores", label: "Indicadores", icon: BarChart3, ready: true },
    ],
  },
  {
    title: "Fornecedores (TPRM)",
    items: [
      { href: "/painel/solicitacoes", label: "Solicitações", icon: FilePlus2, ready: true },
      { href: "/painel/fornecedores", label: "Cadastro de fornecedores", icon: Building2, ready: true },
      { href: "/painel/avaliacoes", label: "Avaliações", icon: ClipboardList, ready: true },
      { href: "#contratos", label: "Contratos", icon: FileSignature, ready: false },
    ],
  },
  {
    title: "Privacidade",
    items: [
      { href: "/painel/privacidade/ropa", label: "Inventário (ROPA)", icon: UserLock, ready: true, roles: ROPA_READERS },
      { href: "/painel/privacidade/ripd", label: "Triagem de RIPD", icon: FileText, ready: true, roles: RIPD_READERS },
    ],
  },
  {
    title: "Riscos",
    hint: "núcleo",
    items: [
      { href: "/painel/riscos", label: "Registro de riscos", icon: ShieldAlert, ready: true },
      { href: "/painel/riscos/aceites", label: "Aceites de risco", icon: Stamp, ready: true },
      { href: "/painel/riscos/apetite", label: "Apetite de risco", icon: Gauge, ready: true },
      { href: "#candidatos", label: "Fila de candidatos", icon: Inbox, ready: false },
    ],
  },
  {
    title: "Configuração",
    items: [
      { href: "/painel/biblioteca", label: "Biblioteca de controles", icon: Library, ready: true, roles: CONFIG_MENU_ROLES },
      { href: "/painel/questionarios", label: "Modelos de questionário", icon: ListChecks, ready: true, roles: CONFIG_MENU_ROLES },
      { href: "/painel/areas", label: "Áreas e pessoas", icon: Users, ready: true, roles: CONFIG_MENU_ROLES },
      { href: "/painel/modelo-scorecard", label: "Modelo do scorecard", icon: SlidersHorizontal, ready: true, roles: CONFIG_MENU_ROLES },
      { href: "/painel/visitantes", label: "Visitantes da demo", icon: UserPlus, ready: true, adminOnly: true },
      { href: "/painel/trilha", label: "Trilha de auditoria", icon: ScrollText, ready: true, roles: AUDIT_LOG_READERS },
    ],
  },
];

function NavList({ active, isAdmin, roleKey }: { active: string; isAdmin: boolean; roleKey: string | undefined }) {
  return (
    <nav className="flex-1 space-y-4 overflow-y-auto p-3">
      {groups.map((g, i) => {
        const items = g.items.filter((i) => (isAdmin || !i.adminOnly) && (!i.roles || (!!roleKey && i.roles.includes(roleKey))));
        // A group whose items are all filtered out for this role disappears with its title.
        if (items.length === 0) return null;
        return (
          <div key={g.title ?? i} className="space-y-1">
            {g.title && (
              <p className="flex items-baseline gap-2 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {g.title}
                {g.hint && <span className="font-normal normal-case tracking-normal">· {g.hint}</span>}
              </p>
            )}
            {items.map(({ href, label, icon: Icon, ready }) =>
              ready ? (
                <Link
                  key={label}
                  href={href}
                  aria-current={href === active ? "page" : undefined}
                  className={
                    href === active
                      ? "flex items-center gap-3 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground"
                      : "flex items-center gap-3 rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  }
                >
                  <Icon className="size-4" aria-hidden="true" /> {label}
                </Link>
              ) : (
                <span
                  key={label}
                  aria-disabled="true"
                  className="flex items-center gap-3 rounded-md px-3 py-1.5 text-sm text-muted-foreground/70"
                >
                  <Icon className="size-4" aria-hidden="true" /> {label}
                  <Badge variant="outline" className="ml-auto text-[10px]">em breve</Badge>
                </span>
              ),
            )}
          </div>
        );
      })}
    </nav>
  );
}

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
  // Menu only: the page and list_visitors() refuse anyone but the admin anyway.
  // Pages pass the label ("Encarregado (DPO)"); accept the raw key ("dpo") too, so a page that
  // forgets the label does not hide menu items. Items with "roles" (ROPA, RIPD, Configuração) are menu only:
  // the page and RLS refuse the other roles anyway.
  const roleKey = user.role in ROLE_LABEL ? user.role : Object.keys(ROLE_LABEL).find((k) => ROLE_LABEL[k] === user.role);
  const isAdmin = roleKey === "admin";
  return (
    <div className="flex min-h-dvh">
      <aside className="hidden w-72 shrink-0 flex-col border-r bg-card md:flex" aria-label="Navegação principal">
        <div className="flex h-16 items-center border-b px-5">
          <Link href="/painel" className="rounded-md">
            <Brand className="text-sm" />
          </Link>
        </div>
        <NavList active={active} isAdmin={isAdmin} roleKey={roleKey} />
        <div className="border-t p-4 text-xs text-muted-foreground">Ambiente com dados sintéticos</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b bg-card px-4 sm:px-6">
          <details className="relative md:hidden">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-accent/60">
              <Menu className="size-5" aria-hidden="true" /> Menu
            </summary>
            <div className="absolute left-0 top-11 z-50 flex max-h-[80dvh] w-72 flex-col rounded-md border bg-card shadow-lg">
              <NavList active={active} isAdmin={isAdmin} roleKey={roleKey} />
            </div>
          </details>
          <Link href="/painel" className="rounded-md md:hidden">
            <Brand className="text-sm" />
          </Link>
          <div className="ml-auto flex items-center gap-3">
            {/* Tour da demo: abre sozinho para o visitante; o admin só o revê (para conferir). */}
            {(roleKey === "visitante" || isAdmin) && <DemoTourLoader autoStart={roleKey === "visitante"} />}
            <NotificationBell />
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-medium">{user.name}</p>
              <p className="text-xs text-muted-foreground">{(roleKey && ROLE_LABEL[roleKey]) || user.role}</p>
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
        <main className="flex-1 p-4 sm:p-8">
          {roleKey === "auditor" && (
            <p role="status" className="mb-6 rounded-md border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
              Modo auditor: você lê tudo, inclusive a trilha de auditoria, mas não altera nada. Seu acesso fica registrado.
            </p>
          )}
          {roleKey === "visitante" && (
            <p role="status" className="mb-6 rounded-md border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
              Modo visitante: você vê a demo com dados sintéticos, mas não altera nada. Botões de ação vão recusar.
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

