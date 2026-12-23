/**
 * Biblioteca de controles (UX-13, item 25, páginas 32 e 33 do desenho).
 *
 * Funções puras da lista de controles: filtros vindos da URL, filtro, página e o texto
 * "Normas ligadas". Sem imports com "@/" para rodar no `node --test`.
 */

export const LIB_ABAS = ["controles", "obrigatorios", "prazos", "setor"] as const;
export type LibAba = (typeof LIB_ABAS)[number];

export const LIB_POR_PAGINA = 20;

/** Situação do controle. Padrão "ativo", como no desenho. */
export const LIB_SITUACAO = { ativo: "Ativo", inativo: "Inativo", todos: "Todos" } as const;
export type LibSituacao = keyof typeof LIB_SITUACAO;

/** Nome curto de cada norma para a coluna "Normas ligadas" (o nome completo fica na ficha do controle). */
export const NORMA_CURTA: Record<string, string> = {
  ISO27001: "ISO 27001",
  NISTCSF: "NIST CSF",
  CIS: "CIS",
  LGPD: "LGPD",
  CMN4893: "CMN 4.893",
  SOC2: "SOC 2",
  NISTAIRMF: "NIST AI RMF",
  ISO27701: "ISO 27701",
  ISO27036: "ISO 27036",
  ISO42001: "ISO 42001",
  CSACCM: "CSA CCM",
  NIST800161: "NIST 800-161",
  BCB85: "BCB 85",
  PCIDSS: "PCI DSS",
  ANEEL964: "ANEEL 964",
  ONSCIBER: "ONS",
  SUSEP638: "SUSEP 638",
  ANATEL740: "ANATEL 740",
  CFM1821: "CFM 1.821",
  HIPAA: "HIPAA",
  NISTPF: "NIST PF",
};

export const normaCurta = (code: string) => NORMA_CURTA[code] ?? code;

/** Ordem de exibição das normas: as gerais primeiro (ISO 27001, NIST CSF, CIS, LGPD), depois as de setor. */
export function ordenarNormas(codes: readonly string[]): string[] {
  const ordem = Object.keys(NORMA_CURTA);
  const pos = (c: string) => (ordem.includes(c) ? ordem.indexOf(c) : ordem.length);
  return [...codes].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b));
}

export type LibFiltro = { aba: LibAba; q: string; assunto: string; norma: string; situacao: LibSituacao; pagina: number };

/** Lê os filtros da URL. Valores desconhecidos viram o padrão, para a URL não mudar a consulta. */
export function libFiltro(
  sp: Record<string, string | undefined>,
  assuntos: readonly string[],
  normas: readonly string[],
): LibFiltro {
  const aba = (LIB_ABAS as readonly string[]).includes(sp.aba ?? "") ? (sp.aba as LibAba) : "controles";
  const q = (sp.q ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const assunto = assuntos.includes(sp.assunto ?? "") ? (sp.assunto as string) : "";
  // `fw` é o nome antigo do filtro (link do cartão da norma, antes da UX-13): continua funcionando.
  const n = sp.norma ?? sp.fw ?? "";
  const norma = normas.includes(n) ? n : "";
  const situacao = (sp.situacao ?? "") in LIB_SITUACAO ? (sp.situacao as LibSituacao) : "ativo";
  const p = Number.parseInt(sp.pagina ?? "1", 10);
  return { aba, q, assunto, norma, situacao, pagina: Number.isFinite(p) && p > 0 ? Math.min(p, 1000) : 1 };
}

export type LibControle = {
  id: string;
  code: string;
  domain: string;
  title: string;
  question: string;
  weight: number;
  active: boolean;
  /** Códigos das normas ligadas (ex.: ISO27001), já sem repetição. */
  normas: string[];
};

/** Filtra pela busca (código, título ou pergunta, sem diferenciar acento nem maiúscula), assunto, norma e situação. */
export function libFiltrar(lista: LibControle[], f: LibFiltro): LibControle[] {
  const sem = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = sem(f.q);
  return lista.filter(
    (c) =>
      (!q || sem(`${c.code} ${c.title} ${c.question}`).includes(q)) &&
      (!f.assunto || c.domain === f.assunto) &&
      (!f.norma || c.normas.includes(f.norma)) &&
      (f.situacao === "todos" || (f.situacao === "ativo") === c.active),
  );
}

/** Uma página por vez (desenho: "sem rolagem sem fim"). Página além do fim cai na última. */
export function libPagina<T>(lista: T[], pagina: number, porPagina = LIB_POR_PAGINA) {
  const total = lista.length;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const atual = Math.min(Math.max(1, pagina), paginas);
  const ini = (atual - 1) * porPagina;
  const itens = lista.slice(ini, ini + porPagina);
  return { itens, total, paginas, atual, de: total ? ini + 1 : 0, ate: ini + itens.length };
}

/** "ISO 27001, NIST CSF, CIS" na ordem da lista de normas; mais de `max` vira "e mais N". */
export function libNormasLigadas(normas: string[], ordem: readonly string[], max = 3): string {
  if (!normas.length) return "Nenhuma";
  const pos = (c: string) => {
    const i = ordem.indexOf(c);
    return i < 0 ? ordem.length : i;
  };
  const ord = [...normas].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b)).map(normaCurta);
  return ord.length > max ? `${ord.slice(0, max).join(", ")} e mais ${ord.length - max}` : ord.join(", ");
}

/** Link da lista mantendo os filtros. Só grava o que difere do padrão. */
export function libHref(f: Partial<LibFiltro>, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (f.aba && f.aba !== "controles") p.set("aba", f.aba);
  if (f.q) p.set("q", f.q);
  if (f.assunto) p.set("assunto", f.assunto);
  if (f.norma) p.set("norma", f.norma);
  if (f.situacao && f.situacao !== "ativo") p.set("situacao", f.situacao);
  if (f.pagina && f.pagina > 1) p.set("pagina", String(f.pagina));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return `/painel/biblioteca${s ? `?${s}` : ""}`;
}

/** Texto de "Se não cumprir" (efeito do obrigatório, migração 031) em palavras simples, como na página 33. */
export const EFEITO_SIMPLES: Record<string, string> = {
  eliminatorio: "Não pode ser aprovado",
  exige_aceite: "Pede aceite de risco",
};

/** "Vale para" do obrigatório: "Todos" quando não há filtro, senão "SaaS, Tier 1 e 2, com dado pessoal". */
export function valePara(
  m: { solution_types: string[] | null; tiers: number[] | null; personal_data_only: boolean; integration_only: boolean },
  tipos: Record<string, string>,
): string {
  const partes: string[] = [];
  if (m.solution_types?.length) partes.push(m.solution_types.map((s) => tipos[s] ?? s).join(", "));
  if (m.tiers?.length) {
    const t = [...m.tiers].sort();
    partes.push(`Tier ${t.length > 1 ? `${t.slice(0, -1).join(", ")} e ${t[t.length - 1]}` : t[0]}`);
  }
  if (m.personal_data_only) partes.push("com dado pessoal");
  if (m.integration_only) partes.push("com integração entre sistemas");
  return partes.length ? partes.join(", ") : "Todos";
}

/** Situação do obrigatório em palavras simples. Proposta pendente diz quem decide. */
export const SITUACAO_OBRIGATORIO: Record<string, string> = {
  proposto: "Espera o CISO ou o comitê",
  aprovado: "Em vigor",
  recusado: "Recusado",
  inativo: "Retirado",
};
