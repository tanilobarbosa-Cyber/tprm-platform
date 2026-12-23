"use server";

import { sendEmailsSoon } from "@/lib/email/outbox";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { redirectWithError } from "@/lib/flash";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";
import { quemResponde } from "@/lib/questionarios/enviar";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function text(fd: FormData, key: string, max = 200): string {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}

async function go(path: string, kind: "erro" | "ok", msg: string): Promise<never> {
  if (kind === "erro") return redirectWithError(path, msg);
  redirect(`${path}?ok=${encodeURIComponent(msg)}`);
}

/**
 * Enviar questionário (UX-17f3, página 20): cria a avaliação e já envia, num clique.
 * O contato vem da lista do fornecedor (lida com a permissão de quem envia, 038) ou é digitado.
 * Se o envio falhar depois de criar, a avaliação fica em rascunho e a tela dela mostra o erro.
 */
export async function createAndSendAssessment(questionnaireId: string, fd: FormData) {
  sendEmailsSoon();
  if (!UUID.test(questionnaireId)) redirect("/painel/questionarios");
  const back = `/painel/questionarios/${questionnaireId}`;
  const vendor = text(fd, "vendor_id", 36);
  const due = text(fd, "due_date", 10);
  if (!UUID.test(vendor)) return go(back, "erro", "Escolha o fornecedor.");
  if (!DATE.test(due)) return go(back, "erro", "Informe o prazo.");
  const { supabase } = await requireStaff();
  const { data: contatos } = await supabase.from("vendor_contacts").select("id, name, email").eq("vendor_id", vendor).eq("active", true);
  const quem = quemResponde(text(fd, "quem", 36), (contatos ?? []) as { id: string; name: string; email: string }[], text(fd, "contact_name", 120), text(fd, "contact_email", 200));
  if (!quem.ok) return go(back, "erro", quem.erro);
  const { data, error } = await supabase
    .from("assessments")
    .insert({ questionnaire_id: questionnaireId, vendor_id: vendor, contact_name: quem.nome, contact_email: quem.email, due_date: due })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[assessments] create+send", error?.message);
    return go(back, "erro", friendlyDbError(error?.message));
  }
  revalidatePath("/painel/avaliacoes");
  return sendAssessment(data.id);
}

/**
 * Sends or re-sends: the database returns a new token once (only its hash is stored).
 * The link goes to a short-lived httpOnly cookie, never to the URL or the logs.
 */
export async function sendAssessment(id: string) {
  sendEmailsSoon();
  if (!UUID.test(id)) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${id}`;
  const { supabase } = await requireStaff();
  const { data: token, error } = await supabase.rpc("send_assessment", { p_assessment: id });
  if (error || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
    console.error("[assessments] send", error?.message);
    return go(back, "erro", friendlyDbError(error?.message));
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  (await cookies()).set("portal_link", `${proto}://${host}/portal/${token}`, {
    httpOnly: true,
    secure: proto === "https",
    sameSite: "strict",
    maxAge: 120,
    path: back,
  });
  revalidatePath("/painel/avaliacoes");
  redirect(`${back}?ok=link`);
}

export async function extendAssessment(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${id}`;
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("extend_assessment", {
    p_assessment: id,
    p_due: text(fd, "due_date", 10),
    p_reason: text(fd, "reason", 500),
  });
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", "prorrogada");
}

export async function cancelAssessment(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${id}`;
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("cancel_assessment", { p_assessment: id, p_reason: text(fd, "reason", 500) });
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", "cancelada");
}

export async function reviewAssessment(id: string, step: "iniciar" | "concluir") {
  sendEmailsSoon();
  if (!UUID.test(id) || !["iniciar", "concluir"].includes(step)) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${id}`;
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("review_assessment", { p_assessment: id, p_step: step });
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", `revisao_${step}`);
}

/**
 * Devolve ao fornecedor com motivo obrigatório (migração 076): o motivo vai para a
 * trilha (assessments.return_reason), para o aviso e o e-mail do fornecedor e para
 * o topo do questionário dele.
 */
export async function returnAssessment(id: string, fd: FormData) {
  sendEmailsSoon();
  if (!UUID.test(id)) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${id}`;
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("return_assessment", { p_assessment: id, p_reason: text(fd, "reason", 1000) });
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", "revisao_devolver");
}

/**
 * Pede complemento só nas perguntas marcadas (UX-14b, migração 081). As outras respostas
 * ficam travadas no banco; o pedido, a foto das respostas e o prazo novo vão para a trilha.
 */
/**
 * Pedido de complemento (UX-14c, migração 082): cada pergunta pedida tem a sua nota, escrita na linha da
 * tabela Respostas (campos "cnote_<pergunta>" ligados ao formulário da barra fixa).
 */
export async function requestComplement(id: string, fd: FormData) {
  sendEmailsSoon();
  if (!UUID.test(id)) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${id}`;
  const notes: Record<string, string> = {};
  for (const [k, v] of fd.entries()) {
    const m = /^cnote_([1-9]\d{0,2})$/.exec(k);
    if (m && typeof v === "string") notes[m[1]] = v.trim().slice(0, 500);
  }
  if (Object.keys(notes).length === 0) return go(back, "erro", "Clique em \"Pedir complemento\" em pelo menos uma pergunta da tabela Respostas.");
  const due = text(fd, "due_date", 10);
  if (due && !DATE.test(due)) return go(back, "erro", "Novo prazo inválido.");
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("request_complement", {
    p_assessment: id,
    p_notes: notes,
    p_due: due || null,
  });
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", "complemento_pedido");
}

/** Concluir with the system-integration question still open: the reason goes to the audit trail (migration 030). */
export async function concludeWithOpenIntegration(id: string, fd: FormData) {
  if (!UUID.test(id)) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${id}`;
  const { supabase } = await requireStaff();
  const { error: e1 } = await supabase.rpc("ack_integration_open", { p_assessment: id, p_reason: text(fd, "reason", 1000) });
  if (e1) return go(back, "erro", friendlyDbError(e1.message));
  const { error } = await supabase.rpc("review_assessment", { p_assessment: id, p_step: "concluir" });
  if (error) return go(back, "erro", friendlyDbError(error.message));
  revalidatePath(back);
  return go(back, "ok", "revisao_concluir");
}

/** Opens the register risk that goes through the existing acceptance flow (migration 031). */
export async function openMandatoryRisk(id: string, position: number) {
  if (!UUID.test(id) || !Number.isInteger(position) || position < 1) redirect("/painel/avaliacoes");
  const back = `/painel/avaliacoes/${id}`;
  const { supabase } = await requireStaff();
  const { data: riskId, error } = await supabase.rpc("open_mandatory_risk", { p_assessment: id, p_position: position });
  if (error || !riskId) return go(back, "erro", friendlyDbError(error?.message));
  const { data: a } = await supabase.from("assessments").select("vendor_id").eq("id", id).maybeSingle();
  revalidatePath(back);
  redirect(`/painel/fornecedores/${a?.vendor_id}?ok=risco#riscos`);
}

/**
 * UX-17c (migração 089): "Cobrar" na lista de Avaliações. Um lembrete por dia aos contatos ativos
 * do portal; a cobrança fica na trilha (reminded_at e reminder_count da avaliação).
 */
export async function remindAssessment(id: string) {
  sendEmailsSoon();
  const back = "/painel/avaliacoes";
  if (!UUID.test(id)) redirect(back);
  const { supabase } = await requireStaff();
  const { error } = await supabase.rpc("remind_assessment", { p_assessment: id });
  if (error) {
    console.error("[assessments] remind", error.message);
    return redirectWithError(`${back}?aba=fornecedor`, friendlyDbError(error.message));
  }
  revalidatePath(back);
  redirect(`${back}?aba=fornecedor&ok=cobrado`);
}
