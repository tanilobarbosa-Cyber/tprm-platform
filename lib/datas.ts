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

/**
 * "AAAA-MM-DD" + N meses, como o Postgres faz com `date + make_interval(months => N)`:
 * se o dia não existe no mês de chegada, fica no último dia (31/01 + 1 mês = 28/02).
 * Usado para mostrar antes de decidir a mesma validade que decision_activate grava.
 */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const total = a * 12 + (m - 1) + meses;
  const ano = Math.floor(total / 12);
  const mes = total % 12; // 0 a 11
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${ano}-${p(mes + 1)}-${p(Math.min(d, ultimo))}`;
}

/** "AAAA-MM-DD" + n dias no calendário (UX-14c: prazo do pedido de complemento). */
export function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** "Hoje", "Ontem" ou a data, para a coluna Último acesso (Áreas e pessoas, Visitantes). */
export function ultimoAcesso(v: string | null, agora: Date = new Date()): string {
  if (!v) return "Nunca entrou";
  const d = hojeISO(new Date(v));
  const hoje = hojeISO(agora);
  if (d === hoje) return "Hoje";
  return d === somarDias(hoje, -1) ? "Ontem" : dia(v);
}

/** "Faltam 30 dias" no calendário de Brasília (Visitantes da demo). */
export function faltam(ate: string, agora: Date = new Date()): string {
  const ms = Date.parse(hojeISO(new Date(ate))) - Date.parse(hojeISO(agora));
  const n = Math.round(ms / 86_400_000);
  if (n <= 0) return "Termina hoje";
  return n === 1 ? "Falta 1 dia" : `Faltam ${n} dias`;
}

/** O convite vale 7 dias a partir da criação (migrações 014 e 028). */
export function conviteValeAte(criado: string): string {
  return dia(new Date(new Date(criado).getTime() + 7 * 86_400_000));
}
