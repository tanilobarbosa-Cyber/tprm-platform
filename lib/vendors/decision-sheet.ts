/**
 * Ficha da decisão (fatia 2.3 do ROADMAP, migração 066).
 *
 * A ficha é lida só da foto gravada na decisão (`decision_sheet`). O cálculo de hoje aparece à parte,
 * como prévia, e nunca substitui a foto. Aqui ficam os tipos e os avisos que a tela mostra,
 * em funções puras para o teste unitário.
 */

export type SheetPerson = { name: string | null; role: string | null; frozen: boolean } | null;

export type DecisionSheet = {
  decision: {
    id: string;
    vendor_id: string;
    assessment_id: string;
    vendor_name: string;
    verdict: string;
    computed_verdict: string;
    is_exception: boolean;
    justification: string;
    status: string;
    final_score: number | null;
    grade: string | null;
    decided_at: string;
    valid_until: string | null;
    approved_at: string | null;
    approval_note: string | null;
    approved_role: string | null;
    exception_valid_until: string | null;
    validity_basis?: string | null;
    /** 099: por que pede assinatura; null em decisão anterior à regra. */
    approval_reasons?: string[] | null;
    rule_version: string | null;
    model_version: string | null;
    config_sha256: string | null;
    model_hash_ok: boolean | null;
  };
  decided_by: SheetPerson;
  approved_by: SheetPerson;
  model_now: { version: string | null; registered_sha256: string | null; current_sha256: string; matches: boolean };
  model_changed: boolean;
  snapshot: Record<string, unknown>;
  preview: { final_score: number | null; grade: string | null; computed_verdict: string | null; rule_version: string | null } | null;
};

export type SheetWarning = { tone: "warning" | "info"; text: string };

/** Avisos do topo da ficha, do mais grave ao informativo. */
export function sheetWarnings(s: DecisionSheet): SheetWarning[] {
  const w: SheetWarning[] = [];
  const d = s.decision;
  if (d.approval_reasons === null && !s.approved_by && d.verdict !== "vetado") {
    w.push({ tone: "info", text: "Decisão anterior à regra da segunda assinatura (30/12/2026): valeu só com a decisão do analista. A próxima decisão já segue a regra." });
  }
  if (!d.model_version) {
    w.push({ tone: "info", text: "Decisão anterior ao versionamento do modelo (migração 065): a foto não traz a versão nem o hash dos pesos usados." });
  } else if (d.model_hash_ok === false) {
    w.push({ tone: "warning", text: `Na hora da decisão, o modelo em uso não conferia com a versão ${d.model_version}: alguém tinha mexido nos pesos direto no banco.` });
  }
  if (s.model_changed) {
    const now = s.model_now.version;
    w.push({
      tone: "warning",
      text:
        now && now !== d.model_version
          ? `O modelo vigente mudou: a decisão usou ${d.model_version}, e hoje vale ${now}. A ficha mostra o modelo da decisão.`
          : `O modelo mudou depois desta decisão (pesos, faixas ou bloqueios). A ficha mostra o modelo da hora da decisão.`,
    });
  }
  if (s.preview && s.preview.computed_verdict && s.preview.computed_verdict !== d.computed_verdict) {
    w.push({ tone: "info", text: "Pelo cálculo de hoje, o veredito sugerido seria outro. Veja a prévia no fim da ficha; a decisão não muda sozinha." });
  }
  if (s.decided_by && !s.decided_by.frozen) {
    w.push({ tone: "info", text: "Nome de quem decidiu: decisão anterior à migração 066, então o nome mostrado é o de hoje, não o da data." });
  }
  return w;
}

/** Linha de quem: "Nome (Papel)" com a marca de nome atual quando não foi congelado. */
export function personLine(p: SheetPerson, roleLabel: Record<string, string>): string {
  if (!p) return "–";
  // UX-5, item 26: papel depois de "·", porque o nome sintético já traz "(fictício)" e ficavam dois parênteses.
  const role = p.role ? ` · ${roleLabel[p.role] ?? p.role}` : "";
  return `${p.name ?? "pessoa sem nome"}${role}${p.frozen ? "" : " · nome atual"}`;
}

/**
 * Peso que valeu de cada domínio na foto da decisão (etapa 4 cancelada em 22/12/2026).
 *
 * O cálculo (`scorecard_compute`) faz a média ponderada só dos domínios com nota: domínio sem resposta
 * com nota (N/A ou em branco) sai da conta e o peso dele se espalha, na mesma proporção, entre os
 * outros. Domínio sem pergunta para o tipo de solução nem entra na foto. Por isso o peso nominal sozinho
 * não explica a nota; a ficha mostra também a fatia real de cada domínio. Só lê a foto, nunca recalcula.
 */
export function effectiveWeights(domains: { domain: string; weight: number; score: number | null }[]): Record<string, number | null> {
  const counted = domains.filter((d) => d.score !== null && d.weight > 0);
  const total = counted.reduce((s, d) => s + d.weight, 0);
  return Object.fromEntries(
    domains.map((d) => [d.domain, total > 0 && d.score !== null && d.weight > 0 ? (100 * d.weight) / total : null]),
  );
}

/** vendor_decisions.validity_basis (101): o que acontece na data "Vale até". */
export const CAUSA_TEXTO = {
  ciclo: "próxima reavaliação",
  excecao: "fim da exceção",
  plano: "último prazo do plano",
  aceite: "primeiro aceite de risco a vencer",
} as const;
export type CausaValidade = keyof typeof CAUSA_TEXTO;

/** Decisão anterior à 101 não tem a causa gravada: compara as datas. */
export function fimDaValidade(d: { valid_until: string | null; exception_valid_until: string | null; validity_basis?: string | null }): string {
  if (d.validity_basis && d.validity_basis in CAUSA_TEXTO) return CAUSA_TEXTO[d.validity_basis as CausaValidade]; // 101
  return d.exception_valid_until && d.valid_until?.slice(0, 10) === d.exception_valid_until.slice(0, 10) ? "fim da exceção" : "próxima reavaliação";
}

type FotoVeto = {
  computed_verdict?: string;
  final_score?: number | null;
  blockers?: { code: string }[];
  domain_floors?: { domain: string; score: number; effect?: string }[];
  config?: { verdicts?: Record<string, { label: string; min?: number }> };
};

/** Por que o cálculo vetou, só com a foto e na ordem da régua do banco (056): bloqueio, piso de domínio, faixa. */
export function motivoDoVeto(s: FotoVeto, nota: number | null, dominio: Record<string, string>): string | null {
  if (s.computed_verdict !== "vetado") return null;
  if (s.blockers?.length) return `controle de bloqueio com falha ou não avaliado (${s.blockers.map((b) => b.code).join(", ")})`;
  const piso = s.domain_floors?.filter((f) => f.effect === "veta") ?? [];
  if (piso.length) return `domínio crítico com nota muito baixa (${piso.map((f) => `${dominio[f.domain] ?? f.domain}, ${f.score}`).join("; ")})`;
  const min = s.config?.verdicts?.condicional_a?.min;
  if (min == null || nota == null || nota >= min) return null;
  return `nota ${nota}, abaixo de ${min}, o mínimo para aprovar com condições`;
}
