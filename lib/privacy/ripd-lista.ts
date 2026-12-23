/**
 * Triagens de RIPD, página 24 do desenho (UX-17g4). Regras puras da tela, sem "@/": testadas em
 * tests/ripd-lista.test.mjs. O resultado vem do banco (coluna gerada da 037: alto risco = um
 * critério geral E um específico, Resolução CD/ANPD nº 2/2022, art. 4º); aqui só se explica.
 */

export const ABAS_RIPD = [
  { id: "concluir", label: "Para concluir" },
  { id: "alto", label: "Alto risco" },
  { id: "todas", label: "Todas" },
] as const;
export type AbaRipd = (typeof ABAS_RIPD)[number]["id"];

export type Criterios = {
  g_large_scale: boolean;
  g_significant_effect: boolean;
  s_new_technology: boolean;
  s_public_monitoring: boolean;
  s_automated_decision: boolean;
  s_sensitive_or_vulnerable: boolean;
};

/** Uma linha: triagem existente, ou operação viva sem nenhuma triagem ("Triagem não iniciada"). */
export type LinhaRipd =
  | ({ tipo: "triagem"; status: "rascunho" | "concluida"; result: "alto_risco" | "sem_alto_risco"; risk_id: string | null } & Criterios)
  | { tipo: "sem_triagem" };

const CURTO: Record<keyof Criterios, string> = {
  g_large_scale: "larga escala",
  g_significant_effect: "efeito relevante nos direitos",
  s_new_technology: "tecnologia nova",
  s_public_monitoring: "vigilância de área pública",
  s_automated_decision: "decisão automatizada",
  s_sensitive_or_vulnerable: "dado sensível ou de vulnerável",
};
const GERAIS = ["g_large_scale", "g_significant_effect"] as const;
const ESPECIFICOS = ["s_new_technology", "s_public_monitoring", "s_automated_decision", "s_sensitive_or_vulnerable"] as const;

const juntar = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);
const primeira = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Coluna Motivo: os critérios marcados; sem alto risco, diz qual lado faltou. */
export function motivo(l: LinhaRipd): string {
  if (l.tipo === "sem_triagem") return "Triagem não iniciada";
  const g = GERAIS.filter((k) => l[k]).map((k) => CURTO[k]);
  const e = ESPECIFICOS.filter((k) => l[k]).map((k) => CURTO[k]);
  if (g.length && e.length) return primeira(juntar([...g, ...e]));
  if (!g.length && !e.length) return "Nenhum critério marcado";
  return g.length ? `Só critério geral (${juntar(g)})` : `Só critério específico (${juntar(e)})`;
}

export function resultado(l: LinhaRipd): { texto: string; forte: boolean } {
  if (l.tipo === "sem_triagem") return { texto: "Ainda não calculado", forte: false };
  if (l.result === "alto_risco") return { texto: l.status === "rascunho" ? "Alto risco (rascunho)" : "Alto risco", forte: true };
  return { texto: l.status === "rascunho" ? "Não é alto risco (rascunho)" : "Não é alto risco", forte: false };
}

export type Pode = { preencher: boolean; concluir: boolean };

/** Coluna "Com quem": quem precisa agir agora. Só o Encarregado conclui (037). */
export function comQuem(l: LinhaRipd, pode: Pode): string {
  if (l.tipo === "sem_triagem") return pode.preencher ? "Você" : "Analista, Encarregado ou gestor da área";
  if (l.status === "rascunho") return pode.concluir ? "Você, para concluir" : "Encarregado, para concluir";
  return l.result === "alto_risco" ? (l.risk_id ? "Concluída, risco aberto" : "Concluída") : "Concluída";
}

export type Acao = { rotulo: string; primario: boolean };

export function acao(l: LinhaRipd, pode: Pode): Acao {
  if (l.tipo === "sem_triagem") return pode.preencher ? { rotulo: "Fazer triagem", primario: true } : { rotulo: "Abrir operação", primario: false };
  if (l.status === "rascunho" && (pode.preencher || pode.concluir)) return { rotulo: pode.concluir ? "Concluir" : "Continuar", primario: false };
  return { rotulo: l.status === "concluida" ? "Ver parecer" : "Abrir", primario: false };
}

export function naAba(aba: AbaRipd, l: LinhaRipd): boolean {
  if (aba === "concluir") return l.tipo === "sem_triagem" || l.status === "rascunho";
  if (aba === "alto") return l.tipo === "triagem" && l.result === "alto_risco";
  return true;
}

/** Mesma conta da coluna gerada da 037, para o resultado aparecer na hora (UX-17g5, página 25). */
export function altoRisco(c: Criterios): boolean {
  return GERAIS.some((k) => c[k]) && ESPECIFICOS.some((k) => c[k]);
}

/** Explicação do resultado e o que acontece depois, no quadro ao lado da triagem. */
export function explicacao(c: Criterios): { titulo: string; texto: string; passos: string[] } {
  const g = GERAIS.some((k) => c[k]);
  const e = ESPECIFICOS.some((k) => c[k]);
  if (g && e)
    return {
      titulo: "Alto risco",
      texto: "Atende um critério geral e um específico. Pela Resolução CD/ANPD nº 2/2022, isso caracteriza alto risco e o RIPD é recomendado.",
      passos: ["O Encarregado revisa e dá o parecer.", "Um risco de privacidade é aberto no registro, com o gestor da área como dono."],
    };
  const falta = !g && !e ? "Nenhum critério marcado." : g ? "Falta um critério específico." : "Falta um critério geral.";
  return {
    titulo: "Não é alto risco",
    texto: `${falta} Alto risco exige pelo menos um critério geral e um específico.`,
    passos: ["O Encarregado revisa e dá o parecer.", "Nenhum risco é aberto; a triagem fica registrada."],
  };
}
