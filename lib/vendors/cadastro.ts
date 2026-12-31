/**
 * Cadastro de fornecedor em etapas (UX-10, itens 20 e 21; página 7 do desenho). Regras puras,
 * testadas em tests/cadastro.test.mjs (por isso sem "@/").
 *
 * `tierPrevia` é só a prévia que a tela mostra enquanto a pessoa responde: o tier que vale é o
 * que o banco calcula ao gravar (vendors_compute, última versão na migração 072, regra TIER-v2
 * com o piso da 052). Mudou a regra no banco? Mude aqui e no teste, na mesma fatia.
 */

export type RespostasTier = {
  t_data_type?: string | null;
  t_access_level?: string | null;
  t_business_crit?: string | null;
  t_volume?: string | null;
  integration_answer_analyst?: string | null;
  integration_essential?: boolean;
  integration_scenarios?: string[];
};

export type PreviaTier = {
  /** null enquanto falta resposta. */
  tier: 1 | 2 | 3 | null;
  /** "Ainda não sei" na integração: o banco grava o tier como provisório. */
  provisorio: boolean;
  /** O que falta responder para o banco gravar o tier (com o piso, o tier já aparece antes). */
  faltam: string[];
  /** Por que deu esse tier, em uma frase. */
  motivo: string | null;
  acessoEfetivo: "nenhum" | "dados" | "logico" | null;
};

const ACESSOS = ["nenhum", "dados", "logico"] as const;
type Acesso = (typeof ACESSOS)[number];
/** Cenários que dão acesso lógico (integration_access_level, migração 030). */
const CENARIOS_LOGICOS = ["conector", "rede_vpn", "agente", "addon", "banco_dados"];

export function tierPrevia(r: RespostasTier): PreviaTier {
  const integra = r.integration_answer_analyst === "sim" ? "sim" : r.integration_answer_analyst === "nao" ? "nao" : "nao_sei";
  let acesso: Acesso | null = (ACESSOS as readonly string[]).includes(r.t_access_level ?? "") ? (r.t_access_level as Acesso) : null;
  if (integra === "sim") {
    const viaIntegracao: Acesso = (r.integration_scenarios ?? []).some((c) => CENARIOS_LOGICOS.includes(c)) ? "logico" : "dados";
    acesso = acesso ? ACESSOS[Math.max(ACESSOS.indexOf(acesso), ACESSOS.indexOf(viaIntegracao))] : viaIntegracao;
  } else if (integra === "nao_sei") {
    acesso = acesso ? ACESSOS[Math.max(ACESSOS.indexOf(acesso), ACESSOS.indexOf("dados"))] : "dados";
  }
  const essencial = integra === "sim" && !!r.integration_essential;

  const faltam: string[] = [];
  if (!r.t_data_type) faltam.push("o dado pessoal");
  if (!acesso) faltam.push("o acesso");
  if (!r.t_volume) faltam.push("quantas pessoas são afetadas");
  if (!r.t_business_crit) faltam.push("a criticidade para o negócio");
  const provisorio = integra === "nao_sei";
  // Piso de Tier 1 (052): vale qualquer que seja o resto, então já aparece mesmo com resposta faltando.
  const piso =
    acesso === "logico"
      ? "Porque ele acessa nossos sistemas."
      : r.t_data_type === "sensivel" && (r.t_volume === "medio" || r.t_volume === "alto")
        ? "Porque trata dado sensível ou de crianças de muitas pessoas."
        : null;
  if (faltam.length) return { tier: piso ? 1 : null, provisorio, faltam, motivo: piso, acessoEfetivo: acesso };

  const pontos =
    ({ nenhum: 0, pessoal: 2 } as Record<string, number>)[r.t_data_type!] ?? 4;
  const soma =
    pontos +
    ({ nenhum: 0, dados: 2, logico: 4 } as Record<string, number>)[acesso!] +
    (({ baixa: 0, media: 2 } as Record<string, number>)[r.t_business_crit!] ?? 4) +
    (({ baixo: 0, medio: 1 } as Record<string, number>)[r.t_volume!] ?? 2);
  let tier: 1 | 2 | 3 = soma >= 10 ? 1 : soma >= 5 ? 2 : 3;
  let motivo = `Pela soma das respostas (${soma} de 14 pontos).`;
  if (essencial && acesso === "logico" && tier === 3) {
    tier = 2;
    motivo = "Porque a integração é essencial e dá acesso aos nossos sistemas.";
  }
  if (piso) {
    tier = 1;
    motivo = piso;
  }
  return { tier, provisorio, faltam, motivo, acessoEfetivo: acesso };
}

/** O que cada tier pede, nas regras da plataforma (SPEC 5.1 e 5.4; migrações 053, 054 e 059). */
export const TIER_EXIGE: Record<1 | 2 | 3, string[]> = {
  1: ["Questionário completo, todos os domínios", "Parecer do analista em toda resposta Sim, Parcial e N/A", "Reavaliação todo ano"],
  2: ["Questionário dos domínios do Tier 2", "Parecer do analista em toda resposta Sim, Parcial e N/A", "Reavaliação a cada 2 anos"],
  3: ["Questionário só dos domínios essenciais", "Parecer do analista nos controles de bloqueio e obrigatórios", "Reavaliação a cada 3 anos"],
};

/** Nome sem acento, caixa, pontuação e sufixo societário, para comparar cadastros. */
export function normalizarNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(ltda|s ?a|sa|me|epp|eireli|inc|llc|ltd|cia|companhia)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function distancia(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/**
 * Cadastros já existentes com nome parecido (mesmo nome normalizado, um contido no outro, ou
 * até 2 letras de diferença; 1 letra para nomes curtos). Só aviso: o banco não proíbe nomes
 * parecidos, e a pessoa decide.
 */
export function parecidos<T extends { name: string }>(nome: string, existentes: T[], max = 3): T[] {
  const n = normalizarNome(nome);
  if (n.length < 3) return [];
  const limite = n.length <= 6 ? 1 : 2;
  return existentes
    .map((e) => ({ e, x: normalizarNome(e.name) }))
    .filter(({ x }) => x.length >= 3 && (x === n || x.startsWith(n + " ") || n.startsWith(x + " ") || distancia(x, n) <= limite))
    .slice(0, max)
    .map(({ e }) => e);
}

/**
 * Cadastro que já usa o mesmo CNPJ (item 37). Só aviso: filial e contrato separado existem, então
 * a pessoa confere antes de criar outro. `menos` é o próprio fornecedor, na edição.
 */
export function mesmoCnpj<T extends { id: string; synthetic_tax_id?: string | null }>(cnpj: string, existentes: T[], menos?: string): T[] {
  const n = cnpj.replace(/\D/g, "");
  if (n.length !== 14) return [];
  return existentes.filter((e) => e.id !== menos && (e.synthetic_tax_id ?? "").replace(/\D/g, "") === n).slice(0, 3);
}
