/**
 * Mensagem em português para campo barrado pelo navegador (UX-17e).
 * O aviso padrão segue o idioma do navegador ("Please fill out this field" num Edge em inglês).
 * Regra pura, testada em tests/validacao.test.mjs (por isso sem "@/").
 */
export type Validade = {
  valueMissing?: boolean;
  typeMismatch?: boolean;
  patternMismatch?: boolean;
  tooShort?: boolean;
  tooLong?: boolean;
  rangeUnderflow?: boolean;
  rangeOverflow?: boolean;
  stepMismatch?: boolean;
  badInput?: boolean;
};

export type Campo = { type?: string; minLength?: number; maxLength?: number; min?: string; max?: string; aviso?: string; escolha?: boolean };

export function mensagemDoCampo(v: Validade, c: Campo): string {
  // Mensagem própria do campo (data-aviso) vale para qualquer motivo.
  if (c.aviso) return c.aviso;
  if (v.valueMissing) return c.escolha ? "Escolha uma opção." : "Preencha este campo.";
  if (v.typeMismatch) return c.type === "email" ? "Escreva um e-mail válido, como nome@exemplo.com." : c.type === "url" ? "Escreva um endereço válido, começando por https://." : "Confira o formato deste campo.";
  if (v.tooShort) return `Use pelo menos ${c.minLength} caracteres.`;
  if (v.tooLong) return `Use no máximo ${c.maxLength} caracteres.`;
  if (v.rangeUnderflow) return `O mínimo é ${c.min}.`;
  if (v.rangeOverflow) return `O máximo é ${c.max}.`;
  if (v.patternMismatch) return "Use o formato pedido.";
  if (v.badInput || v.stepMismatch) return "Confira o valor deste campo.";
  return "Confira este campo.";
}
