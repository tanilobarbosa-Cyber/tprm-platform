/**
 * Tour guiado da demo (proposta aprovada por Tanilo em 16/12/2026).
 *
 * Cinco passos que seguem uma história com dados sintéticos: a Visão geral, um fornecedor crítico
 * (Xi Data Center), o risco dele no registro, um risco encerrado com evidência num fornecedor em
 * offboarding (Teta Segurança) e os Indicadores.
 *
 * Segurança: o tour só lê. "Já vi" fica no localStorage do navegador, nunca no banco, então o
 * visitante continua sem nenhum caminho de escrita. Os nomes abaixo são do seed sintético
 * (supabase/seed/demo_seed.sql e demo_historia.sql).
 */

export const TOUR_STORAGE_KEY = "tprm.demoTour.v1";
export const TOUR_XI_VENDOR = "Xi Data Center S.A.";
export const TOUR_OFFBOARDING_VENDOR = "Teta Segurança Ltda";

export type TourStep = {
  id: string;
  /** Pathname where the step is shown (no query or hash). */
  path: string;
  /** Where "Próximo" from the previous step goes. */
  href: string;
  /** CSS selector of the element to highlight, if present on the page. */
  target?: string;
  title: string;
  body: string;
};

export type TourState = { status: "active" | "done"; step: number };

export function buildTourSteps(ids: { xi: string | null; offboarding: string | null }): TourStep[] {
  const vendor = (id: string | null, hash: string) =>
    id ? { path: `/painel/fornecedores/${id}`, href: `/painel/fornecedores/${id}${hash}` } : { path: "/painel/fornecedores", href: "/painel/fornecedores" };
  const xi = vendor(ids.xi, "");
  const off = vendor(ids.offboarding, "#riscos");
  const missing = " (Dado de demonstração não encontrado: siga pela lista de fornecedores.)";
  return [
    {
      id: "visao-geral",
      path: "/painel",
      href: "/painel",
      target: '[data-tour="modulos"]',
      title: "Riscos no centro, TPRM e Privacidade como origens",
      body:
        "A empresa é fictícia e todos os dados são sintéticos. Este quadro mostra os três módulos: Terceiros e Privacidade (LGPD) alimentam o registro de riscos, que é o núcleo. Nas próximas telas você segue um fornecedor crítico até o risco encerrado com evidência.",
    },
    {
      id: "fornecedor-critico",
      ...xi,
      target: '[data-tour="dono-negocio"]',
      title: "Um fornecedor crítico e quem responde por ele",
      body:
        "O Xi Data Center é Tier 1 e crítico: hospeda a folha de pagamento, com dado pessoal sensível e acesso lógico. O tier é calculado pelo banco, não pelo navegador, e todo fornecedor crítico tem um dono do negócio." +
        (ids.xi ? "" : missing),
    },
    {
      id: "registro-riscos",
      path: "/painel/riscos",
      href: "/painel/riscos",
      target: '[data-tour="registro"]',
      title: "Todo risco tem dono, plano e prazo",
      body:
        "O registro reúne riscos de fornecedores e de privacidade. O risco do Xi (restauração do backup da folha sem teste) está em tratamento, com dono e prazo pelo SLA. Acima do apetite, o risco aparece destacado.",
    },
    {
      id: "risco-encerrado",
      ...off,
      target: "#riscos",
      title: "Encerrar exige motivo e evidência",
      body:
        "A Teta Segurança está em offboarding. Um risco só é encerrado com justificativa e, nessa fase, com evidência, como o certificado de destruição dos dados (PDF fictício). Quem e quando ficam no risco e na trilha de auditoria, que ninguém altera." +
        (ids.offboarding ? "" : missing),
    },
    {
      id: "indicadores",
      path: "/painel/indicadores",
      href: "/painel/indicadores",
      target: '[data-tour="indicadores"]',
      title: "O programa medido",
      body:
        "Os riscos acima do apetite ficam no centro; embaixo, quanto vem de Privacidade e de Terceiros. São 31 indicadores com meta e faixa, no formato da ISO/IEC 27004 e da NIST SP 800-55. Fim do tour: para rever, use \"Rever o tour\" no topo da página.",
    },
  ];
}

/** Reads the saved state, tolerating anything malformed (treated as "never seen"). */
export function parseTourState(raw: string | null, total: number): TourState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<TourState>;
    if (v.status === "done") return { status: "done", step: 0 };
    if (v.status === "active" && Number.isInteger(v.step) && (v.step as number) >= 0 && (v.step as number) < total) {
      return { status: "active", step: v.step as number };
    }
  } catch {
    /* ignore */
  }
  return null;
}
