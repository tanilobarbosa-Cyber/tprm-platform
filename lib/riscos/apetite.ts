/**
 * Apetite de risco, UX-17g9 (página 29 do desenho). Sem regra nova: "acima do limite" é a mesma
 * conta da visão risk_register (025): residual maior que o apetite vigente da categoria, só para
 * risco que não está encerrado. O efeito de uma proposta usa a mesma conta com o limite proposto.
 */

export const ABAS_APETITE = [
  { id: "vigente", label: "Vigente" },
  { id: "propostas", label: "Propostas" },
  { id: "historico", label: "Histórico" },
] as const;
export type AbaApetite = (typeof ABAS_APETITE)[number]["id"];

export type RiscoApetite = { category: string; residual_score: number; status: string };

/** Riscos não encerrados da categoria com residual acima do limite. */
export function acimaDoLimite(riscos: RiscoApetite[], categoria: string, limite: number | null | undefined): number {
  if (limite == null) return 0;
  return riscos.filter((r) => r.category === categoria && r.status !== "encerrado" && r.residual_score > limite).length;
}

export function textoAcima(n: number): string {
  return n === 0 ? "Nenhum" : n === 1 ? "1 risco" : `${n} riscos`;
}

/**
 * Frase do efeito da proposta: quantos riscos passam a ficar (ou deixam de ficar) acima do limite.
 * Ex.: limite 8 para 6 com dois riscos de residual 8 = "mais 2 riscos ficariam acima do limite".
 */
export function efeitoProposta(riscos: RiscoApetite[], categoria: string, atual: number | null | undefined, proposto: number): string {
  const antes = acimaDoLimite(riscos, categoria, atual);
  const depois = acimaDoLimite(riscos, categoria, proposto);
  const d = depois - antes;
  if (atual == null) return depois === 0 ? "Nenhum risco aberto ficaria acima do limite." : `${textoAcima(depois)} ficaria${depois > 1 ? "m" : ""} acima do limite.`;
  if (atual === proposto) return "O limite não muda: a proposta troca a declaração ou a data de revisão.";
  if (d === 0) return "Nenhum risco aberto muda de situação.";
  if (d > 0) return `Com isso, mais ${textoAcima(d)} ficaria${d > 1 ? "m" : ""} acima do limite.`;
  return `Com isso, ${textoAcima(-d)} deixaria${-d > 1 ? "m" : ""} de ficar acima do limite.`;
}

export function verbo(atual: number | null | undefined, proposto: number): string {
  if (atual == null) return "definir";
  return proposto < atual ? "reduzir" : proposto > atual ? "subir" : "manter";
}
