import Link from "next/link";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { markNotificationsRead } from "@/app/notifications-actions";
import { cn } from "@/lib/utils";
import { safeInternalPath } from "@/lib/security/safe-link";
import { diaHora } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

type Item = { id: string; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };
type Data = { unread: number; items: Item[] };

const fmt = (d: string) => diaHora(d);

/** Bell with the caller's notifications (staff with MFA or vendor contact). Renders nothing for anyone else. */
export async function NotificationBell() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_notifications");
  const n = data as Data | null;
  if (!n) return null;

  return (
    <details className="relative">
      <summary
        className="relative flex size-9 cursor-pointer list-none items-center justify-center rounded-full hover:bg-accent [&::-webkit-details-marker]:hidden"
        aria-label={n.unread ? `Notificações: ${n.unread} não lidas` : "Notificações"}
      >
        <Bell className="size-5" aria-hidden="true" />
        {n.unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
            {n.unread > 9 ? "9+" : n.unread}
          </span>
        )}
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-80 rounded-lg border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b px-4 py-2">
          <p className="text-sm font-semibold">Notificações</p>
          {n.unread > 0 && (
            <ActionForm action={markNotificationsRead}>
              <button type="submit" className="text-xs text-primary hover:underline">Marcar como lidas</button>
            </ActionForm>
          )}
        </div>
        <ul className="max-h-96 divide-y overflow-y-auto">
          {n.items.map((i) => (
            <li key={i.id} className={cn("px-4 py-3 text-sm", !i.read_at && "bg-primary/5")}>
              <Link href={i.link ? safeInternalPath(i.link) : "#"} className="block hover:underline">
                <span className={cn(!i.read_at && "font-medium")}>{i.title}</span>
              </Link>
              {i.body && <p className="mt-0.5 text-xs text-muted-foreground">{i.body}</p>}
              <p className="mt-1 text-[11px] text-muted-foreground">{fmt(i.created_at)}</p>
            </li>
          ))}
          {n.items.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nada por aqui.</li>}
        </ul>
      </div>
    </details>
  );
}
