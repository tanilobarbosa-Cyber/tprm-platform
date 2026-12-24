import { ROLE_LABEL } from "@/lib/vendors/labels";
import { ROPA_READERS } from "@/lib/privacy/ropa";
import { RIPD_READERS } from "@/lib/privacy/ripd";
import Link from "next/link";
import { NotificationBell } from "@/components/notifications/bell";
import { DemoTourLoader } from "@/components/app/demo-tour-loader";
import { TemaBotao } from "@/components/app/tema-botao";
import {
  BarChart3,
  Building2,
  ClipboardList,
  FilePlus2,
  FileText,
  Gauge,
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
  Scale,
  ClipboardCheck,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { AUDIT_LOG_READERS, CONFIG_MENU_ROLES } from "@/lib/rbac";
import { MENU, type MenuAccess, type MenuModule } from "@/lib/nav/menu";
import { RolaXFoco } from "@/components/ui/rola-x-foco";

/** Ícone de cada item; nomes, grupos e acesso ficam em lib/nav/menu.ts. */
const ICON: Record<string, LucideIcon> = {
  "/painel": LayoutDashboard,
  "/painel/indicadores": BarChart3,
  "/painel/solicitacoes": FilePlus2,
  "/painel/fornecedores": Building2,
  "/painel/avaliacoes": ClipboardList,
  "/painel/questionarios": ListChecks,
  "/painel/achados": ClipboardCheck,
  "/painel/decisoes": Scale,
  "/painel/privacidade/ropa": UserLock,
  "/painel/privacidade/ripd": FileText,
  "/painel/riscos": ShieldAlert,
  "/painel/riscos/aceites": Stamp,
  "/painel/riscos/apetite": Gauge,
  "/painel/biblioteca": Library,
  "/painel/modelo-scorecard": SlidersHorizontal,
  "/painel/trilha": ScrollText,
  "/painel/areas": Users,
  "/painel/visitantes": UserPlus,
};

/** Papéis de cada chave de acesso do menu. Menu só: a página e o banco recusam os outros papéis de qualquer jeito. */
const ACCESS: Record<Exclude<MenuAccess, "todos" | "admin">, readonly string[]> = {
  config: CONFIG_MENU_ROLES,
  ropa: ROPA_READERS,
  ripd: RIPD_READERS,
  trilha: AUDIT_LOG_READERS,
};

const canSee = (access: MenuAccess, roleKey: string | undefined) =>
  access === "todos" || (access === "admin" ? roleKey === "admin" : !!roleKey && ACCESS[access].includes(roleKey));

/** Barra de cor do módulo no título do grupo (cor de módulo, nunca de nível de risco). */
const MODULE_BAR: Record<MenuModule, string> = {
  vendors: "border-module-vendors text-module-vendors",
  privacy: "border-module-privacy text-module-privacy",
  risk: "border-module-risk text-module-risk",
};

function NavList({ active, roleKey }: { active: string; roleKey: string | undefined }) {
  return (
    <nav className="flex-1 space-y-4 overflow-y-auto p-3">
      {MENU.map((g, gi) => {
        const items = g.items.filter((i) => canSee(i.access, roleKey));
        // A group whose items are all filtered out for this role disappears with its title.
        if (items.length === 0) return null;
        return (
          <div key={g.title ?? gi} className="space-y-1">
            {g.title && (
              <p
                className={`mx-3 mb-1 border-l-2 pl-2 text-[11px] font-semibold uppercase tracking-wide ${
                  g.module ? MODULE_BAR[g.module] : "border-border text-muted-foreground"
                }`}
              >
                {g.title}
              </p>
            )}
            {items.map(({ href, label }) => {
              const Icon = ICON[href] ?? LayoutDashboard;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={href === active ? "page" : undefined}
                  className={
                    href === active
                      ? "flex min-h-9 items-center gap-3 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground"
                      : "flex min-h-9 items-center gap-3 rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  }
                >
                  <Icon className="size-4" aria-hidden="true" /> {label}
                </Link>
              );
            })}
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
      {/* UX-5, item 31: primeiro Tab da página pula o menu (WCAG 2.4.1). */}
      <a
        href="#conteudo"
        className="sr-only z-[60] rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Pular para o conteúdo
      </a>
      {/* UX-5, item 24: menu e cabeçalho ficam na tela ao rolar; o menu rola sozinho se for maior que a tela. */}
      <aside className="sticky top-0 hidden h-dvh print:!hidden w-72 shrink-0 flex-col overflow-y-auto border-r bg-card md:flex" aria-label="Navegação principal">
        <div className="flex h-16 items-center border-b px-5">
          <Link href="/painel" className="rounded-md">
            <Brand className="text-sm" />
          </Link>
        </div>
        <NavList active={active} roleKey={roleKey} />
        <div className="border-t p-4 text-xs text-muted-foreground">Ambiente com dados sintéticos</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex print:hidden h-16 items-center justify-between gap-4 border-b bg-card px-4 sm:px-6">
          <details className="relative md:hidden">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-accent/60">
              <Menu className="size-5" aria-hidden="true" /> Menu
            </summary>
            <div className="absolute left-0 top-11 z-50 flex max-h-[80dvh] w-72 flex-col rounded-md border bg-card shadow-lg">
              <NavList active={active} roleKey={roleKey} />
              {/* No celular o nome some do topo (UX-4): Minha conta fica no fim do menu. */}
              <Link
                href="/painel/conta"
                aria-current={active === "/painel/conta" ? "page" : undefined}
                className="border-t px-6 py-3 text-sm text-muted-foreground hover:text-foreground"
              >
                Minha conta ({user.name})
              </Link>
            </div>
          </details>
          <Link href="/painel" className="hidden rounded-md sm:block md:hidden">
            <Brand className="text-sm" />
          </Link>
          {/* UX-4, item 10: em 320 px (zoom de 400%) ficam só Menu, sino e Sair (ícone com nome para leitor de tela). */}
          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            {/* Tour da demo: o visitante começa pelo palpite na Início; o admin só o revê (para conferir). */}
            {(roleKey === "visitante" || isAdmin) && <DemoTourLoader visitante={roleKey === "visitante"} />}
            <TemaBotao />
            <NotificationBell />
            {/* UX-15: nome e papel levam à Minha conta (página 39 do desenho). */}
            <Link
              href="/painel/conta"
              aria-current={active === "/painel/conta" ? "page" : undefined}
              className="hidden items-center gap-3 rounded-md px-1 py-0.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex"
            >
              <span className="text-right leading-tight">
                <span className="block text-sm font-medium">{user.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {(roleKey && ROLE_LABEL[roleKey]) || user.role}
                  <span className="sr-only">, abrir Minha conta</span>
                </span>
              </span>
              <span
                aria-hidden="true"
                className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
              >
                {user.name.slice(0, 1).toUpperCase()}
              </span>
            </Link>
            {logout}
          </div>
        </header>
        <main id="conteudo" tabIndex={-1} className="flex-1 p-4 outline-none sm:p-8">
          {roleKey === "auditor" && (
            <p role="status" className="mx-auto mb-6 max-w-6xl rounded-md border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
              Modo auditor: você lê tudo, inclusive a trilha de auditoria, mas não altera nada. Seu acesso fica registrado.
            </p>
          )}
          {roleKey === "visitante" && (
            <p role="status" className="mx-auto mb-6 max-w-6xl rounded-md border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
              Você está em modo leitura. Pode abrir tudo, sem alterar nada. Os dados são sintéticos.
            </p>
          )}
          {children}
        </main>
        <RolaXFoco />
      </div>
    </div>
  );
}

