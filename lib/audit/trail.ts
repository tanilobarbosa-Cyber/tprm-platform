/**
 * Tela "Trilha de auditoria" (U19, migração 064): filtros e leitura das linhas de `audit_log`.
 *
 * Quem lê é o banco que decide (RLS: admin ou auditor, com MFA). Este módulo só monta os filtros a
 * partir da URL e descreve cada linha. Sem dependência do Next, para rodar em `npm test`.
 */

export const TRAIL_PAGE_SIZE = 50;

/** Nome das tabelas auditadas na tela. Tabela fora da lista aparece com o nome técnico. */
export const TRAIL_ENTITY: Record<string, string> = {
  vendors: "Fornecedor",
  vendor_risks: "Risco",
  vendor_decisions: "Decisão do fornecedor",
  vendor_requests: "Solicitação de fornecedor",
  vendor_contacts: "Contato do portal",
  assessments: "Avaliação",
  assessment_answers: "Resposta do fornecedor",
  answer_reviews: "Parecer da resposta",
  answer_evidence_files: "Arquivo de evidência",
  questionnaires: "Questionário",
  findings: "Achado",
  finding_risks: "Achado ligado a risco",
  remediation_actions: "Ação do plano",
  risk_acceptances: "Aceite de risco",
  acceptance_approvals: "Assinatura de aceite",
  risk_acceptance_letters: "Carta de aceite",
  risk_appetite: "Apetite de risco",
  controls: "Controle da biblioteca",
  control_mappings: "Mapeamento de controle",
  mandatory_controls: "Controle obrigatório",
  score_domains: "Domínio do scorecard",
  business_areas: "Área",
  profiles: "Pessoa e papel",
  processing_activities: "Operação do ROPA",
  processing_activity_vendors: "Fornecedor da operação",
  indicator_targets: "Meta de indicador",
  org_settings: "Configuração",
  external_scans: "Rating externo",
};

export const TRAIL_ACTION: Record<string, string> = {
  INSERT: "Criação",
  UPDATE: "Alteração",
  DELETE: "Exclusão",
};

/** Campos que mudam sozinhos em toda gravação e não dizem nada a quem audita. */
const NOISE = new Set(["updated_at", "tier_score"]);

export type TrailFilters = {
  entity?: string;
  action?: "INSERT" | "UPDATE" | "DELETE";
  actor?: string;
  from?: string; // AAAA-MM-DD, início do dia em Brasília
  to?: string; // AAAA-MM-DD, fim do dia em Brasília
  page: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Lê os filtros da URL. Valor fora do formato é ignorado (nunca vai para a consulta). */
export function parseTrailFilters(sp: Record<string, string | undefined>): TrailFilters {
  const entity = sp.entidade && /^[a-z_]{1,60}$/.test(sp.entidade) ? sp.entidade : undefined;
  const action = sp.acao && sp.acao in TRAIL_ACTION ? (sp.acao as TrailFilters["action"]) : undefined;
  const actor = sp.quem && UUID.test(sp.quem) ? sp.quem.toLowerCase() : undefined;
  const from = sp.de && DAY.test(sp.de) ? sp.de : undefined;
  const to = sp.ate && DAY.test(sp.ate) ? sp.ate : undefined;
  const n = Number(sp.pagina);
  const page = Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
  return { entity, action, actor, from, to, page };
}

/** Limites do período em UTC, a partir dos dias em Brasília (UTC-3, sem horário de verão). */
export function trailRange(f: TrailFilters): { gte?: string; lt?: string } {
  const gte = f.from ? `${f.from}T03:00:00.000Z` : undefined;
  let lt: string | undefined;
  if (f.to) {
    const d = new Date(`${f.to}T03:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    lt = d.toISOString();
  }
  return { gte, lt };
}

/** Monta a query string de uma página, mantendo os filtros. */
export function trailHref(f: TrailFilters, page: number): string {
  const q = new URLSearchParams();
  if (f.entity) q.set("entidade", f.entity);
  if (f.action) q.set("acao", f.action);
  if (f.actor) q.set("quem", f.actor);
  if (f.from) q.set("de", f.from);
  if (f.to) q.set("ate", f.to);
  if (page > 1) q.set("pagina", String(page));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export type TrailChange = { field: string; before: unknown; after: unknown };

/** Campos que mudaram numa alteração (ou todos os preenchidos, numa criação ou exclusão). */
export function trailChanges(
  action: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): TrailChange[] {
  const b = before ?? {};
  const a = after ?? {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => !NOISE.has(k)).sort();
  if (action === "UPDATE") {
    return keys
      .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
      .map((k) => ({ field: k, before: b[k] ?? null, after: a[k] ?? null }));
  }
  const src = action === "DELETE" ? b : a;
  return keys
    .filter((k) => src[k] !== null && src[k] !== undefined && src[k] !== "")
    .map((k) => ({ field: k, before: action === "DELETE" ? src[k] : null, after: action === "DELETE" ? null : src[k] }));
}

/** Valor curto para a tabela (texto longo e objeto viram resumo). */
export function trailValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 120 ? `${s.slice(0, 117)}...` : s;
}
