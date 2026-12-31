/**
 * Ficha do risco (UX-11, item 39; página 27 do desenho). Regras puras, testadas em
 * tests/ficha-risco.test.mjs (por isso sem "@/"). A tela só lê: revisar, mudar resposta,
 * pedir aceite e encerrar continuam na aba Riscos da ficha do fornecedor, onde o banco
 * confere papel, alçada e segregação (migrações 020, 041, 046 e 058).
 */

/** O que cada uma das quatro respostas quer dizer (ISO 31000, 6.5; COSO ERM). */
export const RESPOSTA_EXPLICADA: Record<string, string> = {
  tratar: "Tratar: reduzir a probabilidade ou o impacto com controles e um plano de ação com prazo.",
  aceitar: "Aceitar: conviver com o risco por um prazo, com justificativa e aprovação da alçada.",
  transferir: "Transferir: passar parte do impacto a outro, por contrato, seguro ou garantia.",
  evitar: "Evitar: deixar de fazer a atividade que gera o risco, por exemplo trocar de fornecedor.",
};

export type Celula = { p: number; i: number; marcas: ("Antes" | "Hoje" | "Alvo")[] };

/** As 25 células da matriz, de cima (probabilidade 5) para baixo, com as marcas Antes, Hoje e Alvo. */
export function celulas(r: {
  likelihood: number;
  impact: number;
  residual_likelihood: number;
  residual_impact: number;
  target_likelihood: number | null;
  target_impact: number | null;
}): Celula[] {
  const out: Celula[] = [];
  for (let p = 5; p >= 1; p--)
    for (let i = 1; i <= 5; i++) {
      const marcas: Celula["marcas"] = [];
      if (r.likelihood === p && r.impact === i) marcas.push("Antes");
      if (r.residual_likelihood === p && r.residual_impact === i) marcas.push("Hoje");
      if (r.target_likelihood === p && r.target_impact === i) marcas.push("Alvo");
      out.push({ p, i, marcas });
    }
  return out;
}

/** Situação do residual diante do apetite da categoria (risk_appetite vigente, migração 042). */
export function situacaoApetite(residual: number, limite: number | null): string {
  if (limite == null) return "Sem limite aprovado para a categoria";
  return residual > limite ? "Acima do limite" : "Dentro do limite";
}

/**
 * "Controles existentes" da ficha. O risco que nasce de achado (008) ou de RIPD (037) grava "Residual igual
 * ao inerente até...", e a revisão não troca esse texto. Depois que a nota baixa, a frase vira mentira:
 * a ficha a esconde, e o registro no banco fica como está.
 */
export function controlesDaFicha(r: { existing_controls: string | null; inherent_score: number; residual_score: number }): string | null {
  const t = r.existing_controls?.trim();
  if (!t) return null;
  return t.startsWith("Residual igual ao inerente") && r.residual_score < r.inherent_score ? null : t;
}

/** `nota`: o motivo escrito por quem recusou ou cancelou (item 59). */
export type Evento = { quando: string; titulo: string; quem: string | null; nota?: string };

type Aceite = { status: string; created_at: string; decided_at: string | null; decided_by: string | null; requested_by: string | null; valid_until: string; closed_at: string | null; decision_note?: string | null;
  /** 103 (item 66): cada assinatura aparece, mesmo enquanto falta outra. */
  acceptance_approvals?: { level: string; approver_id: string | null; decision: string; decided_at: string; note?: string | null }[] | null;
  acceptance_opinions?: ParecerNoHistorico | ParecerNoHistorico[] | null;
};
type ParecerNoHistorico = { author_id: string | null; created_at: string };
const QUEM_ASSINOU: Record<string, string> = { owner: "pelo dono do risco", ciso: "pelo CISO", committee: "pelo comitê" };
type Encerramento = { status: string; requested_at: string; requested_by: string | null; decided_at: string | null; decided_by: string | null; decision_note?: string | null; risk_closure_approvals?: { decision: string; note: string | null }[] | null };
type Revisao = { status: string; requested_at: string; requested_by: string | null; decided_at: string | null; decided_by: string | null; before_residual: number; res_likelihood: number; res_impact: number; decision_note?: string | null };

const nota = (t: string | null | undefined) => (t?.trim() ? { nota: t.trim() } : {});
/** A nota da assinatura que recusou. Aprovação não leva nota para o histórico. */
const notaDaRecusa = (l: { decision: string; note?: string | null }[] | null | undefined) => l?.find((x) => x.decision !== "aprovado" && x.note?.trim())?.note;

/**
 * Histórico montado dos próprios registros do risco (criação, última revisão, pedidos de queda,
 * aceites, encerramento), do mais novo para o mais antigo. A trilha completa (audit_log) é só de
 * admin e auditor (064); por isso a ficha não depende dela.
 */
export function historico(
  r: { created_at: string; created_by: string | null; last_reviewed_at: string | null; last_reviewed_by: string | null; last_review_note: string | null; closed_at: string | null; closed_by: string | null; status: string },
  aceites: Aceite[],
  revisoes: Revisao[],
  fmtDia: (iso: string) => string,
  encerramentos: Encerramento[] = [],
): Evento[] {
  const ev: Evento[] = [{ quando: r.created_at, titulo: "Risco registrado", quem: r.created_by }];
  if (r.last_reviewed_at) ev.push({ quando: r.last_reviewed_at, titulo: r.last_review_note ? `Revisão: ${r.last_review_note}` : "Risco revisado", quem: r.last_reviewed_by });
  for (const q of revisoes) {
    const novo = q.res_likelihood * q.res_impact;
    ev.push({ quando: q.requested_at, titulo: `Pedida a queda do residual de ${q.before_residual} para ${novo}`, quem: q.requested_by });
    if (q.decided_at && q.status !== "pendente")
      ev.push({ quando: q.decided_at, titulo: q.status === "aprovada" ? `Risco caiu de ${q.before_residual} para ${novo}` : `Queda de ${q.before_residual} para ${novo} recusada`, quem: q.decided_by, ...(q.status === "aprovada" ? {} : nota(q.decision_note)) });
  }
  for (const a of aceites) {
    ev.push({ quando: a.created_at, titulo: `Aceite pedido até ${fmtDia(a.valid_until)}`, quem: a.requested_by });
    if (a.decided_at && a.status !== "pendente")
      ev.push({ quando: a.decided_at, titulo: a.status === "rejeitado" ? "Aceite recusado" : "Aceite aprovado", quem: a.decided_by, ...(a.status === "rejeitado" ? nota(a.decision_note ?? notaDaRecusa(a.acceptance_approvals)) : {}) });
    // A recusa já aparece acima, com quem recusou.
    for (const s of a.acceptance_approvals ?? [])
      if (s.decision === "aprovado") ev.push({ quando: s.decided_at, titulo: `Aceite assinado ${QUEM_ASSINOU[s.level] ?? ""}`.trim(), quem: s.approver_id });
    for (const o of [a.acceptance_opinions ?? []].flat()) ev.push({ quando: o.created_at, titulo: "Parecer do CISO sobre o aceite", quem: o.author_id });
    if (a.closed_at && (a.status === "vencido" || a.status === "invalidado"))
      ev.push({ quando: a.closed_at, titulo: a.status === "vencido" ? "Aceite venceu" : "Aceite invalidado (o risco piorou)", quem: null });
  }
  for (const e of encerramentos) {
    ev.push({ quando: e.requested_at, titulo: "Encerramento pedido", quem: e.requested_by });
    if (e.decided_at && (e.status === "recusado" || e.status === "cancelado"))
      ev.push({ quando: e.decided_at, titulo: e.status === "recusado" ? "Encerramento recusado" : "Pedido de encerramento cancelado", quem: e.decided_by, ...nota(e.decision_note ?? notaDaRecusa(e.risk_closure_approvals)) });
  }
  // 097: quem fecha é a última assinatura; closed_by guarda quem pediu.
  const ultima = encerramentos.find((e) => e.status === "aprovado");
  if (r.closed_at) ev.push({ quando: r.closed_at, titulo: "Risco encerrado", quem: ultima?.decided_by ?? r.closed_by });
  return ev.sort((a, b) => b.quando.localeCompare(a.quando));
}
