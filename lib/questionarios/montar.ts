/**
 * Montar questionário em etapas (UX-17f2, página 19 do desenho).
 *
 * O estado das etapas vai no endereço (fornecedor, tier, sol, fw, perfil, passo): o voltar do navegador
 * e o link copiado continuam funcionando, e nada fica guardado fora da página. Quem decide as perguntas
 * é o banco (create_questionnaire, 054); a tela só mostra a prévia. Sem import, para o teste rodar no Node.
 */

export const PASSOS = [
  { n: 1, label: "Fornecedor" },
  { n: 2, label: "Normas" },
  { n: 3, label: "Perguntas" },
  { n: 4, label: "Enviar" },
] as const;

/** Etapa pedida no endereço. Sem norma escolhida, não passa da etapa 2 (a 3 e a 4 não teriam perguntas). */
export function passoAtual(raw: string | undefined, temNorma: boolean, temOrigem: boolean): 1 | 2 | 3 | 4 {
  const n = Number(raw);
  let p: 1 | 2 | 3 | 4 = n === 1 || n === 2 || n === 3 || n === 4 ? n : temOrigem ? 2 : 1;
  if (p > 2 && !temNorma) p = 2;
  return p;
}

/** Tempo para o fornecedor responder: perto de 2 minutos por pergunta (texto curto e um arquivo, quando pede). */
export function tempoResposta(perguntas: number): string {
  const min = Math.max(0, perguntas) * 2;
  if (min === 0) return "sem perguntas";
  if (min < 45) return `perto de ${Math.max(10, Math.ceil(min / 10) * 10)} minutos`;
  const meias = Math.max(2, Math.round(min / 30));
  const h = Math.floor(meias / 2);
  const meia = meias % 2 === 1;
  return `perto de ${h} hora${h > 1 ? "s" : ""}${meia ? " e meia" : ""}`;
}

/** Referências das normas que viraram a mesma pergunta: total de referências menos perguntas. */
export function repetidasUnidas(perguntas: { refs: string[] }[]): number {
  const refs = perguntas.reduce((n, p) => n + p.refs.length, 0);
  return Math.max(0, refs - perguntas.length);
}

export type Extra = { control_id: string; code: string; kind: "obrigatoria" | "bloqueio"; in_frameworks: boolean };

/** Total que o banco vai gravar: perguntas das normas mais obrigatórias e bloqueios que estão fora delas. */
export function totalGravado(perguntasDasNormas: number, extras: Extra[]): number {
  return perguntasDasNormas + extras.filter((e) => !e.in_frameworks).length;
}

/** "2 obrigatórias da empresa já estão incluídas" e "1 controle de bloqueio do tier entra junto". */
export function frasesDosExtras(extras: Extra[]): string[] {
  const obr = extras.filter((e) => e.kind === "obrigatoria").length;
  const blq = extras.filter((e) => e.kind === "bloqueio").length;
  const out: string[] = [];
  if (obr) out.push(obr === 1 ? "1 obrigatória da empresa já está incluída." : `${obr} obrigatórias da empresa já estão incluídas.`);
  if (blq) out.push(blq === 1 ? "1 controle de bloqueio do tier entra junto." : `${blq} controles de bloqueio do tier entram junto.`);
  return out;
}

/** Normas em dois grupos: sugeridas (ou do modelo escolhido) primeiro, depois as outras, na ordem recebida. */
export function gruposDeNormas<F extends { id: string }>(todas: F[], sugeridas: string[]): { sugeridas: F[]; outras: F[] } {
  const s = new Set(sugeridas);
  return { sugeridas: todas.filter((f) => s.has(f.id)), outras: todas.filter((f) => !s.has(f.id)) };
}
