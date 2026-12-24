// Início do visitante: o resumo do caso do tour. Dados sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { casoInicio } from "../lib/inicio/visitante.ts";

const linha = (extra = {}) => ({
  name: "Épsilon (fictícia)",
  is_critical: true,
  vendor_decisions: [
    { status: "substituida", decided_at: "2026-12-22T10:00:00Z", assessments: null },
    {
      status: "vigente",
      decided_at: "2026-12-20T10:00:00Z",
      assessments: {
        assessment_answers: [{ answer: "sim" }, { answer: "nao" }, { answer: null }],
        answer_evidence_files: [{ id: "f1" }],
        answer_reviews: [{ position: 1, verdict: "comprova" }],
        questionnaires: [{ questionnaire_items: [{ position: 1, code: "TP-IAM-01" }, { position: 2, code: "TP-CRI-01" }, { position: 3, code: "TP-GOV-01" }] }],
        ...extra,
      },
    },
  ],
});

test("conta respostas e provas da avaliação da decisão vigente", () => {
  assert.deepEqual(casoInicio(linha()), { nome: "Épsilon (fictícia)", critico: true, perguntas: 3, respondidas: 2, provas: 1, mfaComprovado: true });
});

test("só diz que o MFA foi comprovado com parecer do analista", () => {
  assert.equal(casoInicio(linha({ answer_reviews: [{ position: 1, verdict: "so_declara" }, { position: 2, verdict: "comprova" }] })).mfaComprovado, false);
});

test("sem decisão vigente não há caso para decidir", () => {
  assert.equal(casoInicio(null), null);
  assert.equal(casoInicio({ name: "x", is_critical: false, vendor_decisions: [] }), null);
});
