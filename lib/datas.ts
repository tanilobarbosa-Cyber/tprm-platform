/**
 * Datas na tela sempre no horário de Brasília (UX-1, item 5).
 *
 * O servidor da Vercel roda em UTC: sem timeZone, um registro das 22h aparece no dia
 * seguinte e a hora vem 3 horas adiantada. Use estas funções em vez de chamar
 * toLocaleDateString/toLocaleString direto (tests/ux-padrao.test.mjs barra o uso sem fuso).
 *
 * Data sem hora (coluna date, "AAAA-MM-DD", como prazo e validade) é um dia do
 * calendário, não um instante: é lida ao meio-dia UTC para cair no mesmo dia em Brasília.
 */
export const FUSO = "America/Sao_Paulo";

const SO_DIA = /^\d{4}-\d{2}-\d{2}$/;

function instante(v: string | Date): Date {
  if (v instanceof Date) return v;
  return new Date(SO_DIA.test(v) ? `${v}T12:00:00Z` : v);
}

/** 22/12/2026 */
export function dia(v: string | Date): string {
  return instante(v).toLocaleDateString("pt-BR", { timeZone: FUSO });
}

/** 22/12/2026, 14:05 */
export function diaHora(v: string | Date): string {
  return instante(v).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });
}

/** 14:05 */
export function hora(v: string | Date): string {
  return instante(v).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
}

/** Hoje no calendário de Brasília, como "AAAA-MM-DD" (para comparar com colunas date). */
export function hojeISO(agora: Date = new Date()): string {
  return agora.toLocaleDateString("en-CA", { timeZone: FUSO });
}
