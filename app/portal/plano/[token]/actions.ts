"use server";

import { sendEmailsSoon } from "@/lib/email/outbox";
import { redirect } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";

const TOKEN = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function portalError(message: string | undefined): string {
  if (!message) return "Não foi possível enviar.";
  const ours = ["Link inválido", "Descreva a evidência", "Ação inexistente"];
  return ours.some((p) => message.includes(p)) ? message.slice(0, 200) : "Não foi possível enviar.";
}

/** Vendor sends evidence for one action. The database checks the token, the vendor and the status on every call. */
export async function submitActionEvidence(token: string, actionId: string, fd: FormData) {
  sendEmailsSoon();
  if (!TOKEN.test(token) || !UUID.test(actionId)) redirect("/portal/invalido");
  const { error } = await createAnonClient().rpc("portal_action_submit", {
    p_token: token,
    p_action: actionId,
    p_evidence: String(fd.get("evidence") ?? "").slice(0, 2000),
  });
  if (error) redirect(`/portal/plano/${token}?erro=${encodeURIComponent(portalError(error.message))}`);
  redirect(`/portal/plano/${token}?ok=1`);
}
