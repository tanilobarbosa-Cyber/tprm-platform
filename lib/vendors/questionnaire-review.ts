/**
 * Questionnaire review for the vendor portal (U1). Pure functions, no I/O: the
 * screen uses them for per-section progress and the "Revisar e enviar" list,
 * and tests/questionnaire-review.test.mjs checks them.
 *
 * They mirror assessment_submit_check (migration 023): every question answered;
 * Sim/Parcial with "o que o arquivo comprova" (5+ characters) and at least one
 * file; N/A with a technical justification (10+ characters). N/A on a control
 * that does not accept it (migration 053) is also listed. Since U2 (migration 061),
 * a question with an entry question needs it answered first ("Não" closes it as
 * N/A), and a question with a detail label needs that text on Sim/Parcial. The database stays
 * the authority: this list only helps the vendor fix things before sending.
 */

export type ReviewItem = { position: number; domain: string; mandatory?: boolean; na_allowed?: boolean; gate_question?: string | null; detail_label?: string | null };
export type ReviewAnswer = {
  position: number;
  answer: string;
  evidence_note: string | null;
  na_justification: string | null;
  gate_answer?: string | null;
  detail?: string | null;
};

export const EVIDENCE_NOTE_MIN = 5;
export const NA_JUSTIFICATION_MIN = 10;
export const DETAIL_MIN = 3;

export type Missing = "entrada" | "resposta" | "o_que_comprova" | "detalhe" | "arquivo" | "justificativa" | "na_nao_aceito";

export const MISSING_LABEL: Record<Missing, string> = {
  entrada: "responda primeiro a pergunta de entrada (Sim ou Não)",
  resposta: "sem resposta",
  detalhe: "falta o detalhe pedido na pergunta",
  o_que_comprova: "falta dizer o que o arquivo comprova",
  arquivo: "falta anexar o arquivo",
  justificativa: "falta a justificativa do N/A (mín. 10 caracteres)",
  na_nao_aceito: "este controle não aceita N/A",
};

const len = (s: string | null | undefined) => (s ?? "").trim().length;

/** What is still missing for one question, in the order the vendor should fix it. */
export function missingFor(item: ReviewItem, answer: ReviewAnswer | undefined, fileCount: number): Missing[] {
  if (item.gate_question) {
    if (answer?.gate_answer !== "sim" && answer?.gate_answer !== "nao") return ["entrada"];
    if (answer.gate_answer === "nao") return [];
  }
  if (!answer || !answer.answer) return ["resposta"];
  const out: Missing[] = [];
  if (answer.answer === "sim" || answer.answer === "parcial") {
    if (len(answer.evidence_note) < EVIDENCE_NOTE_MIN) out.push("o_que_comprova");
    if (item.detail_label && len(answer.detail) < DETAIL_MIN) out.push("detalhe");
    if (fileCount < 1) out.push("arquivo");
  }
  if (answer.answer === "na") {
    if (item.na_allowed === false || item.gate_question) out.push("na_nao_aceito");
    else if (len(answer.na_justification) < NA_JUSTIFICATION_MIN) out.push("justificativa");
  }
  return out;
}

export type Section = { key: string; title: string; positions: number[] };

/** Required items first (with their own section), then one section per domain, in the given domain order. */
export function buildSections(items: ReviewItem[], domainOrder: Record<string, string>): Section[] {
  const out: Section[] = [];
  const req = items.filter((i) => i.mandatory).map((i) => i.position);
  if (req.length) out.push({ key: "obrigatorios", title: "Requisitos obrigatórios", positions: req });
  const known = Object.keys(domainOrder);
  const extra = [...new Set(items.map((i) => i.domain))].filter((d) => !known.includes(d));
  for (const d of [...known, ...extra]) {
    const ps = items.filter((i) => i.domain === d && !i.mandatory).map((i) => i.position);
    if (ps.length) out.push({ key: d, title: domainOrder[d] ?? d, positions: ps });
  }
  return out;
}

export type Progress = { done: number; total: number };

/** A question counts as done only when nothing is missing for it, so the bar matches what can be sent. */
export function sectionProgress(section: Section, items: ReviewItem[], answers: ReviewAnswer[], filesAt: (p: number) => number): Progress {
  const done = section.positions.filter((p) => {
    const item = items.find((i) => i.position === p);
    return item && missingFor(item, answers.find((a) => a.position === p), filesAt(p)).length === 0;
  }).length;
  return { done, total: section.positions.length };
}

export type Pending = { position: number; section: string; missing: Missing[] };

/** Everything that blocks sending, in screen order (sections, then position). Empty list = ready to send. */
export function pendingList(items: ReviewItem[], answers: ReviewAnswer[], filesAt: (p: number) => number, sections: Section[]): Pending[] {
  const out: Pending[] = [];
  for (const s of sections) {
    for (const p of s.positions) {
      const item = items.find((i) => i.position === p);
      if (!item) continue;
      const missing = missingFor(item, answers.find((a) => a.position === p), filesAt(p));
      if (missing.length) out.push({ position: p, section: s.title, missing });
    }
  }
  return out;
}

// ---------------------------------------------------------------------
// UX-14 (item 37, páginas 41 e 42): uma seção por vez.
// ---------------------------------------------------------------------

export type Passo = { id: string; titulo: string };

/** Ordem dos passos: integração, as seções e, por último, "Revisar e enviar" (só quando dá para enviar). */
export function passos(sections: Section[], comRevisar: boolean): Passo[] {
  return [
    { id: "integracao", titulo: "Integração" },
    ...sections.map((s) => ({ id: s.key, titulo: s.title })),
    ...(comRevisar ? [{ id: "revisar", titulo: "Revisar e enviar" }] : []),
  ];
}

/**
 * Passo de uma âncora antiga ou de um link "Completar": "#q-6" abre a seção da pergunta 6,
 * "#s-dados" a seção, "#revisar" e "#integracao" o próprio passo. Âncora desconhecida = null.
 */
export function passoDaAncora(ancora: string, sections: Section[], lista: Passo[]): string | null {
  const a = ancora.replace(/^#/, "");
  const q = /^q-(\d+)$/.exec(a);
  if (q) return sections.find((s) => s.positions.includes(Number(q[1])))?.key ?? null;
  const id = a.startsWith("s-") ? a.slice(2) : a;
  return lista.some((p) => p.id === id) ? id : null;
}

/** Passo anterior e seguinte, para os botões "Voltar: X" e "Próxima: Y". */
export function vizinhos(lista: Passo[], atual: string): { antes: Passo | null; depois: Passo | null } {
  const i = lista.findIndex((p) => p.id === atual);
  if (i < 0) return { antes: null, depois: null };
  return { antes: lista[i - 1] ?? null, depois: lista[i + 1] ?? null };
}

/** Quadro "Resumo" do Revisar e enviar: quantas respostas de cada tipo e quantos arquivos. */
export function resumoRespostas(answers: ReviewAnswer[], arquivos: number) {
  const conta = (k: string) => answers.filter((a) => a.answer === k).length;
  // "Não" na pergunta de entrada grava N/A no banco (061): conta como "Não se aplica".
  const naEntrada = answers.filter((a) => a.gate_answer === "nao" && !a.answer).length;
  return { sim: conta("sim"), parcial: conta("parcial"), nao: conta("nao"), na: conta("na") + naEntrada, arquivos };
}
