/** Texto para comparar: sem acento e sem diferença de maiúscula. "Épsilon" e "epsilon" ficam iguais. */
export function semAcento(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

const VARIANTES: Record<string, string> = {
  a: "aáàâãäåAÁÀÂÃÄÅ",
  c: "cçCÇ",
  e: "eéèêëEÉÈÊË",
  i: "iíìîïIÍÌÎÏ",
  n: "nñNÑ",
  o: "oóòôõöOÓÒÔÕÖ",
  u: "uúùûüUÚÙÛÜ",
  y: "yýÿYÝŸ",
};

/**
 * Expressão para o operador `imatch` do banco (~*), que não ignora acento sozinho: cada letra aceita as
 * variantes dela. O resto é escapado, então o que a pessoa digita nunca vira comando da expressão.
 */
export function padraoSemAcento(busca: string): string {
  return Array.from(semAcento(busca))
    .map((c) => (VARIANTES[c] ? `[${VARIANTES[c]}]` : c.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")))
    .join("");
}
