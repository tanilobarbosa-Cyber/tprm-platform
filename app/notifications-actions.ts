"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeInternalPath } from "@/lib/security/safe-link";

/** Marks the caller's own notifications as read (the database filters by the signed-in user or vendor contact). */
export async function markNotificationsRead() {
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_read");
  revalidatePath("/", "layout");
}

/**
 * Opening the bell panel (UX-14b, migração 081): notices become "seen", so the number on the bell
 * goes to zero. read_at is untouched: a notice stays highlighted until it is clicked, and the
 * analyst's "Abriu o aviso" keeps meaning a real click. No revalidate: the panel stays open.
 */
export async function markNotificationsSeen() {
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_seen");
}

/**
 * Opens one notification (UX-3b, migração 079): marks only that one as read and goes to its link.
 * The link comes from the database row, never from the browser, and still passes safeInternalPath.
 * A notification of someone else returns null and the person stays on the panel.
 */
export async function openNotification(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("mark_notification_read", { p_id: id });
  revalidatePath("/", "layout");
  redirect(safeInternalPath(typeof data === "string" ? data : null));
}
