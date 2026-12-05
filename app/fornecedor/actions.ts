"use server";

import { sendEmailsSoon } from "@/lib/email/outbox";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function vendorError(message: string | undefined): string {
  if (!message) return "Não foi possível concluir.";
  const ours = ["Descreva a evidência", "Ação inexistente", "Questionário indisponível", "Acesso do fornecedor"];
  return ours.some((p) => message.includes(p)) ? message.slice(0, 200) : "Não foi possível concluir.";
}

/** The database checks that the action belongs to the signed-in contact's vendor. */
export async function vendorSubmitEvidence(actionId: string, fd: FormData) {
  sendEmailsSoon();
  if (!UUID.test(actionId)) redirect("/fornecedor");
  const supabase = await createClient();
  const { error } = await supabase.rpc("vendor_action_submit", {
    p_action: actionId,
    p_evidence: String(fd.get("evidence") ?? "").slice(0, 2000),
  });
  if (error) redirect(`/fornecedor?erro=${encodeURIComponent(vendorError(error.message))}#acoes`);
  revalidatePath("/fornecedor");
  redirect("/fornecedor?ok=evidencia#acoes");
}

/** Opens the questionnaire with a fresh link (the previous one stops working). */
export async function vendorOpenQuestionnaire(assessmentId: string) {
  if (!UUID.test(assessmentId)) redirect("/fornecedor");
  const supabase = await createClient();
  const { data: token, error } = await supabase.rpc("vendor_open_assessment", { p_assessment: assessmentId });
  if (error || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
    redirect(`/fornecedor?erro=${encodeURIComponent(vendorError(error?.message))}#questionarios`);
  }
  redirect(`/portal/${token}`);
}

export async function vendorSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/fornecedor/entrar");
}
