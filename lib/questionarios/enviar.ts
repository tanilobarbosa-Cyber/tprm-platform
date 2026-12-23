/**
 * Enviar questionário (UX-17f3, página 20 do desenho). Sem import, para o teste rodar no Node.
 */

/** Prazo sugerido por tier, em dias corridos (escolha de Tanilo em 23/12/2026). Só preenche a data; o analista muda. */
export const PRAZO_POR_TIER: Record<1 | 2 | 3, number> = { 1: 15, 2: 20, 3: 30 };
/** Sem tier (questionário modelo): o prazo mais longo. */
export const PRAZO_SEM_TIER = 30;
/** O banco recusa prazo com menos de 3 dias (mesma regra do formulário antigo). */
export const PRAZO_MINIMO = 3;

/** Data de hoje mais `dias`, em AAAA-MM-DD, no fuso de Brasília. */
export function somarDias(hoje: Date, dias: number): string {
  const sp = new Date(hoje.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  sp.setDate(sp.getDate() + dias);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${sp.getFullYear()}-${p(sp.getMonth() + 1)}-${p(sp.getDate())}`;
}

export function prazoSugerido(tier: number | null, hoje: Date): { dias: number; data: string } {
  const dias = tier === 1 || tier === 2 || tier === 3 ? PRAZO_POR_TIER[tier] : PRAZO_SEM_TIER;
  return { dias, data: somarDias(hoje, dias) };
}

/** Coluna "Arquivo": obrigatória da empresa, pede evidência ou não pede. */
export function arquivoDaPergunta(i: { evidence_hint: string | null; mandatory_effect: string | null }): string {
  if (i.mandatory_effect) return "Obrigatória";
  return i.evidence_hint ? "Pede" : "Não pede";
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Quem vai responder: contato cadastrado (pelo id) ou outra pessoa (nome e e-mail digitados). */
export function quemResponde(
  escolha: string,
  contatos: { id: string; name: string; email: string }[],
  nome: string,
  email: string,
): { ok: true; nome: string; email: string } | { ok: false; erro: string } {
  if (escolha && escolha !== "outra") {
    const c = contatos.find((x) => x.id === escolha);
    return c ? { ok: true, nome: c.name, email: c.email.toLowerCase() } : { ok: false, erro: "Escolha um contato do fornecedor." };
  }
  const n = nome.trim();
  const e = email.trim().toLowerCase();
  if (n.length < 2) return { ok: false, erro: "Escreva o nome de quem vai responder." };
  if (!EMAIL.test(e) || e.length > 200) return { ok: false, erro: "Escreva um e-mail válido, como nome@exemplo.com." };
  return { ok: true, nome: n.slice(0, 120), email: e };
}
