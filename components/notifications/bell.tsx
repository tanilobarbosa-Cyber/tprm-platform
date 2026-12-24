import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { markNotificationsRead, markNotificationsSeen, openNotification } from "@/app/notifications-actions";
import { cn } from "@/lib/utils";
import { diaHora } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { BellPanel } from "@/components/notifications/bell-panel";

type Item = { id: string; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };
// unread = não clicados (destaque na lista); new = chegaram depois da última vez que o painel abriu (número do sino, 081).
type Data = { unread: number; new?: number; items: Item[] };

const fmt = (d: string) => diaHora(d);

/**
 * Bell with the caller's notifications (staff with MFA or vendor contact). Renders nothing for anyone else.
 * UX-3b: opening a notice marks only that one as read; the panel closes like a menu (BellPanel).
 * UX-14b (081): the number counts only notices not seen yet; opening the panel zeroes it (as in Atlassian),
 * while each notice stays highlighted until clicked.
 */
export async function NotificationBell() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_notifications");
  const n = data as Data | null;
  if (!n) return null;
  const novos = n.new ?? n.unread;

  return (
    <BellPanel temNovo={novos > 0} onSeen={markNotificationsSeen}>
      <summary
        className="relative flex size-9 cursor-pointer list-none items-center justify-center rounded-full hover:bg-accent [&::-webkit-details-marker]:hidden"
      >
        {/* UX-4b: o nome vai em texto (sr-only), não em aria-label: o VoiceOver do iPhone ignora aria-label
            no summary e lia só "9+" (homologação de 22/12/2026). O número visível fica escondido do leitor. */}
        <span className="sr-only">
          Notificações
          {novos > 0 && <span className="group-data-[visto]:hidden">: {novos} {novos === 1 ? "nova" : "novas"}</span>}
        </span>
        <Bell className="size-5" aria-hidden="true" />
        {novos > 0 && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 group-data-[visto]:hidden flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
            {novos > 9 ? "9+" : novos}
          </span>
        )}
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border bg-card shadow-lg">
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
              <form action={openNotification.bind(null, i.id)} data-aviso="">
                <button type="submit" className="block w-full text-left hover:underline">
                  <span className={cn(!i.read_at && "font-medium")}>{i.title}</span>
                  {!i.read_at && <span className="sr-only"> (não lida)</span>}
                </button>
              </form>
              {i.body && <p className="mt-0.5 text-xs text-muted-foreground">{i.body}</p>}
              <p className="mt-1 text-[11px] text-muted-foreground">{fmt(i.created_at)}</p>
            </li>
          ))}
          {n.items.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nada por aqui.</li>}
        </ul>
      </div>
    </BellPanel>
  );
}
