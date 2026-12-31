/**
 * Detalhe do indicador, UX-17h2 (página 31 do desenho, aprovada por Tanilo em 23/12/2026).
 * Nada aqui recalcula valor, meta ou faixa: vêm do banco (043, 045, 071 e 092). As fichas repetem em
 * palavras o que o SQL conta, e "quem responde" e "quem acompanha" vêm de
 * docs/propostas/indicadores-privacidade.md. Regras puras, testadas em
 * tests/indicadores-detalhe.test.mjs.
 */
import type { IndicatorRow, Snapshot } from "./catalog";

export type ItemIndicador = { item_ref: string | null; item_name: string; area_name: string | null; note: string | null; critical: boolean | null };

/** calculo: a conta em uma frase; dono: quem responde; acompanha: quem recebe e de quanto em quanto tempo. */
export const FICHA: Record<string, { calculo: string; dono: string; acompanha: string }> = {
  "PRIV-01": { calculo: "Operações com legítimo interesse sem o teste de balanceamento, ou com consentimento sem o registro de coleta e revogação, sobre todas as operações com essas duas bases.", dono: "Encarregado", acompanha: "Encarregado e comitê, todo mês" },
  "PRIV-02": { calculo: "Operações ativas ou em revisão sem triagem de RIPD concluída depois da última mudança importante, sobre todas as operações.", dono: "Encarregado", acompanha: "Encarregado, gestor da área e comitê, todo mês" },
  "PRIV-03": { calculo: "Triagens com resultado de alto risco há mais de 90 dias e com o risco ainda aberto.", dono: "Encarregado", acompanha: "Gestor da área, CISO e comitê, todo mês" },
  "PRIV-04": { calculo: "Fornecedores operadores, suboperadores ou controladores conjuntos que não estão em nenhuma operação do ROPA.", dono: "Encarregado", acompanha: "Analista de risco e Encarregado, todo mês" },
  "PRIV-05": { calculo: "Fornecedores com dado pessoal ou sensível e sem papel no tratamento definido.", dono: "Encarregado", acompanha: "Analista de risco, todo mês" },
  "PRIV-06": { calculo: "Fornecedores ligados a operação com dado sensível, mas cadastrados com outro tipo de dado.", dono: "Analista de risco", acompanha: "Encarregado, todo mês" },
  "PRIV-07": { calculo: "Operações nunca revisadas ou com a última revisão há mais de 12 meses, sobre todas as operações.", dono: "Encarregado", acompanha: "Gestor da área, a cada 3 meses" },
  "PRIV-08": { calculo: "Riscos de privacidade abertos com nota residual maior que o limite, sem carta de aceite válida.", dono: "Encarregado", acompanha: "CISO e comitê, todo mês" },
  "PRIV-09": { calculo: "Operadores e suboperadores no ROPA sem decisão vigente ou com a reavaliação vencida, sobre todos os que estão no ROPA.", dono: "Analista de risco", acompanha: "Encarregado, todo mês" },
  "PRIV-10": { calculo: "Tempo do meio (mediana), em dias, entre abrir e concluir a triagem, nos últimos 90 dias.", dono: "Encarregado", acompanha: "Comitê, todo mês" },
  "TPRM-01": { calculo: "Fornecedores críticos ou Tier 1 com decisão vigente, sobre todos os críticos ou Tier 1.", dono: "Analista de risco", acompanha: "CISO e comitê, todo mês" },
  "TPRM-02": { calculo: "Fornecedores ativos com a reavaliação dentro do prazo, sobre os ativos com data marcada.", dono: "Analista de risco", acompanha: "CISO, todo mês" },
  "TPRM-03": { calculo: "Fornecedores com pelo menos um risco aberto acima do limite do assunto, sem carta de aceite válida.", dono: "Analista de risco", acompanha: "CISO e comitê, todo mês" },
  "TPRM-04": { calculo: "Fornecedores críticos sem dono do negócio, ou com dono que não está mais ativo.", dono: "Analista de risco", acompanha: "CISO, todo mês" },
  "TPRM-05": { calculo: "Fornecedores críticos sem alternativa, ou difíceis de trocar, com o plano de saída vazio.", dono: "Gestor da área", acompanha: "CISO e comitê, a cada 3 meses" },
  "TPRM-06": { calculo: "Achados críticos e altos com o prazo vencido, sobre os achados críticos e altos em aberto.", dono: "Analista de risco", acompanha: "Gestor da área e CISO, todo mês" },
  "TPRM-07": { calculo: "Fornecedores em saída que ainda têm risco aberto.", dono: "Gestor da área", acompanha: "Analista de risco e Encarregado, todo mês" },
  "TPRM-08": { calculo: "Fornecedores já encerrados que ainda têm risco aberto. O normal é zero: qualquer caso pede investigação.", dono: "Analista de risco", acompanha: "CISO, assim que acontece" },
  "TPRM-09": { calculo: "Aprovações por exceção que passaram da validade sem uma decisão nova.", dono: "Analista de risco", acompanha: "Comitê, todo mês" },
  "TPRM-10": { calculo: "Tempo do meio (mediana), em dias, entre abrir a avaliação e a decisão entrar em vigor, nos últimos 90 dias. Decisão à espera de aprovação ou recusada não conta.", dono: "Analista de risco", acompanha: "Comitê, todo mês" },
  "TPRM-11": { calculo: "Conta 1 quando o modelo do scorecard em uso está há mais de 12 meses sem revisão do comitê.", dono: "Comitê, que revisa", acompanha: "CISO, que propõe a mudança, todo mês" },
  "RISK-01": { calculo: "Riscos com nota inicial alta ou crítica e revisão em dia, sobre todos os abertos nessa faixa.", dono: "Analista de risco", acompanha: "CISO e comitê, todo mês" },
  "RISK-02": { calculo: "Ações de tratamento concluídas dentro do prazo, sobre as concluídas nos últimos 90 dias mais as vencidas ainda abertas.", dono: "Gestor da área", acompanha: "CISO e comitê, todo mês" },
  "RISK-03": { calculo: "Riscos abertos com nota residual maior que o limite do assunto, sem carta de aceite válida.", dono: "Analista de risco", acompanha: "CISO e comitê, todo mês" },
  "RISK-04": { calculo: "Riscos abertos há mais de 30 dias, sem revisão, sem alvo e com a mesma nota do registro.", dono: "Analista de risco", acompanha: "Gestor da área e CISO, todo mês" },
  "RISK-05": { calculo: "Riscos abertos sem dono, ou com dono que não está mais ativo.", dono: "Analista de risco", acompanha: "CISO e comitê, todo mês" },
  "RISK-06": { calculo: "Aceites aprovados sem todas as assinaturas exigidas, sem alçada registrada ou aprovados por quem pediu. O normal é zero: qualquer caso pede investigação.", dono: "Analista de risco", acompanha: "CISO e comitê, assim que acontece" },
  "RISK-07": { calculo: "Controles críticos que falharam no teste. Ainda não há teste de controle na plataforma.", dono: "Dono do controle", acompanha: "CISO e comitê, todo mês" },
  "RISK-08": { calculo: "Riscos com nota inicial alta ou crítica, sem controle descrito e com nota residual igual à inicial.", dono: "Gestor da área", acompanha: "CISO, todo mês" },
  "RISK-09": { calculo: "Riscos marcados como aceitos sem carta de aceite válida hoje.", dono: "Gestor da área", acompanha: "Comitê, todo mês" },
  "RISK-10": { calculo: "Áreas com operação, fornecedor ou triagem em andamento e sem gestor ativo.", dono: "Administrador", acompanha: "Encarregado e analista de risco, todo mês" },
};

const ASSUNTO: Record<string, string> = {
  seguranca: "Segurança", privacidade: "Privacidade", continuidade: "Continuidade", concentracao: "Concentração",
  financeiro: "Financeiro", regulatorio: "Regulatório", reputacao: "Reputação",
};

/** A situação que o banco devolve, em palavras de quem usa. O que não reconhece passa como veio. */
export function situacao(note: string | null): string {
  if (!note) return "";
  return note
    .replace(/^Categoria (\w+): residual (\S+) acima do apetite (\S+)$/, (_, c: string, r, a) => `${ASSUNTO[c] ?? c}: nota ${r} para um limite de ${a}`)
    .replace(/^Residual (\S+) acima do apetite (\S+)$/, "Nota $1 para um limite de $2")
    .replace(/^Severidade critico\b/, "Severidade crítica")
    .replace(/^Severidade alto\b/, "Severidade alta")
    .replace(/\bhá 1 dias\b/, "há 1 dia")
    .replace(/^0\.\d dias$/, "Menos de 1 dia")
    .replace(/^1\.0 dias$/, "1 dia")
    .replace(/^(\d+)\.(\d) dias$/, (_, n: string, d: string) => `${n}${d === "0" ? "" : `,${d}`} dias`)
    .replace(/^Dado sensivel\b/, "Dado sensível")
    .replace("Papel: controlador_conjunto", "Papel: controlador conjunto")
    .replace("nenhuma operação viva no ROPA", "em nenhuma operação do ROPA")
    .replace("tiering do fornecedor: ", "no cadastro do fornecedor: ")
    .replace(/Em offboarding desde/, "Em saída desde")
    .replace(/com 1 risco\(s\) aberto\(s\)/, "com 1 risco aberto")
    .replace(/risco\(s\) aberto\(s\)/, "riscos abertos")
    .replace(/\b1 operação\(ões\)/, "1 operação")
    .replace("operação(ões)", "operações")
    .replace(/\b1 fornecedor\(es\)/, "1 fornecedor")
    .replace("fornecedor(es)", "fornecedores")
    .replace(/\brisco em_tratamento\b/, "risco em tratamento")
    .replace(/^Inerente (\S+);/, "Nota inicial $1;")
    .replace("residual igual ao inerente", "a nota não caiu");
}

/** O que a pessoa já pode ler (RLS), para levar cada linha até onde se resolve. */
export type Fontes = {
  operacoes?: { id: string; code: string }[];
  triagens?: { id: string; code: string }[];
  fornecedores?: { id: string; name: string }[];
  riscos?: { id: string }[];
  acoes?: { id: string; risk_id: string | null; vendor_id: string | null }[];
};
type TipoFonte = keyof Fontes;

const DESTINO: Record<string, TipoFonte | "aceites" | "modelo" | "areas"> = {
  "PRIV-01": "operacoes", "PRIV-02": "operacoes", "PRIV-06": "operacoes", "PRIV-07": "operacoes",
  "PRIV-03": "triagens", "PRIV-10": "triagens",
  "PRIV-04": "fornecedores", "PRIV-05": "fornecedores", "PRIV-09": "fornecedores",
  "TPRM-01": "fornecedores", "TPRM-02": "fornecedores", "TPRM-04": "fornecedores", "TPRM-05": "fornecedores",
  "TPRM-06": "fornecedores", "TPRM-07": "fornecedores", "TPRM-09": "fornecedores", "TPRM-10": "fornecedores",
  "PRIV-08": "riscos", "TPRM-03": "riscos", "TPRM-08": "riscos",
  "RISK-01": "riscos", "RISK-03": "riscos", "RISK-04": "riscos", "RISK-05": "riscos", "RISK-08": "riscos", "RISK-09": "riscos",
  "RISK-02": "acoes", "RISK-06": "aceites", "TPRM-11": "modelo", "RISK-10": "areas",
};

/** Qual lista a tela precisa ler para montar os links deste indicador. */
export function fonteDe(code: string): TipoFonte | null {
  const d = DESTINO[code];
  return d && d !== "aceites" && d !== "modelo" && d !== "areas" ? d : null;
}

/** Um só resultado, ou nada: na dúvida (nome ou começo de id repetido) a linha fica sem botão. */
const unico = <T,>(lista: T[] | undefined, f: (x: T) => boolean): T | null => {
  const r = (lista ?? []).filter(f);
  return r.length === 1 ? r[0] : null;
};

export function destino(code: string, item: Pick<ItemIndicador, "item_ref" | "item_name">, f: Fontes): { href: string; label: string } | null {
  const ref = item.item_ref;
  switch (DESTINO[code]) {
    case "operacoes": {
      const o = unico(f.operacoes, (x) => x.code === ref);
      return o && { href: `/painel/privacidade/ropa/${o.id}`, label: "Abrir a operação" };
    }
    case "triagens": {
      const t = unico(f.triagens, (x) => x.code === ref);
      return t && { href: `/painel/privacidade/ripd/${t.id}`, label: "Abrir a triagem" };
    }
    case "fornecedores": {
      // TPRM-06 traz "Fornecedor: achado"; os outros trazem só o nome.
      const v = unico(f.fornecedores, (x) => (code === "TPRM-06" ? item.item_name.startsWith(`${x.name}: `) : x.name === item.item_name));
      return v && { href: `/painel/fornecedores/${v.id}${code === "TPRM-06" ? "#plano" : ""}`, label: code === "TPRM-06" ? "Abrir o plano" : "Abrir o fornecedor" };
    }
    case "riscos": {
      const r = ref ? unico(f.riscos, (x) => x.id.startsWith(ref)) : null;
      return r && { href: `/painel/riscos/${r.id}`, label: "Abrir o risco" };
    }
    case "acoes": {
      const a = ref ? unico(f.acoes, (x) => x.id.startsWith(ref)) : null;
      if (a?.risk_id) return { href: `/painel/riscos/${a.risk_id}`, label: "Abrir o risco" };
      return a?.vendor_id ? { href: `/painel/fornecedores/${a.vendor_id}#plano`, label: "Abrir o plano" } : null;
    }
    case "aceites":
      return { href: "/painel/riscos/aceites", label: "Ver os aceites" };
    case "modelo":
      return { href: "/painel/modelo-scorecard", label: "Abrir o modelo" };
    case "areas":
      return { href: "/painel/areas", label: "Ver as áreas" };
    default:
      return null;
  }
}

/** A referência só aparece quando a pessoa a reconhece (ROPA-001, RIPD-002, controle); começo de id, não. */
export const refVisivel = (ref: string | null) => (ref && !/^[0-9a-f]{8}$/.test(ref) ? ref : null);

// ---------------------------------------------------------------------------------------------
/**
 * 110: quando a conta do indicador muda, as medidas da conta antiga não entram na evolução nem na
 * tendência. `desde` é o primeiro dia da conta atual; nulo se ela nunca mudou nesta janela.
 */
export function mesmaConta<T extends Snapshot & { formula_version?: number }>(snaps: T[], versao: number, hoje: string): { snaps: T[]; desde: string | null } {
  const atuais = snaps.filter((s) => s.formula_version === undefined || s.formula_version === versao);
  if (atuais.length === snaps.length) return { snaps, desde: null };
  return { snaps: atuais, desde: atuais.map((s) => s.ref_date).sort()[0] ?? hoje };
}

/** Dias sem medida entre a primeira e a última barra (só no gráfico por dia). */
export function diasSemMedida(e: Evolucao): number {
  if (e.por !== "dia" || e.barras.length < 2) return 0;
  const total = Math.round((Date.parse(e.barras[e.barras.length - 1].dia) - Date.parse(e.barras[0].dia)) / 86400000) + 1;
  return total - e.barras.length;
}

// Evolução: uma barra por dia; com 2 meses de história, uma por mês (a última medida de cada mês).

export type Barra = { dia: string; valor: number; rotulo: string };
export type Evolucao = { por: "dia" | "mes"; barras: Barra[] };

export const DIAS_NO_GRAFICO = 15;
export const MESES_NO_GRAFICO = 6;
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const n1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const diaMes = (iso: string) => `${Number(iso.slice(8, 10))}/${iso.slice(5, 7)}`;

export const textoMedida = (unit: IndicatorRow["unit"], v: number) => (unit === "percentual" ? `${n1(v)}%` : n1(v));

const medida = (unit: IndicatorRow["unit"], s: Pick<Snapshot, "value" | "denominator">) =>
  s.value === null ? null : unit === "percentual" ? (s.denominator ? (100 * Number(s.value)) / Number(s.denominator) : null) : Number(s.value);

/**
 * `hoje` é o número oficial do momento: entra no lugar da foto do dia, para a última barra ser igual ao
 * número grande. Quem lê a soma das áreas não passa `hoje` (a soma pode medir outro conjunto).
 */
export function evolucao(unit: IndicatorRow["unit"], snaps: Snapshot[], hoje?: Pick<IndicatorRow, "value" | "denominator" | "ref_date">): Evolucao {
  const porDia = new Map(snaps.map((s) => [s.ref_date, medida(unit, s)]));
  if (hoje) porDia.set(hoje.ref_date, medida(unit, hoje));
  const serie = [...porDia].filter((x): x is [string, number] => x[1] !== null).sort((a, b) => a[0].localeCompare(b[0]));
  if (serie.length === 0) return { por: "dia", barras: [] };
  const idade = (Date.parse(serie[serie.length - 1][0]) - Date.parse(serie[0][0])) / 86400000;
  if (idade >= 60) {
    const porMes = new Map(serie.map(([d, v]) => [d.slice(0, 7), [d, v] as const]));
    return {
      por: "mes",
      barras: [...porMes.values()].slice(-MESES_NO_GRAFICO).map(([d, valor]) => ({ dia: d, valor, rotulo: MES[Number(d.slice(5, 7)) - 1] })),
    };
  }
  return { por: "dia", barras: serie.slice(-DIAS_NO_GRAFICO).map(([d, valor]) => ({ dia: d, valor, rotulo: diaMes(d) })) };
}

/** "Eram 11 em 9/12.": de onde o número veio na janela da tendência. Vazio sem outra medida. */
export function fraseAntes(unit: IndicatorRow["unit"], e: Evolucao): string {
  const p = e.barras[0];
  if (!p || e.barras.length < 2) return "";
  const v = `${textoMedida(unit, p.valor)}${unit === "dias" ? (p.valor === 1 ? " dia" : " dias") : ""}`;
  return `${p.valor === 1 || unit === "percentual" || p.valor === 0 ? "Era" : "Eram"} ${v} em ${diaMes(p.dia)}.`;
}

/** Altura do gráfico de evolução, em px (h-44), e o espaço que o número ocupa. */
export const ALTURA_GRAFICO = 176;
const NUMERO = 24;
const FOLGA = 4;

/**
 * Onde escrever o número da barra sem que a linha da meta passe por ele: dentro da barra, no topo;
 * se a linha cruza ali, dentro, na base; se não cabe, acima da barra (e acima da linha, se ela estiver no caminho).
 * Devolve a distância até a base do gráfico, em px.
 */
export function lugarDoNumero(valor: number, meta: number | null, topo: number, cabeNaLargura: boolean): { dentro: boolean; base: number } {
  const alto = (ALTURA_GRAFICO * valor) / topo;
  const linha = meta !== null && meta > 0 ? (ALTURA_GRAFICO * meta) / topo : null;
  const cruza = (base: number) => linha !== null && linha > base - FOLGA && linha < base + NUMERO + FOLGA;
  if (cabeNaLargura && alto >= NUMERO + 2 * FOLGA) {
    for (const base of [alto - NUMERO - FOLGA, FOLGA]) if (!cruza(base)) return { dentro: true, base };
  }
  const acima = alto + FOLGA;
  return { dentro: false, base: linha !== null && cruza(acima) ? linha + FOLGA : acima };
}
