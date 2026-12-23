/**
 * Tela Questionários (UX-17f, página 18 do desenho): modelos prontos e questionários criados.
 *
 * Modelo = perfil pronto da biblioteca (question_profiles). Questionário criado = cópia congelada,
 * com perguntas próprias (questionnaires). Sem import, para o teste rodar direto no Node.
 */

/** Parâmetros do antigo "montar na mesma página". Link antigo com eles vai para /montar. */
const PARAMS_DE_MONTAR = ["fw", "perfil", "fornecedor", "tier", "sol"] as const;

/** Endereço de /montar quando o link antigo de /painel/questionarios trouxe o que montar; senão, null. */
export function linkAntigoParaMontar(sp: Record<string, string | string[] | undefined>): string | null {
  const qs = new URLSearchParams();
  for (const k of PARAMS_DE_MONTAR) {
    const v = sp[k];
    for (const x of Array.isArray(v) ? v : v ? [v] : []) qs.append(k, x);
  }
  const s = qs.toString();
  return s ? `/painel/questionarios/montar?${s}` : null;
}

/** Quantos envios (avaliações) usam cada modelo: questionário criado a partir do perfil, e cada avaliação dele. */
export function enviosPorModelo(
  questionarios: { id: string; profile_id: string | null }[],
  avaliacoes: { questionnaire_id: string | null }[],
): Map<string, number> {
  const perfilDo = new Map(questionarios.filter((q) => q.profile_id).map((q) => [q.id, q.profile_id as string]));
  const out = new Map<string, number>();
  for (const a of avaliacoes) {
    const p = a.questionnaire_id ? perfilDo.get(a.questionnaire_id) : undefined;
    if (p) out.set(p, (out.get(p) ?? 0) + 1);
  }
  return out;
}

/** "1 envio", "3 envios", "Nenhum envio ainda". */
export function textoEnvios(n: number): string {
  if (n <= 0) return "Nenhum envio ainda";
  return n === 1 ? "1 envio" : `${n} envios`;
}

/** Normas do modelo em uma linha, na ordem do código: "CIS Controls + NIST CSF 2.0". */
export function normasDoModelo(nomes: string[]): string {
  return nomes.length ? nomes.join(" + ") : "Sem norma ligada";
}
