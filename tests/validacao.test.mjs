// Unit tests for lib/ui/validacao.ts (UX-17e, avisos de campo em português). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mensagemDoCampo } from "../lib/ui/validacao.ts";

test("obrigatório: texto e escolha", () => {
  assert.equal(mensagemDoCampo({ valueMissing: true }, {}), "Preencha este campo.");
  assert.equal(mensagemDoCampo({ valueMissing: true }, { escolha: true }), "Escolha uma opção.");
});

test("e-mail, tamanho e formato", () => {
  assert.equal(mensagemDoCampo({ typeMismatch: true }, { type: "email" }), "Escreva um e-mail válido, como nome@exemplo.com.");
  assert.equal(mensagemDoCampo({ tooShort: true }, { minLength: 10 }), "Use pelo menos 10 caracteres.");
  assert.equal(mensagemDoCampo({ patternMismatch: true }, {}), "Use o formato pedido.");
  assert.equal(mensagemDoCampo({ rangeUnderflow: true }, { min: "50" }), "O mínimo é 50.");
});

test("mensagem própria do campo vale para qualquer motivo", () => {
  assert.equal(mensagemDoCampo({ valueMissing: true }, { aviso: "Escreva o motivo." }), "Escreva o motivo.");
});
