"use server";

import { sendEmailsSoon } from "@/lib/email/outbox";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { registerActionFile } from "@/lib/evidence/register";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function vendorError(message: string | undefined): string {
  if (!message) return "Não foi possível concluir.";
  const ours = ["Descreva a evidência", "Descreva o que falta", "Este texto é igual", "Ação inexistente", "Questionário indisponível", "Acesso do fornecedor", "Observação muito longa", "Arquivo de evidência", "Envio de evidência"];
  return ours.some((p) => message.includes(p)) ? message.slice(0, 200) : "Não foi possível concluir.";
}

/** The database checks that the action belongs to the signed-in contact's vendor. The error comes back to the form, so nothing typed is lost (108). */
export async function vendorSubmitEvidence(actionId: string, fd: FormData): Promise<{ error: string } | void> {
  sendEmailsSoon();
  if (!UUID.test(actionId)) redirect("/fornecedor");
  const supabase = await createClient();
  const { error } = await supabase.rpc("vendor_action_submit", {
    p_action: actionId,
    p_evidence: String(fd.get("evidence") ?? "").slice(0, 2000),
    p_comment: String(fd.get("comment") ?? "").slice(0, 1000),
    p_remaining: String(fd.get("remaining") ?? "").slice(0, 180),
  });
  if (error) return { error: vendorError(error.message) };
  revalidatePath("/fornecedor");
  redirect(`/fornecedor/acao/${actionId}?ok=evidencia`);
}

/** File of an action, already uploaded with the vendor's own session. The checks are in registerActionFile. */
export async function registerEvidence(path: string, fileName: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return registerActionFile(await createClient(), path, fileName, vendorError);
}

export async function vendorSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/fornecedor/entrar");
}
