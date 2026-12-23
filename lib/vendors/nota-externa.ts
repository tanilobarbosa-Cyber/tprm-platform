/**
 * Nota externa (UX-17e, página 16 do desenho). Regras puras, testadas em
 * tests/nota-externa.test.mjs (por isso sem "@/").
 */

/**
 * Pontos de um gráfico de linha (SVG polyline) para as notas, da mais antiga para a mais nova.
 * Nota é de 0 a 100: o eixo vertical é fixo nessa escala, para subir ou descer pouco não parecer muito.
 * Nota ausente (null) fica fora da linha.
 */
export function pontosDaLinha(notas: (number | null)[], largura: number, altura: number, margem = 6): { x: number; y: number }[] {
  const validas = notas.map((n, i) => ({ n, i })).filter((p): p is { n: number; i: number } => typeof p.n === "number");
  if (validas.length === 0) return [];
  const passo = notas.length > 1 ? (largura - 2 * margem) / (notas.length - 1) : 0;
  return validas.map(({ n, i }) => ({
    x: Math.round((notas.length > 1 ? margem + i * passo : largura / 2) * 10) / 10,
    y: Math.round((margem + (1 - Math.min(Math.max(n, 0), 100) / 100) * (altura - 2 * margem)) * 10) / 10,
  }));
}

/** "Conceito C. Eram 58 em 21/12/2026." A data já vem formatada (horário de Brasília). */
export function frasesDaNota(conceito: string | null, anterior: number | null, dataAnterior: string | null): string {
  const partes: string[] = [];
  if (conceito) partes.push(`Conceito ${conceito}.`);
  if (anterior !== null && dataAnterior) partes.push(`Eram ${anterior} em ${dataAnterior}.`);
  else partes.push("Primeira análise.");
  return partes.join(" ");
}

/** Monta o endereço do "Criar achado" já preenchido (a pessoa confere e grava na tela de achado novo). */
export function linkCriarAchado(vendorId: string, titulo: string, severidade: string, recomendacao: string): string {
  const q = new URLSearchParams({ fornecedor: vendorId, titulo: titulo.slice(0, 200), severidade, descricao: `Nota externa: ${recomendacao}`.slice(0, 2000) });
  return `/painel/achados/novo?${q.toString()}`;
}
