import { Eye } from "lucide-react";
import { CONFIG_MENU_ROLES } from "@/lib/rbac";

/**
 * Aviso para quem chega por link a uma tela de Configuração que não está no seu menu (hoje: o
 * dono de risco). É só informação: o banco já recusa qualquer gravação desse papel aqui.
 */
export function ReadOnlyNotice({ role }: { role: string | null }) {
  if (!role || (CONFIG_MENU_ROLES as readonly string[]).includes(role)) return null;
  return (
    <p role="note" className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
      <Eye className="size-4" aria-hidden="true" />
      Somente leitura: esta tela é da equipe de GRC e não faz parte do seu menu.
    </p>
  );
}
