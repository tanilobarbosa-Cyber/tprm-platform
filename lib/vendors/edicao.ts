/**
 * Editar fornecedor (UX-17d, página 14 do desenho): o que a edição muda na classificação e se o
 * tier muda. Regras puras, testadas em tests/edicao.test.mjs (por isso sem "@/").
 *
 * A prévia usa `tierPrevia` (espelho de vendors_compute). O tier que vale é o que o banco grava;
 * se a edição mudar o tier, o banco exige o motivo (migração 090, vendors_zz_tier_reason).
 */
/** Mesmo formato de RespostasTier (cadastro.ts), repetido para este arquivo não importar outro. */
export type RespostasTier = {
  t_data_type?: string | null;
  t_access_level?: string | null;
  t_business_crit?: string | null;
  t_volume?: string | null;
  integration_answer_analyst?: string | null;
  integration_essential?: boolean;
  integration_scenarios?: string[];
};
type Tier = 1 | 2 | 3 | null;

/** Rótulos curtos das respostas de classificação, como na página 14. */
export const OPCOES_EDICAO = {
  t_data_type: { nenhum: "Nenhum", pessoal: "Comum", sensivel: "Sensível" },
  t_access_level: { nenhum: "Não", dados: "Só recebe dados", logico: "Acessa nossos sistemas" },
  t_volume: { baixo: "Até mil", medio: "Mil a 100 mil", alto: "Mais de 100 mil" },
  t_business_crit: { baixa: "Pouco", media: "Médio", alta: "Muito" },
  integration_answer_analyst: { sim: "Sim", nao: "Não", nao_sei: "Ainda não sei" },
} as const;

export const ROTULO_CAMPO: Record<keyof typeof OPCOES_EDICAO, string> = {
  t_data_type: "Tipo de dado",
  t_access_level: "Acesso aos sistemas",
  t_volume: "Quantas pessoas",
  t_business_crit: "Dependência do negócio",
  integration_answer_analyst: "Integração",
};

export type Mudanca = { campo: string; de: string; para: string };

const vazio = "Sem resposta";

function rotulo(campo: keyof typeof OPCOES_EDICAO, v: string | null | undefined): string {
  if (!v) return vazio;
  return (OPCOES_EDICAO[campo] as Record<string, string>)[v] ?? v;
}

/** Respostas de classificação que mudaram, na ordem da tela. */
export function mudancas(antes: RespostasTier, depois: RespostasTier): Mudanca[] {
  const out: Mudanca[] = [];
  for (const campo of Object.keys(OPCOES_EDICAO) as (keyof typeof OPCOES_EDICAO)[]) {
    const a = (antes[campo] as string | null | undefined) || null;
    const d = (depois[campo] as string | null | undefined) || null;
    if (a !== d) out.push({ campo: ROTULO_CAMPO[campo], de: rotulo(campo, a), para: rotulo(campo, d) });
  }
  const cenA = [...(antes.integration_scenarios ?? [])].sort().join(",");
  const cenD = [...(depois.integration_scenarios ?? [])].sort().join(",");
  if (cenA !== cenD) out.push({ campo: "Como se integra", de: cenA ? "Outros cenários" : vazio, para: cenD ? "Cenários novos" : vazio });
  if (!!antes.integration_essential !== !!depois.integration_essential) {
    out.push({ campo: "Integração essencial", de: antes.integration_essential ? "Sim" : "Não", para: depois.integration_essential ? "Sim" : "Não" });
  }
  return out;
}

export type TierEdicao = {
  /** Tier gravado hoje (null se ainda não tem). */
  atual: 1 | 2 | 3 | null;
  /** Tier que a edição deve gravar, pela prévia. */
  novo: 1 | 2 | 3 | null;
  /** A edição muda o tier: o motivo é obrigatório. */
  muda: boolean;
  /** O tier cai (número maior = menos exigente): vira pedido ao CISO (R3, migração 100). */
  desce: boolean;
};

/** Item 5: "sensível em escala" marcado com tipo de dado que não é sensível. O banco recusa (100). */
export function seContradiz(r: { t_data_type?: string | null; c_sensitive_at_scale?: boolean }): boolean {
  return r.c_sensitive_at_scale === true && r.t_data_type !== "sensivel";
}

/**
 * Compara a prévia (tierPrevia) das respostas novas com a prévia das respostas de hoje. Usar a prévia dos dois
 * lados evita pedir motivo só porque o tier gravado inclui a resposta do fornecedor no portal
 * (integration_answer_vendor), que a tela de edição não muda.
 */
export function tierDaEdicao(tierGravado: number | null, pa: Tier, pd: Tier): TierEdicao {
  const atual = tierGravado === 1 || tierGravado === 2 || tierGravado === 3 ? tierGravado : null;
  const muda = atual !== null && pd !== null && pa !== pd;
  return { atual, novo: muda ? pd : atual, muda, desce: muda && pa !== null && pd > pa };
}
