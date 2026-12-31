/**
 * Nova operação em etapas (UX-17g3, página 23). Regras puras para a tela, sem "@/": testadas em
 * tests/ropa-nova.test.mjs. A regra de verdade continua no gatilho do banco (migração 036): aqui
 * só se esconde a base que o banco recusaria, para a pessoa não escolher e ser barrada no fim.
 */

export const SENSIVEIS = ["saude", "biometria", "outros_sensiveis"];

/** Art. 11 não traz estas bases; o banco recusa com dado sensível. */
export const SO_COMUM = ["execucao_contrato", "legitimo_interesse", "protecao_credito"];
/** Art. 11 II g: só existe para dado sensível. */
export const SO_SENSIVEL = ["prevencao_fraude"];

export const temSensivel = (categorias: string[]) => categorias.some((c) => SENSIVEIS.includes(c));

/** Bases que a etapa 3 mostra, na ordem recebida. */
export function basesPermitidas(todas: string[], categorias: string[]) {
  const s = temSensivel(categorias);
  return todas.filter((b) => (s ? !SO_COMUM.includes(b) : !SO_SENSIVEL.includes(b)));
}

/**
 * Guarda sem fim ("para sempre", "indeterminado"). Mesma regra do gatilho (105): só barra quando o texto
 * inteiro é a falta de prazo, para não recusar "contrato por prazo indeterminado e mais 5 anos".
 */
export function guardaSemFim(texto: string): boolean {
  const t = texto.replace(/^[\s.]+|[\s.]+$/g, "");
  return (
    /para sempre|eternamente|sem prazo (definido|de fim|para)/i.test(texto) ||
    /^(por |com )?((prazo|tempo|per[ií]odo) )?(indeterminad[oa]|indefinid[oa]|indefinidamente|permanente|permanentemente|sempre|eterno|vital[ií]ci[oa]|sem prazo|n[ãa]o sei|n[ãa]o se aplica|n\/a)$/i.test(t)
  );
}

export type Aviso = { titulo: string; texto: string };

/**
 * Quadro "O que isso muda". Dado sensível e dado de criança são critérios específicos de alto
 * risco da Resolução CD/ANPD nº 2/2022 (art. 4º); a triagem só dá alto risco se houver também um
 * critério geral (larga escala ou impacto relevante), por isso o texto diz "pode pedir".
 */
export function avisosNova(titulares: string[], categorias: string[]): Aviso[] {
  const out: Aviso[] = [];
  const s = temSensivel(categorias);
  const c = titulares.includes("criancas");
  if (s) out.push({ titulo: "Tem dado sensível", texto: "A próxima etapa mostra só as bases do art. 11 da LGPD." });
  if (c) out.push({ titulo: "Tem criança ou adolescente", texto: "O tratamento deve ser no melhor interesse deles (art. 14)." });
  if (s || c)
    out.push({
      titulo: "Pode pedir RIPD",
      texto: "Se também atingir muitas pessoas ou tiver impacto relevante, a triagem indica o relatório de impacto.",
    });
  return out;
}
