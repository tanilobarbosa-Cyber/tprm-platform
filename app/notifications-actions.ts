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
