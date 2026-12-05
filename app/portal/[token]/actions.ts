"use server";

import { sendEmailsSoon } from "@/lib/email/outbox";
import { redirect } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";

const TOKEN = /^[0-9a-f]{64}$/;
const ANSWERS = ["sim", "parcial", "nao", "na"];

function portalError(message: string | undefined): string {
  if (!message) return "Não foi possível salvar.";
  const ours = ["Faltam", "resposta(s) sem", "Link inválido", "Questionário já", "Pergunta inexistente"];
  return ours.some((p) => message.includes(p)) ? message.slice(0, 200) : "Não foi possível salvar.";
}

/** Saves every answered question; with intent=enviar, also submits. The database validates the token on each call. */
export async function savePortal(token: string, fd: FormData) {
  sendEmailsSoon();
  if (!TOKEN.test(token)) redirect("/portal/invalido");
  const supabase = createAnonClient();
  const positions = fd.getAll("position").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 1000);
  for (const p of positions) {
    const answer = String(fd.get(`a-${p}`) ?? "");
    if (!ANSWERS.includes(answer)) continue;
    const { error } = await supabase.rpc("portal_save", {
      p_token: token,
      p_position: p,
      p_answer: answer,
      p_comment: String(fd.get(`c-${p}`) ?? "").slice(0, 2000),
      p_evidence: String(fd.get(`e-${p}`) ?? "").slice(0, 500),
      p_na: String(fd.get(`n-${p}`) ?? "").slice(0, 1000),
    });
    if (error) redirect(`/portal/${token}?erro=${encodeURIComponent(portalError(error.message))}`);
  }
  if (fd.get("intent") === "enviar") {
    const { error } = await supabase.rpc("portal_submit", { p_token: token });
    if (error) redirect(`/portal/${token}?erro=${encodeURIComponent(portalError(error.message))}`);
    redirect(`/portal/${token}?ok=enviado`);
  }
  redirect(`/portal/${token}?ok=salvo`);
}
