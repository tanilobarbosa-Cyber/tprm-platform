import { test } from "node:test";
import assert from "node:assert/strict";
import { enviosPorModelo, linkAntigoParaMontar, normasDoModelo, textoEnvios } from "../lib/questionarios/modelos.ts";

test("link antigo com fornecedor vai para /montar com os mesmos parâmetros", () => {
  assert.equal(linkAntigoParaMontar({ fornecedor: "v1" }), "/painel/questionarios/montar?fornecedor=v1");
  assert.equal(linkAntigoParaMontar({ fw: ["LGPD", "ISO27001"], tier: "1" }), "/painel/questionarios/montar?fw=LGPD&fw=ISO27001&tier=1");
});

test("sem parâmetro de montar fica na lista (aba e ok não contam)", () => {
  assert.equal(linkAntigoParaMontar({}), null);
  assert.equal(linkAntigoParaMontar({ aba: "criados", ok: "questionario" }), null);
});

test("conta envios por modelo só de questionário criado a partir dele", () => {
  const m = enviosPorModelo(
    [
      { id: "q1", profile_id: "p1" },
      { id: "q2", profile_id: "p1" },
      { id: "q3", profile_id: null },
    ],
    [{ questionnaire_id: "q1" }, { questionnaire_id: "q2" }, { questionnaire_id: "q2" }, { questionnaire_id: "q3" }, { questionnaire_id: null }],
  );
  assert.equal(m.get("p1"), 3);
  assert.equal(m.size, 1);
});

test("textos", () => {
  assert.equal(textoEnvios(0), "Nenhum envio ainda");
  assert.equal(textoEnvios(1), "1 envio");
  assert.equal(textoEnvios(4), "4 envios");
  assert.equal(normasDoModelo(["CIS", "NIST"]), "CIS + NIST");
  assert.equal(normasDoModelo([]), "Sem norma ligada");
});
