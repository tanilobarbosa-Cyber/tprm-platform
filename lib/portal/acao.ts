/** Correção do plano de ação vista pelo fornecedor (UX-17i1, página 45; vendor_action_open, migração 095). */
import type { EvidenceFile } from "../evidence/rules";
import type { Acao } from "./inicio";

export type Historico = { kind: "pedida" | "enviada" | "devolvida" | "validada" | "prazo"; at: string; by: string | null; due_date: string | null };
export type AcaoAberta = Acao & {
  vendor: string;
  contact: string;
  origin: { question: string; answer: string | null; evidence_hint: string | null } | null;
  files: EvidenceFile[];
  history: Historico[];
  /** 107: o que o fornecedor disse que ainda falta, na entrega parcial. */
  remaining_note: string | null;
};

export const ETAPAS = ["Correção pedida", "Enviar evidência", "Análise", "Concluído"];

/** Etapa atual, de 0 a 3. Devolvida volta para "Enviar evidência". */
export function etapa(status: Acao["status"]): number {
  return status === "concluida" ? 3 : status === "aguardando_validacao" ? 2 : 1;
}

const br = (iso: string) => iso.split("-").reverse().join("/");

export function linhaHistorico(h: Historico): { titulo: string; quem: string } {
  switch (h.kind) {
    case "pedida": return { titulo: "Correção pedida", quem: "Equipe de risco" };
    case "enviada": return { titulo: "Evidência enviada", quem: h.by ?? "Equipe de risco" };
    case "devolvida": return { titulo: "Evidência devolvida", quem: "Equipe de risco" };
    case "validada": return { titulo: "Correção aprovada", quem: "Equipe de risco" };
    case "prazo": return { titulo: h.due_date ? `Prazo mudou para ${br(h.due_date)}` : "Prazo mudou", quem: "Equipe de risco" };
  }
}

const RESPOSTA: Record<string, string> = { sim: "Sim", parcial: "Parcial", nao: "Não", na: "Não se aplica" };

/** Por que pedimos: a resposta do próprio fornecedor, sem o parecer interno do analista. */
export function porQue(origin: AcaoAberta["origin"]): string {
  if (!origin) return "O analista registrou esta correção ao avaliar a sua empresa.";
  const r = origin.answer && RESPOSTA[origin.answer];
  if (!r) return "Na avaliação, o analista pediu uma correção nesta pergunta:";
  return origin.answer === "sim" || origin.answer === "na"
    ? `Na avaliação, a resposta foi "${r}", e o analista pediu uma correção nesta pergunta:`
    : `Na avaliação, a resposta foi "${r}" para esta pergunta:`;
}
