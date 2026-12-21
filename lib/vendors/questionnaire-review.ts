/**
 * Questionnaire review for the vendor portal (U1). Pure functions, no I/O: the
 * screen uses them for per-section progress and the "Revisar e enviar" list,
 * and tests/questionnaire-review.test.mjs checks them.
 *
 * They mirror assessment_submit_check (migration 023): every question answered;
 * Sim/Parcial with "o que o arquivo comprova" (5+ characters) and at least one
 * file; N/A with a technical justification (10+ characters). N/A on a control
 * that does not accept it (migration 053) is also listed. The database stays
 * the authority: this list only helps the vendor fix things before sending.
 */

export type ReviewItem = { position: number; domain: string; mandatory?: boolean; na_allowed?: boolean };
export type ReviewAnswer = { position: number; answer: string; evidence_note: string | null; na_justification: string | null };

export const EVIDENCE_NOTE_MIN = 5;
export const NA_JUSTIFICATION_MIN = 10;

export type Missing = "resposta" | "o_que_comprova" | "arquivo" | "justificativa" | "na_nao_aceito";

export const MISSING_LABEL: Record<Missing, string> = {
  resposta: "sem resposta",
  o_que_comprova: "falta dizer o que o arquivo comprova",
  arquivo: "falta anexar o arquivo",
  justificativa: "falta a justificativa do N/A (mín. 10 caracteres)",
  na_nao_aceito: "este controle não aceita N/A",
};

const len = (s: string | null | undefined) => (s ?? "").trim().length;

/** What is still missing for one question, in the order the vendor should fix it. */
export function missingFor(item: ReviewItem, answer: ReviewAnswer | undefined, fileCount: number): Missing[] {
  if (!answer || !answer.answer) return ["resposta"];
  const out: Missing[] = [];
  if (answer.answer === "sim" || answer.answer === "parcial") {
    if (len(answer.evidence_note) < EVIDENCE_NOTE_MIN) out.push("o_que_comprova");
    if (fileCount < 1) out.push("arquivo");
  }
  if (answer.answer === "na") {
    if (item.na_allowed === false) out.push("na_nao_aceito");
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
