/**
 * Tela de Indicadores, UX-17h1 (página 30 do desenho, com Riscos como núcleo; aprovada por Tanilo em
 * 23/12/2026). Nada aqui recalcula valor, meta ou faixa: tudo isso vem do banco (043 e 045). Só
 * textos curtos e a abertura do RISK-03 por assunto. Regras puras, testadas em
 * tests/indicadores-tela.test.mjs (por isso só importa tipo).
 */
import type { IndicatorRow } from "./catalog";

export const ABAS_INDICADORES = [
  { id: "fora", label: "Fora da meta" },
  { id: "riscos", label: "Riscos" },
  { id: "privacidade", label: "Privacidade" },
  { id: "tprm", label: "Terceiros" },
] as const;
export type AbaIndicadores = (typeof ABAS_INDICADORES)[number]["id"];

/** Nome na tela, em palavras de quem usa. O nome oficial (indicator_targets) segue no CSV, com o código. */
export const NOME_TELA: Record<string, string> = {
  "PRIV-01": "Bases legais sem a prova registrada",
  "PRIV-02": "Operações sem triagem de RIPD",
  "PRIV-03": "Alto risco sem RIPD há mais de 90 dias",
  "PRIV-04": "Operadores fora do ROPA",
  "PRIV-05": "Fornecedores sem papel no tratamento",
  "PRIV-06": "Dado sensível fora do tier do fornecedor",
  "PRIV-07": "Operações sem revisão há 12 meses",
  "PRIV-08": "Riscos de privacidade acima do apetite",
  "PRIV-09": "Operadores sem decisão vigente",
  "PRIV-10": "Tempo para concluir a triagem de RIPD",
  "TPRM-01": "Fornecedores críticos ou Tier 1 com decisão vigente",
  "TPRM-02": "Reavaliações no prazo",
  "TPRM-03": "Fornecedores com risco acima do apetite",
  "TPRM-04": "Fornecedores críticos sem dono",
  "TPRM-05": "Fornecedores críticos sem plano de saída",
  "TPRM-06": "Achados críticos e altos vencidos",
  "TPRM-07": "Fornecedores em saída com risco aberto",
  "TPRM-08": "Fornecedores encerrados com risco aberto",
  "TPRM-09": "Exceções vencidas sem nova decisão",
  "TPRM-10": "Tempo até a decisão do fornecedor",
  "TPRM-11": "Modelo do scorecard sem revisão há 12 meses",
  "RISK-01": "Riscos altos e críticos com revisão em dia",
  "RISK-02": "Tratamentos entregues no prazo",
  "RISK-03": "Riscos acima do apetite",
  "RISK-04": "Riscos sem avaliação há mais de 30 dias",
  "RISK-05": "Riscos sem dono",
  "RISK-06": "Aceites fora da alçada",
  "RISK-07": "Controles críticos com falha",
  "RISK-08": "Riscos altos sem controle descrito",
  "RISK-09": "Aceites de risco vencidos",
  "RISK-10": "Áreas sem gestor",
};

export const nomeTela = (r: { code: string; name: string }) => NOME_TELA[r.code] ?? r.name;

const n1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** "Meta: 0", "Meta: até 10%", "Meta: 90% ou mais". */
export function metaCurta(r: Pick<IndicatorRow, "unit" | "direction" | "target">): string {
  if (r.direction === "info" || r.target === null) return "Só acompanhamento, sem meta";
  const t = `${n1(r.target)}${r.unit === "percentual" ? "%" : r.unit === "dias" ? " dias" : ""}`;
  if (r.direction === "min") return r.unit === "percentual" && r.target >= 100 ? `Meta: ${t}` : `Meta: ${t} ou mais`;
  return r.target === 0 ? `Meta: ${t}` : `Meta: até ${t}`;
}

/** "7 críticos": quantos itens críticos estão fora. Vazio quando não há ou quando o indicador não separa. */
export function textoCriticos(r: Pick<IndicatorRow, "critical_value">): string {
  const n = r.critical_value ?? 0;
  return n > 0 ? `${n1(n)} ${n === 1 ? "crítico" : "críticos"}` : "";
}

/** O que a lista do indicador conta, para o link dizer aonde leva ("Ver os 8 riscos"). */
const ITEM: Record<string, ["o" | "a", string, string]> = {
  operacao: ["a", "operação", "operações"],
  fornecedor: ["o", "fornecedor", "fornecedores"],
  risco: ["o", "risco", "riscos"],
  triagem: ["a", "triagem", "triagens"],
  achado: ["o", "achado", "achados"],
  acao: ["a", "ação", "ações"],
  aceite: ["o", "aceite", "aceites"],
  area: ["a", "área", "áreas"],
};
const ITEM_DO: Record<string, keyof typeof ITEM> = {
  "PRIV-01": "operacao", "PRIV-02": "operacao", "PRIV-03": "triagem", "PRIV-04": "fornecedor", "PRIV-05": "fornecedor",
  "PRIV-07": "operacao", "PRIV-08": "risco", "PRIV-09": "fornecedor", "PRIV-10": "triagem",
  "TPRM-01": "fornecedor", "TPRM-02": "fornecedor", "TPRM-03": "risco", "TPRM-04": "fornecedor", "TPRM-05": "fornecedor",
  "TPRM-07": "fornecedor", "TPRM-08": "risco", "TPRM-09": "fornecedor",
  "TPRM-06": "achado", "RISK-02": "acao", "RISK-06": "aceite", "RISK-10": "area",
  "RISK-01": "risco", "RISK-03": "risco", "RISK-04": "risco", "RISK-05": "risco", "RISK-08": "risco", "RISK-09": "risco",
};

/** O número é o da lista que abre (o TPRM-03 mede fornecedores, mas a lista traz os riscos deles). */
export function textoLink(code: string, itens: number | null): string {
  if (!itens) return "Ver o indicador";
  const [art, um, varios] = ITEM[ITEM_DO[code]] ?? ["o", "item", "itens"];
  return itens === 1 ? `Ver ${art} ${um}` : `Ver ${art}s ${n1(itens)} ${varios}`;
}

/** "Os 8 riscos": título da lista no detalhe. */
export const tituloLista = (code: string, itens: number) => {
  const t = textoLink(code, itens).replace(/^Ver /, "");
  return itens ? t[0].toUpperCase() + t.slice(1) : "A lista";
};

/** "A, B e mais 6.": os primeiros da lista, que já vem do banco com o mais grave na frente. */
export function resumoItens(nomes: string[]): string {
  const u = [...new Set(nomes)];
  if (u.length === 0) return "";
  // "Xi Data Center S.A." já termina em ponto: não dobra.
  const ponto = (s: string) => (s.endsWith(".") ? s : `${s}.`);
  if (u.length === 1) return ponto(u[0]);
  if (u.length === 2) return ponto(`${u[0]} e ${u[1]}`);
  return `${u[0]}, ${u[1]} e mais ${n1(u.length - 2)}.`;
}

/** Por que o indicador ainda não tem número. */
export function motivoSemDados(r: Pick<IndicatorRow, "code" | "unit" | "direction">): string {
  if (r.direction === "info") return "Só acompanhamento, sem meta.";
  if (r.code === "RISK-07") return "Falta a fonte: depende do teste de controles, previsto para uma próxima etapa.";
  if (r.code === "TPRM-06") return "Nenhum achado crítico ou alto em aberto.";
  if (r.code === "RISK-02") return "Nenhum tratamento concluído nos últimos 90 dias, e nenhum vencido em aberto.";
  if (r.code === "PRIV-10") return "Nenhuma triagem concluída nos últimos 90 dias.";
  if (r.code === "TPRM-10") return "Nenhuma decisão entrou em vigor nos últimos 90 dias.";
  return "Nada a medir hoje.";
}

// ---------------------------------------------------------------------------------------------
// Núcleo de Riscos: o RISK-03 aberto por assunto, e quanto dele é de cada módulo.

export type RiscoNucleo = {
  id: string;
  title: string;
  category: string;
  vendor_id: string | null;
  residual_score: number;
  status: string;
  appetite: number | null;
  above_appetite: boolean;
};

export type Nucleo = {
  abertos: number;
  acima: number;
  privacidade: number;
  terceiros: number;
  porAssunto: { id: string; label: string; n: number; limite: number | null }[];
  maisAlto: { id: string; title: string; residual: number; limite: number | null } | null;
};

/**
 * Mesma regra do RISK-03 (045): risco aberto ou em tratamento, residual acima do apetite do assunto e
 * sem aceite aprovado valendo hoje (`aceitos` = ids com aceite válido). Um risco pode ser de
 * Privacidade (assunto) e também de um fornecedor: os dois módulos não somam o total.
 */
export function montarNucleo(
  riscos: RiscoNucleo[],
  aceitos: ReadonlySet<string>,
  assuntos: Record<string, string>,
  limites: Record<string, number | null>,
): Nucleo {
  const abertos = riscos.filter((r) => r.status === "aberto" || r.status === "em_tratamento");
  const acima = abertos.filter((r) => r.above_appetite && !aceitos.has(r.id))
    // Empate na nota: primeiro o que mais passa do limite do assunto dele.
    .sort((a, b) => b.residual_score - a.residual_score || (a.appetite ?? 0) - (b.appetite ?? 0));
  const topo = acima[0];
  return {
    abertos: abertos.length,
    acima: acima.length,
    privacidade: acima.filter((r) => r.category === "privacidade").length,
    terceiros: acima.filter((r) => r.vendor_id).length,
    porAssunto: Object.entries(assuntos)
      .map(([id, label]) => ({ id, label, n: acima.filter((r) => r.category === id).length, limite: limites[id] ?? null }))
      .sort((a, b) => b.n - a.n),
    maisAlto: topo ? { id: topo.id, title: topo.title, residual: topo.residual_score, limite: topo.appetite } : null,
  };
}

/**
 * A abertura só aparece quando bate com o número oficial do banco. Se não bater (leitura no meio de
 * uma mudança, regra alterada num lado só), a tela mostra só o RISK-03, nunca dois números diferentes.
 */
export const nucleoConfere = (n: Nucleo, risk03: number | null | undefined) => risk03 != null && n.acima === Number(risk03);

/** Já contados na linha "No núcleo" do cartão do módulo; não se repetem na lista dele. */
export const NO_NUCLEO = ["PRIV-08", "TPRM-03"];

/** "4 dos 8 riscos acima do apetite são de Privacidade". */
export function fraseNucleo(n: number, total: number, modulo: "privacidade" | "tprm"): { forte: string; resto: string } {
  const fim = modulo === "privacidade" ? ["é de Privacidade", "são de Privacidade"] : ["vem de um fornecedor", "vêm de fornecedores"];
  if (total === 0) return { forte: "Nenhum risco", resto: "acima do apetite" };
  if (n === 0) return { forte: "Nenhum", resto: `dos riscos acima do apetite ${fim[0]}` };
  if (n === total) return n === 1 ? { forte: "O único risco", resto: `acima do apetite ${fim[0]}` } : { forte: `Os ${n1(total)} riscos`, resto: `acima do apetite ${fim[1]}` };
  return { forte: `${n1(n)} dos ${n1(total)} riscos`, resto: `acima do apetite ${n === 1 ? fim[0] : fim[1]}` };
}
