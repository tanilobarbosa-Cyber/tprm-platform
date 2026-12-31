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
  assessment_complements: "Pedido de complemento",
  questionnaires: "Questionário",
  findings: "Achado",
  finding_risks: "Achado ligado a risco",
  finding_events: "Histórico do achado",
  finding_extension_requests: "Pedido de prorrogação de achado",
  vendor_tier_requests: "Pedido de queda de tier",
  vendor_veto_tasks: "Tarefa do fornecedor vetado",
  remediation_actions: "Ação do plano",
  action_disputes: "Contestação do fornecedor",
  action_proposals: "Proposta do dono do risco",
  risk_acceptances: "Aceite de risco",
  acceptance_approvals: "Assinatura de aceite",
  acceptance_opinions: "Parecer do CISO no aceite",
  risk_acceptance_letters: "Carta de aceite",
  risk_appetite: "Apetite de risco",
  controls: "Controle da biblioteca",
  control_mappings: "Mapeamento de controle",
  mandatory_controls: "Controle obrigatório",
  score_domains: "Domínio do scorecard",
  business_areas: "Área",
  profiles: "Pessoa e papel",
  email_preferences: "Avisos por e-mail da pessoa",
  saved_views: "Visão salva da pessoa",
  mfa_resets: "Liberação de app autenticador",
  processing_activities: "Operação do ROPA",
  processing_activity_vendors: "Fornecedor da operação",
  indicator_targets: "Meta de indicador",
  org_settings: "Configuração",
  external_scans: "Nota externa",
  risk_review_requests: "Pedido de queda do residual",
  trail_exports: "Exportação da trilha",
  scorecard_model_proposals: "Proposta de mudança do modelo",
  scorecard_models: "Versão do modelo do scorecard",
  scorecard_model_reviews: "Revisão do modelo do scorecard",
  score_grades: "Faixa de conceito",
  score_verdicts: "Veredito do modelo",
  score_blockers: "Bloqueio do modelo",
  decision_rule_reviews: "Revisão da regra de decisão",
  evidence_receipt_keys: "Chave do recibo de evidência",
  evidence_files: "Arquivo de evidência",
  risk_closure_files: "Arquivo de encerramento de risco",
  risk_closure_requests: "Pedido de encerramento de risco",
  risk_closure_approvals: "Assinatura de encerramento de risco",
  ripd_screenings: "Triagem de RIPD",
  vendor_action_links: "Link de ação do fornecedor",
  signup_allowlist: "Convite de acesso",
  visitor_invites: "Convite de visitante",
};

/**
 * Assunto (UX-12, página 36): grupos de tabelas que a pessoa entende. Tabela fora dos grupos só
 * aparece em "Tudo".
 */
export const TRAIL_SUBJECT: Record<string, { label: string; entities: string[] }> = {
  fornecedores: { label: "Fornecedores", entities: ["vendors", "vendor_tier_requests", "vendor_veto_tasks", "vendor_contacts", "vendor_requests", "external_scans", "vendor_action_links"] },
  avaliacoes: {
    label: "Avaliações e questionários",
    entities: ["assessments", "assessment_answers", "answer_reviews", "answer_evidence_files", "assessment_complements", "evidence_files", "questionnaires"],
  },
  achados: { label: "Achados e planos", entities: ["findings", "finding_risks", "finding_events", "finding_extension_requests", "remediation_actions", "action_proposals", "action_disputes"] },
  decisoes: { label: "Decisões", entities: ["vendor_decisions"] },
  riscos: {
    label: "Riscos e aceites",
    entities: [
      "vendor_risks",
      "risk_acceptances",
      "acceptance_approvals",
      "acceptance_opinions",
      "risk_acceptance_letters",
      "risk_appetite",
      "risk_review_requests",
      "risk_closure_files",
      "risk_closure_requests",
      "risk_closure_approvals",
    ],
  },
  privacidade: { label: "Privacidade (LGPD)", entities: ["processing_activities", "processing_activity_vendors", "ripd_screenings"] },
  governanca: {
    label: "Biblioteca e modelo do scorecard",
    entities: [
      "controls",
      "control_mappings",
      "mandatory_controls",
      "score_domains",
      "score_grades",
      "score_verdicts",
      "score_blockers",
      "scorecard_models",
      "scorecard_model_proposals",
      "scorecard_model_reviews",
      "decision_rule_reviews",
    ],
  },
  pessoas: {
    label: "Pessoas, acessos e configuração",
    entities: ["profiles", "business_areas", "org_settings", "indicator_targets", "signup_allowlist", "visitor_invites", "evidence_receipt_keys", "email_preferences", "saved_views", "mfa_resets"],
  },
  exportacoes: { label: "Exportações da trilha", entities: ["trail_exports"] },
};

/** Período da tela. Sem período escolhido, valem os últimos 7 dias (como no desenho). */
export const TRAIL_PERIOD: Record<string, string> = {
  "7": "Últimos 7 dias",
  "30": "Últimos 30 dias",
  "90": "Últimos 90 dias",
  tudo: "Tudo",
};

/** Linhas no CSV da trilha. Acima disso, a pessoa estreita os filtros. */
export const TRAIL_EXPORT_MAX = 5000;

export const TRAIL_ACTION: Record<string, string> = {
  INSERT: "Criação",
  UPDATE: "Alteração",
  DELETE: "Exclusão",
};

/** Campos que mudam sozinhos em toda gravação e não dizem nada a quem audita. */
const NOISE = new Set(["updated_at", "tier_score"]);

export type TrailFilters = {
  entity?: string;
  subject?: string; // chave de TRAIL_SUBJECT
  record?: string; // entity_id exato (o "Ver tudo" da ficha do risco)
  search?: string; // texto livre, só letras, números, espaço, ponto e hífen
  period?: string; // chave de TRAIL_PERIOD
  view?: number; // id da linha aberta no painel ao lado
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
  const subject = sp.assunto && Object.hasOwn(TRAIL_SUBJECT, sp.assunto) ? sp.assunto : undefined;
  const record = sp.registro && /^[0-9A-Za-z_.:-]{1,64}$/.test(sp.registro) ? sp.registro : undefined;
  const search = cleanSearch(sp.busca);
  const period = sp.periodo && Object.hasOwn(TRAIL_PERIOD, sp.periodo) ? sp.periodo : undefined;
  const v = Number(sp.ver);
  const view = sp.ver && /^\d{1,18}$/.test(sp.ver) && Number.isSafeInteger(v) ? v : undefined;
  const f: TrailFilters = { entity, action, actor, from, to, page };
  if (subject) f.subject = subject;
  if (record) f.record = record;
  if (search) f.search = search;
  if (period) f.period = period;
  if (view) f.view = view;
  return f;
}

/**
 * Texto da busca. Só letras, números, espaço, ponto e hífen, até 60 caracteres: vírgula, parêntese,
 * asterisco e aspas mudariam o filtro "or" da consulta, então saem antes de chegar ao banco.
 */
export function cleanSearch(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const t = raw.normalize("NFC").replace(/[^\p{L}\p{N} .-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return t.length >= 2 ? t : undefined;
}

/** Filtro "or" da busca: nome, título ou código do registro, antes ou depois, e o id do registro. */
export function searchOr(search: string): string {
  const v = `*${search}*`;
  return ["name", "title", "display_name", "code"]
    .flatMap((k) => [`after->>${k}.ilike.${v}`, `before->>${k}.ilike.${v}`])
    .concat(`entity_id.ilike.${v}`)
    .join(",");
}

/** Período que vale: datas escolhidas ganham do período; sem nada, os últimos 7 dias. */
export function trailPeriod(f: TrailFilters): string {
  if (f.from || f.to) return "datas";
  return f.period ?? "7";
}

/** Limites do período em UTC, a partir dos dias em Brasília (UTC-3, sem horário de verão). */
export function trailRange(f: TrailFilters, now: Date = new Date()): { gte?: string; lt?: string } {
  const p = trailPeriod(f);
  if (p !== "datas") {
    if (p === "tudo") return {};
    return { gte: new Date(now.getTime() - Number(p) * 86_400_000).toISOString() };
  }
  const gte = f.from ? `${f.from}T03:00:00.000Z` : undefined;
  let lt: string | undefined;
  if (f.to) {
    const d = new Date(`${f.to}T03:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    lt = d.toISOString();
  }
  return { gte, lt };
}

/** Monta a query string de uma página, mantendo os filtros (ver = linha aberta no painel). */
export function trailHref(f: TrailFilters, page: number, view?: number): string {
  const q = new URLSearchParams();
  if (f.entity) q.set("entidade", f.entity);
  if (f.subject) q.set("assunto", f.subject);
  if (f.record) q.set("registro", f.record);
  if (f.search) q.set("busca", f.search);
  if (f.period) q.set("periodo", f.period);
  if (f.action) q.set("acao", f.action);
  if (f.actor) q.set("quem", f.actor);
  if (f.from) q.set("de", f.from);
  if (f.to) q.set("ate", f.to);
  if (page > 1) q.set("pagina", String(page));
  if (view) q.set("ver", String(view));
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

// ---------------------------------------------------------------------------------------------------
// Frases (UX-12): quem fez o quê, em português, com o nome do registro no lugar do código.
// ---------------------------------------------------------------------------------------------------

/** Nome com artigo, para a frase ("Alterou o fornecedor"). */
const NOUN: Record<string, string> = {
  vendors: "o fornecedor",
  vendor_risks: "o risco",
  vendor_decisions: "a decisão",
  vendor_requests: "a solicitação de fornecedor",
  vendor_contacts: "o contato do portal",
  assessments: "a avaliação",
  assessment_answers: "a resposta do fornecedor",
  answer_reviews: "o parecer da resposta",
  answer_evidence_files: "o arquivo de evidência",
  assessment_complements: "o pedido de complemento",
  questionnaires: "o questionário",
  findings: "o achado",
  finding_risks: "a ligação do achado com o risco",
  finding_events: "o histórico do achado",
  finding_extension_requests: "o pedido de prorrogação do achado",
  vendor_tier_requests: "o pedido de queda de tier",
  vendor_veto_tasks: "a tarefa do fornecedor vetado",
  remediation_actions: "a ação do plano",
  action_disputes: "a contestação do fornecedor",
  action_proposals: "a proposta do dono do risco",
  risk_acceptances: "o aceite de risco",
  acceptance_approvals: "a assinatura do aceite",
  acceptance_opinions: "o parecer do CISO no aceite",
  risk_acceptance_letters: "a carta de aceite",
  risk_appetite: "o apetite de risco",
  risk_review_requests: "o pedido de queda do residual",
  controls: "o controle da biblioteca",
  control_mappings: "o mapeamento de controle",
  mandatory_controls: "o controle obrigatório",
  score_domains: "o domínio do scorecard",
  business_areas: "a área",
  profiles: "a pessoa",
  email_preferences: "os avisos por e-mail",
  saved_views: "a visão salva",
  mfa_resets: "a liberação de app autenticador",
  processing_activities: "a operação do ROPA",
  processing_activity_vendors: "o fornecedor da operação",
  indicator_targets: "a meta do indicador",
  org_settings: "a configuração",
  external_scans: "a nota externa",
  scorecard_model_proposals: "a proposta de mudança do modelo",
  scorecard_models: "a versão do modelo do scorecard",
  scorecard_model_reviews: "a revisão do modelo do scorecard",
  score_grades: "a faixa de conceito",
  score_verdicts: "o veredito do modelo",
  score_blockers: "o bloqueio do modelo",
  decision_rule_reviews: "a revisão da regra de decisão",
  evidence_receipt_keys: "a chave do recibo de evidência",
  evidence_files: "o arquivo de evidência",
  risk_closure_files: "o arquivo de encerramento de risco",
  risk_closure_requests: "o pedido de encerramento de risco",
  risk_closure_approvals: "a assinatura do encerramento de risco",
  ripd_screenings: "a triagem de RIPD",
  vendor_action_links: "o link de ação do fornecedor",
  signup_allowlist: "o convite de acesso",
  visitor_invites: "o convite de visitante",
};

/** Frases que o mercado escreve com verbo próprio (criação). */
const INSERT_PHRASE: Record<string, string> = {
  vendor_decisions: "Registrou a decisão",
  vendors: "Cadastrou o fornecedor",
  email_preferences: "Escolheu os avisos por e-mail",
  saved_views: "Salvou uma visão de lista",
  mfa_resets: "Liberou um app autenticador novo",
  risk_acceptances: "Pediu aceite de risco",
  acceptance_approvals: "Assinou o aceite",
  acceptance_opinions: "Deu o parecer do CISO no aceite",
  risk_review_requests: "Pediu a queda do residual",
  risk_closure_requests: "Pediu o encerramento do risco",
  risk_closure_approvals: "Decidiu o encerramento do risco",
  answer_reviews: "Deu parecer na resposta",
  answer_evidence_files: "Enviou arquivo de evidência",
  assessment_complements: "Pediu complemento ao fornecedor",
  findings: "Abriu o achado",
  finding_events: "Reabriu o achado ou decidiu a exceção dele",
  finding_extension_requests: "Pediu a prorrogação do achado",
  vendor_tier_requests: "Pediu a queda de tier",
  vendor_veto_tasks: "Abriu a tarefa do fornecedor vetado",
  vendor_risks: "Registrou o risco",
  scorecard_model_proposals: "Propôs mudança no modelo do scorecard",
  scorecard_model_reviews: "Revisou o modelo do scorecard",
  scorecard_models: "Publicou versão do modelo do scorecard",
};

/** Nome dos campos mais comuns, para o antes e depois. Campo fora da lista aparece em "dados técnicos". */
export const FIELD_LABEL: Record<string, string> = {
  status: "Situação",
  verdict: "Veredito",
  valid_until: "Validade",
  justification: "Justificativa",
  rationale: "Justificativa",
  reason: "Motivo",
  note: "Observação",
  name: "Nome",
  title: "Título",
  tier: "Tier",
  criticality: "Criticidade",
  data_classification: "Dados tratados",
  access_level: "Nível de acesso",
  likelihood: "Probabilidade",
  impact: "Impacto",
  residual_likelihood: "Probabilidade residual",
  residual_impact: "Impacto residual",
  target_likelihood: "Probabilidade alvo",
  target_impact: "Impacto alvo",
  response: "Resposta ao risco",
  due_date: "Prazo",
  due_at: "Prazo",
  owner_id: "Dono",
  severity: "Severidade",
  score: "Nota",
  grade: "Conceito",
  role: "Papel",
  display_name: "Nome",
  description: "Descrição",
  weight: "Peso",
  active: "Ativo",
  next_review_at: "Próxima revisão",
  closed_at: "Encerrado em",
  row_count: "Linhas exportadas",
};

/**
 * Papel gravado na trilha, em português. Cópia de ROLE_LABEL (lib/vendors/labels.ts), porque este
 * módulo roda em `npm test` sem os atalhos "@/"; o teste confere que as duas listas batem.
 */
export const TRAIL_ROLE: Record<string, string> = {
  admin: "Administrador",
  analyst: "Analista de risco",
  risk_owner: "Dono de risco",
  ciso: "CISO",
  committee: "Comitê / diretoria",
  dpo: "Encarregado (DPO)",
  visitante: "Visitante (só leitura)",
  auditor: "Auditor (só leitura)",
};

/** Papéis do próprio banco (gatilho, rotina, função sem pessoa da equipe). */
const DB_ROLES = new Set(["postgres", "supabase_admin", "service_role", "authenticated", "anon", "supabase_auth_admin"]);

/**
 * Quem fez, para a tela e o CSV. Pessoa da equipe pelo nome; contato do fornecedor pelo nome, com o
 * papel "Fornecedor"; sem pessoa, "Rotina automática". O papel técnico do banco nunca aparece.
 */
export function trailActor(
  r: { actor_id: string | null; actor_role: string | null },
  team: Map<string, string>,
  contacts: Map<string, string>,
): { nome: string; papel: string } {
  const papelDb = r.actor_role && DB_ROLES.has(r.actor_role);
  if (!r.actor_id) return { nome: "Rotina automática", papel: "Sistema" };
  if (team.has(r.actor_id)) {
    return { nome: team.get(r.actor_id)!, papel: r.actor_role ? (TRAIL_ROLE[r.actor_role] ?? (papelDb ? "Sistema" : r.actor_role)) : "Sem papel" };
  }
  if (contacts.has(r.actor_id)) return { nome: contacts.get(r.actor_id)!, papel: "Fornecedor" };
  return { nome: "Pessoa fora da equipe", papel: r.actor_role && !papelDb ? (TRAIL_ROLE[r.actor_role] ?? r.actor_role) : "Sem papel na equipe" };
}

/** Situações gravadas com sublinhado viram texto ("em_revisao" vira "em revisão"). */
const STATUS_WORD: Record<string, string> = {
  em_revisao: "em revisão",
  em_andamento: "em andamento",
  em_tratamento: "em tratamento",
  nao_iniciada: "não iniciada",
  condicional_a: "Condicional A",
  condicional_b: "Condicional B",
  aprovado: "Aprovado",
  vetado: "Vetado",
  inconclusivo: "Inconclusivo",
  substituida: "substituída",
  concluido: "concluído",
  concluida: "concluída",
  na_aceito: "N/A aceito",
  na_recusado: "N/A recusado",
  em_contratacao: "em contratação",
  em_offboarding: "em offboarding",
  nao_sei: "não sei",
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Valor em português para o antes e depois. Vazio vira "Vazio"; data vira dia/mês/ano em Brasília. */
export function readableValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "Vazio";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "string") {
    if (ISO_DAY.test(v)) return v.split("-").reverse().join("/");
    if (ISO_TS.test(v)) {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    }
    if (STATUS_WORD[v]) return STATUS_WORD[v];
    if (/^[a-z]+(_[a-z]+)+$/.test(v)) return v.replace(/_/g, " ");
    return trailValue(v);
  }
  return trailValue(v);
}

/** Campos com nome em português que mudaram (para o painel); os outros ficam em "dados técnicos". */
export function readableChanges(changes: TrailChange[]): { label: string; before: string; after: string }[] {
  const val = (field: string, v: unknown) =>
    field === "role" && typeof v === "string" && TRAIL_ROLE[v] ? TRAIL_ROLE[v] : readableValue(v);
  return changes
    .filter((c) => FIELD_LABEL[c.field])
    .map((c) => ({ label: FIELD_LABEL[c.field], before: val(c.field, c.before), after: val(c.field, c.after) }));
}

type TrailRowLike = {
  action: string;
  entity: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** O que a pessoa fez, numa frase curta ("Registrou a decisão", "Avaliação passou para concluída"). */
export function trailPhrase(r: TrailRowLike): string {
  const noun = NOUN[r.entity] ?? (TRAIL_ENTITY[r.entity] ? TRAIL_ENTITY[r.entity].toLowerCase() : "o registro");
  if (r.entity === "trail_exports") {
    const n = Number((r.after ?? {}).row_count);
    return Number.isFinite(n) ? `Exportou a trilha (${n} ${n === 1 ? "linha" : "linhas"})` : "Exportou a trilha";
  }
  if (r.entity === "evidence_receipt_keys") return "Trocou a chave do recibo de evidência";
  if (r.action === "INSERT") return INSERT_PHRASE[r.entity] ?? `Criou ${noun}`;
  if (r.action === "DELETE") return `Excluiu ${noun}`;
  const b = r.before ?? {};
  const a = r.after ?? {};
  if (a.status !== undefined && JSON.stringify(a.status) !== JSON.stringify(b.status)) {
    const sem = noun.replace(/^(o|a) /, "");
    return `${cap(sem)} passou para ${readableValue(a.status)}`;
  }
  return `Alterou ${noun}`;
}

/** Nome do registro, no lugar do código: nome, título ou código gravado; o fornecedor vem junto. */
export function trailRecord(r: TrailRowLike, vendorName?: string): string {
  const src = { ...(r.before ?? {}), ...(r.after ?? {}) } as Record<string, unknown>;
  const own = [src.name, src.title, src.display_name, src.code, src.version].find((x) => typeof x === "string" && x.trim() !== "") as
    | string
    | undefined;
  if (r.entity === "vendors") return own ?? "Fornecedor";
  const parts = [own, vendorName].filter(Boolean) as string[];
  return parts.length ? parts.join(" · ") : (TRAIL_ENTITY[r.entity] ?? r.entity);
}

/** Fornecedor do registro, quando a linha tem um (para buscar o nome). */
export function trailVendorId(r: TrailRowLike & { entity_id?: string | null }): string | undefined {
  if (r.entity === "vendors") return r.entity_id ?? undefined;
  const src = { ...(r.before ?? {}), ...(r.after ?? {}) } as Record<string, unknown>;
  return typeof src.vendor_id === "string" ? src.vendor_id : undefined;
}

/** Link para a ficha do registro, quando existe uma tela para ele. */
export function trailLink(r: TrailRowLike & { entity_id: string | null }): { href: string; label: string } | undefined {
  const id = r.entity_id;
  const vendor = trailVendorId(r);
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  switch (r.entity) {
    case "vendors":
      return r.action === "DELETE" ? undefined : { href: `/painel/fornecedores/${id}`, label: "Abrir a ficha do fornecedor" };
    case "vendor_decisions":
      return vendor ? { href: `/painel/fornecedores/${vendor}/decisoes/${id}`, label: "Abrir a ficha da decisão" } : undefined;
    case "vendor_risks":
      return r.action === "DELETE" ? undefined : { href: `/painel/riscos/${id}`, label: "Abrir a ficha do risco" };
    case "action_proposals": {
      const risco = (r.after ?? r.before)?.risk_id;
      return risco ? { href: `/painel/riscos/${risco}#propostas`, label: "Abrir a ficha do risco" } : undefined;
    }
    case "assessments":
      return { href: `/painel/avaliacoes/${id}`, label: "Abrir a avaliação" };
    case "findings":
    case "finding_events":
    case "finding_extension_requests":
    case "remediation_actions":
      return vendor ? { href: `/painel/fornecedores/${vendor}?aba=achados`, label: "Abrir os achados do fornecedor" } : undefined;
    default:
      return vendor ? { href: `/painel/fornecedores/${vendor}`, label: "Abrir a ficha do fornecedor" } : undefined;
  }
}

/** Uma linha do CSV com proteção contra fórmula (=, +, -, @ no começo viram texto). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
