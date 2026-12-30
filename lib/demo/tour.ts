/**
 * Tour do visitante, 2ª versão (desenho aprovado por Tanilo em 24/12/2026).
 *
 * Um caso só, com dados sintéticos: a Épsilon Analytics. O visitante dá um palpite na Início ("Você
 * aprovaria?"), segue o caso por seis paradas (Terceiros, Privacidade, Riscos e Indicadores) e no fim
 * compara o palpite com o cálculo e com a decisão do comitê.
 *
 * Segurança: o tour só lê. O palpite e o passo ficam no localStorage do navegador, nunca no banco,
 * então o visitante continua sem nenhum caminho de escrita. Os textos contam a história das cargas
 * sintéticas demo_ciclo_completo.sql e demo_ropa.sql; nota e decisão saem do banco, pela RLS.
 */

export const TOUR_STORAGE_KEY = "tprm.demoTour.v2";
/** Evento do navegador que a Início dispara para começar o tour (o tour mora no topo da tela). */
export const TOUR_EVENTO = "centerline:tour";
export const TOUR_VENDOR = "Épsilon Analytics Ltda";

export const TOUR_MODULOS = ["Terceiros", "Privacidade", "Riscos", "Indicadores"] as const;
export type TourModulo = (typeof TOUR_MODULOS)[number];

export type Palpite = "aprovaria" | "nao_aprovaria";
export const isPalpite = (v: unknown): v is Palpite => v === "aprovaria" || v === "nao_aprovaria";

export type TourCaso = {
  vendorId: string;
  assessmentId: string | null;
  decisionId: string | null;
  riskId: string | null;
  ropaId: string | null;
  nota: number | null;
  vetado: boolean;
  /** O analista marcou alguma prova como "contradiz": só assim a parada 2 conta essa história. */
  contradiz: boolean;
  /** Duração da exceção aprovada pelo comitê, em meses; null quando não houve exceção. */
  mesesExcecao: number | null;
};

export type TourStep = {
  id: string;
  modulo: TourModulo;
  /** Pathname where the step is shown (no query or hash). */
  path: string;
  /** CSS selector of the element to highlight, if present on the page. */
  target: string;
  title: string;
  body: string;
};

export type TourState = { status: "active" | "done"; step: number; palpite?: Palpite };

type Um<T> = T | T[] | null;
type Decisao = {
  id: string;
  assessment_id: string | null;
  status: string;
  computed_verdict: string | null;
  final_score: number | null;
  is_exception: boolean | null;
  decided_at: string;
  exception_valid_until: string | null;
  assessments?: Um<{ answer_reviews: { verdict: string }[] | null }>;
};
export type LinhaCaso = {
  id: string;
  vendor_decisions: Decisao[] | null;
  vendor_risks: { id: string; status: string; residual_score: number | null }[] | null;
  processing_activity_vendors: { activity_id: string; ended_at: string | null }[] | null;
};

const meses = (de: string, ate: string) => Math.max(1, Math.round((Date.parse(ate) - Date.parse(de)) / (30.44 * 86_400_000)));

/** Escolhe, no que a RLS deixou ler, a decisão vigente, o risco aceito mais alto e a operação da ROPA. */
export function montarCaso(v: LinhaCaso | null | undefined): TourCaso | null {
  if (!v) return null;
  const d = (v.vendor_decisions ?? []).filter((x) => x.status === "vigente").sort((a, b) => Date.parse(b.decided_at) - Date.parse(a.decided_at))[0];
  const a = Array.isArray(d?.assessments) ? d.assessments[0] : d?.assessments;
  const r = (v.vendor_risks ?? []).filter((x) => x.status === "aceito").sort((a, b) => (b.residual_score ?? 0) - (a.residual_score ?? 0))[0];
  const p = (v.processing_activity_vendors ?? []).find((x) => !x.ended_at);
  return {
    vendorId: v.id,
    assessmentId: d?.assessment_id ?? null,
    decisionId: d?.id ?? null,
    riskId: r?.id ?? null,
    ropaId: p?.activity_id ?? null,
    nota: d?.final_score ?? null,
    vetado: d?.computed_verdict === "vetado",
    contradiz: (a?.answer_reviews ?? []).some((x) => x.verdict === "contradiz"),
    mesesExcecao: d?.is_exception && d.exception_valid_until ? meses(d.decided_at, d.exception_valid_until) : null,
  };
}

const mesesTexto = (n: number) => `${n} ${n === 1 ? "mês" : "meses"}`;

/** As seis paradas. Sem o registro da demo, a parada abre a lista do módulo, que existe sempre. */
export function buildTourSteps(c: TourCaso | null): TourStep[] {
  const ficha = c ? `/painel/fornecedores/${c.vendorId}` : null;
  const excecao = !!c && c.vetado && c.mesesExcecao !== null;
  return [
    {
      id: "fornecedor",
      modulo: "Terceiros",
      path: ficha ?? "/painel/fornecedores",
      target: '[data-tour="fornecedor"]',
      title: "Quem é o fornecedor",
      body: "A Épsilon analisa dados de clientes. É crítica e tem um dono: alguém da empresa que responde por ela.",
    },
    {
      id: "prova",
      modulo: "Terceiros",
      path: c?.assessmentId ? `/painel/avaliacoes/${c.assessmentId}` : "/painel/avaliacoes",
      target: '[data-tour="contradiz"]',
      title: c?.contradiz ? "Ela disse sim. A prova diz não." : "Cada resposta pede uma prova",
      body: c?.contradiz
        ? "A Épsilon respondeu que usa conexão segura. O relatório que ela mesma enviou mostra versões antigas ligadas. O analista marcou: contradiz."
        : "O fornecedor responde e envia o documento. O analista lê e diz se ele comprova, se é insuficiente ou se contradiz a resposta.",
    },
    {
      id: "decisao",
      modulo: "Terceiros",
      path: ficha && c?.decisionId ? `${ficha}/decisoes/${c.decisionId}` : "/painel/decisoes",
      target: '[data-tour="decisao"]',
      title: excecao ? "O cálculo vetou. O comitê decidiu." : "A decisão fica registrada",
      body: excecao
        ? `Nota ${c.nota ?? "baixa"} de 100, vetada. Trocar de fornecedor leva tempo, então o comitê abriu uma exceção de ${mesesTexto(c.mesesExcecao!)}, com plano de correção.`
        : "Quem decidiu, quando, por quê e com base em qual nota. Tudo fica congelado na ficha da decisão.",
    },
    {
      id: "privacidade",
      modulo: "Privacidade",
      path: c?.ropaId ? `/painel/privacidade/ropa/${c.ropaId}` : "/painel/privacidade/ropa",
      target: "#fornecedores",
      title: "Quais dados pessoais estão em jogo",
      body: c?.ropaId
        ? "O mesmo fornecedor aparece no registro da LGPD: que dados recebe, para quê e com qual base legal."
        : "O registro da LGPD mostra que dados a empresa usa, para quê, com qual base legal e com quais fornecedores.",
    },
    {
      id: "risco",
      modulo: "Riscos",
      path: c?.riskId ? `/painel/riscos/${c.riskId}` : "/painel/riscos",
      target: '[data-tour="matriz"]',
      title: "O risco continua no mapa",
      body: "Aceitar não apaga o risco. Ele tem limite, prazo e carta assinada, e volta para revisão quando o prazo acaba.",
    },
    {
      id: "indicadores",
      modulo: "Indicadores",
      path: "/painel/indicadores",
      target: '[data-tour="indicadores"]',
      title: "Tudo vira um número para a diretoria",
      body: "Quantos riscos passam do limite, de onde vêm e o que fazer primeiro. O risco aceito da Épsilon sai desta conta enquanto o aceite vale.",
    },
  ];
}

/** O fim compara o palpite com o cálculo e o comitê. Sem palpite ou sem decisão, mostra só o que existe. */
export function resultado(c: TourCaso | null, palpite: Palpite | undefined): { titulo: string; linhas: { rotulo: string; valor: string }[] } {
  const linhas: { rotulo: string; valor: string }[] = [];
  if (palpite) linhas.push({ rotulo: "Seu palpite", valor: palpite === "aprovaria" ? "Aprovaria" : "Não aprovaria" });
  if (!c?.decisionId) return { titulo: "Você viu o caso inteiro", linhas };
  const nota = c.nota === null ? "" : `, nota ${c.nota}`;
  linhas.push({ rotulo: "O cálculo", valor: `${c.vetado ? "Vetado" : "Não vetado"}${nota}` });
  if (c.mesesExcecao !== null) linhas.push({ rotulo: "O comitê", valor: `Exceção de ${mesesTexto(c.mesesExcecao)}` });
  const concorda = palpite && (palpite === "nao_aprovaria") === c.vetado;
  return { titulo: !palpite ? "Você viu o caso inteiro" : concorda ? "O cálculo concordou com você" : "O cálculo discordou de você", linhas };
}

/** Reads the saved state, tolerating anything malformed (treated as "never seen"). */
export function parseTourState(raw: string | null, total: number): TourState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<TourState>;
    const palpite = isPalpite(v.palpite) ? { palpite: v.palpite } : {};
    if (v.status === "done") return { status: "done", step: 0, ...palpite };
    if (v.status === "active" && Number.isInteger(v.step) && (v.step as number) >= 0 && (v.step as number) < total) {
      return { status: "active", step: v.step as number, ...palpite };
    }
  } catch {
    /* ignore */
  }
  return null;
}
