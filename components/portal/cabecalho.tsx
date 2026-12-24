import { LogOut } from "lucide-react";
import { vendorSignOut } from "@/app/fornecedor/actions";
import { Brand } from "@/components/brand";
import { NotificationBell } from "@/components/notifications/bell";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";

/** Topo igual em todas as telas do portal (páginas 40 a 45): marca, avisos, quem entrou e Sair. */
export function CabecalhoPortal({ contato }: { contato?: string }) {
  return (
    <header className="border-b bg-card print:hidden">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Brand className="text-sm" />
          <span className="hidden text-xs text-muted-foreground sm:inline">Portal do fornecedor</span>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden text-xs text-muted-foreground md:inline">Dados sintéticos</span>
          <NotificationBell />
          {contato && <span className="hidden max-w-48 truncate text-sm font-medium sm:inline">{contato}</span>}
          <ActionForm action={vendorSignOut}>
            <Button type="submit" size="sm" variant="outline"><LogOut aria-hidden="true" /> Sair</Button>
          </ActionForm>
        </div>
      </div>
    </header>
  );
}
