/** Início do visitante: os números dos módulos e o resumo do caso do tour (lib/demo/tour.ts), pela RLS da própria sessão. */
export type NumerosVisitante = { fornecedores: number; criticos: number; operacoes: number; riscos: number; acima: number };
export type CasoInicio = { nome: string; critico: boolean; perguntas: number; respondidas: number; provas: number; mfaComprovado: boolean };

type Um<T> = T | T[] | null;
export type LinhaCasoInicio = {
  name: string;
  is_critical: boolean | null;
  vendor_decisions:
    | {
        status: string;
        decided_at: string;
        assessments: Um<{
          assessment_answers: { answer: string | null }[] | null;
          answer_evidence_files: { id: string }[] | null;
          answer_reviews: { position: number; verdict: string }[] | null;
          questionnaires: Um<{ questionnaire_items: { position: number; code: string }[] | null }>;
        }>;
      }[]
    | null;
};
const um = <T,>(v: Um<T> | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/** Só há caso quando existe decisão vigente com avaliação: sem ela, o palpite não teria resposta no fim. */
export function casoInicio(v: LinhaCasoInicio | null): CasoInicio | null {
  const d = (v?.vendor_decisions ?? []).filter((x) => x.status === "vigente").sort((a, b) => Date.parse(b.decided_at) - Date.parse(a.decided_at))[0];
  const a = um(d?.assessments);
  if (!v || !a) return null;
  const itens = um(a.questionnaires)?.questionnaire_items ?? [];
  const mfa = itens.find((i) => i.code === "TP-IAM-01")?.position;
  return {
    nome: v.name,
    critico: !!v.is_critical,
    perguntas: itens.length,
    respondidas: (a.assessment_answers ?? []).filter((x) => x.answer).length,
    provas: (a.answer_evidence_files ?? []).length,
    mfaComprovado: (a.answer_reviews ?? []).some((r) => r.position === mfa && r.verdict === "comprova"),
  };
}
