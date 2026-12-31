/**
 * Achados e planos (UX-9, item 18; página 5 do desenho): todas as falhas abertas, sem abrir
 * fornecedor por fornecedor. Regras puras, testadas em tests/achados.test.mjs (por isso sem "@/").
 *
 * A tela não decide permissão: a RLS de findings e remediation_actions (escopo por fornecedor,
 * migração 040) decide o que aparece, e validar, devolver ou cobrar continuam na ficha do
 * fornecedor, onde o banco confere papel e segregação de funções de novo (009 e 016).
 */
/** Dias de calendário entre duas datas "AAAA-MM-DD" (b - a); igual ao de decisoes.ts, sem importar (os testes leem o .ts direto). */
function dias(a: string, b: string): number {
  return Math.round((Date.parse(b.slice(0, 10) + "T12:00:00Z") - Date.parse(a.slice(0, 10) + "T12:00:00Z")) / 86_400_000);
}

export type Severidade = "critico" | "alto" | "medio" | "baixo";

export type AchadoAberto = {
  id: string;
  vendor_id: string;
  vendor_name: string;
  title: string;
  severity: Severidade;
  status: "aberto" | "em_tratamento";
  due_date: string;
  owner_id: string | null;
  /** R6 (098): alto ou crítico sem risco aberto ligado e sem motivo escrito. */
  sem_risco?: boolean;
};

export type AcaoDoAchado = {
  id: string;
  finding_id: string | null;
  owner_party: "interno" | "fornecedor";
  owner_id: string | null;
  status: "aberta" | "em_andamento" | "aguardando_validacao" | "concluida" | "cancelada";
  due_date: string;
  submitted_by: string | null;
};

/** Com quem o achado está agora. */
export type ComQuem = "voce" | "analista" | "fornecedor" | "interno" | "sem_plano";
/** O botão de cada linha: o próximo passo de quem está vendo. */
export type Passo = "validar" | "cobrar" | "ver_plano" | "criar_plano";
export type Filtro = "todos" | "vencidos" | "para_validar" | "com_fornecedor" | "sem_risco" | "meus";

export type LinhaAchado = AchadoAberto & {
  comQuem: ComQuem;
  /** Nome da pessoa interna dona da ação, quando há. */
  dono: string | null;
  passo: Passo;
  /** Âncora na ficha do fornecedor para onde o botão leva. */
  ancora: string;
  vencido: boolean;
  paraValidar: boolean;
  comFornecedor: boolean;
  meu: boolean;
};

/** R6 (098): achado alto ou crítico tem risco aberto ligado ou motivo escrito para não ter. */
export function faltaRisco(f: { severity: Severidade; risk_waiver_reason: string | null; riscos: (string | null | undefined)[] }): boolean {
  if (f.severity !== "alto" && f.severity !== "critico") return false;
  return !f.risk_waiver_reason && !f.riscos.some((s) => !!s && s !== "encerrado");
}

export const SEV_RANK: Record<Severidade, number> = { critico: 4, alto: 3, medio: 2, baixo: 1 };

const ABERTA = new Set(["aberta", "em_andamento"]);

/** admin e analista: os papéis que o banco deixa validar, devolver e mexer no plano (is_staff()). */
export const ehEquipeTprm = (role: string | null | undefined) => role === "admin" || role === "analyst";

/**
 * Situação de um achado para quem está vendo. Ordem: evidência esperando validação, ação com o
 * fornecedor, ação interna, sem plano. Validar segue a segregação do banco (016): quem enviou a
 * evidência ou é dono da ação não valida.
 */
export function situacao(
  f: AchadoAberto,
  acoes: AcaoDoAchado[],
  ctx: { userId: string; role: string | null; nome?: (id: string | null) => string | null },
): LinhaAchado {
  const equipe = ehEquipeTprm(ctx.role);
  const minhas = acoes.filter((a) => a.finding_id === f.id);
  const aguardando = minhas.find((a) => a.status === "aguardando_validacao");
  const abertas = minhas.filter((a) => ABERTA.has(a.status));
  const doFornecedor = abertas.find((a) => a.owner_party === "fornecedor");
  const interna = abertas.find((a) => a.owner_party === "interno");

  let comQuem: ComQuem;
  let passo: Passo;
  let ancora: string;
  let dono: string | null = null;
  if (aguardando) {
    const podeValidar = equipe && aguardando.submitted_by !== ctx.userId && aguardando.owner_id !== ctx.userId;
    comQuem = podeValidar ? "voce" : "analista";
    passo = podeValidar ? "validar" : "ver_plano";
    ancora = `acao-${aguardando.id}`;
  } else if (doFornecedor) {
    comQuem = "fornecedor";
    passo = equipe ? "cobrar" : "ver_plano";
    ancora = equipe ? "plano" : `acao-${doFornecedor.id}`;
  } else if (interna) {
    comQuem = interna.owner_id === ctx.userId ? "voce" : "interno";
    dono = interna.owner_id === ctx.userId ? null : (ctx.nome?.(interna.owner_id) ?? null);
    passo = "ver_plano";
    ancora = `acao-${interna.id}`;
  } else {
    comQuem = "sem_plano";
    passo = equipe ? "criar_plano" : "ver_plano";
    // Item 129: a ação nasce dentro do achado; "#plano" levava ao fim da página, longe dele.
    ancora = `achado-${f.id}`;
  }

  const meu = f.owner_id === ctx.userId || minhas.some((a) => a.owner_id === ctx.userId && (ABERTA.has(a.status) || a.status === "aguardando_validacao")) || passo === "validar";
  return {
    ...f,
    comQuem,
    dono,
    passo,
    ancora,
    vencido: false,
    paraValidar: !!aguardando,
    comFornecedor: !aguardando && !!doFornecedor,
    meu,
  };
}

/** Monta as linhas, marca vencidos e ordena: vencidos primeiro, depois severidade, depois prazo. */
export function montar(
  achados: AchadoAberto[],
  acoes: AcaoDoAchado[],
  ctx: { userId: string; role: string | null; hoje: string; nome?: (id: string | null) => string | null },
): LinhaAchado[] {
  return achados
    .map((f) => ({ ...situacao(f, acoes, ctx), vencido: f.due_date < ctx.hoje }))
    .sort(
      (a, b) =>
        Number(b.vencido) - Number(a.vencido) ||
        SEV_RANK[b.severity] - SEV_RANK[a.severity] ||
        a.due_date.localeCompare(b.due_date) ||
        a.title.localeCompare(b.title, "pt-BR"),
    );
}

export function filtrar(linhas: LinhaAchado[], filtro: Filtro): LinhaAchado[] {
  switch (filtro) {
    case "vencidos":
      return linhas.filter((l) => l.vencido);
    case "para_validar":
      return linhas.filter((l) => l.paraValidar);
    case "com_fornecedor":
      return linhas.filter((l) => l.comFornecedor);
    case "sem_risco":
      return linhas.filter((l) => l.sem_risco);
    case "meus":
      return linhas.filter((l) => l.meu);
    default:
      return linhas;
  }
}

export const FILTROS: { id: Filtro; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "vencidos", label: "Vencidos" },
  { id: "para_validar", label: "Para validar" },
  { id: "com_fornecedor", label: "Com o fornecedor" },
  { id: "sem_risco", label: "Graves sem risco" },
  { id: "meus", label: "Meus" },
];

export const ehFiltro = (v: string | undefined): v is Filtro => FILTROS.some((f) => f.id === v);

export function contar(linhas: LinhaAchado[]) {
  return {
    abertos: linhas.length,
    vencidos: linhas.filter((l) => l.vencido).length,
    paraValidar: linhas.filter((l) => l.paraValidar).length,
    comFornecedor: linhas.filter((l) => l.comFornecedor).length,
    semRisco: linhas.filter((l) => l.sem_risco).length,
  };
}

export const PASSO_LABEL: Record<Passo, string> = {
  validar: "Validar",
  cobrar: "Cobrar",
  ver_plano: "Ver plano",
  criar_plano: "Criar plano",
};

export function comQuemTexto(l: Pick<LinhaAchado, "comQuem" | "dono">): string {
  switch (l.comQuem) {
    case "voce":
      return "Você";
    case "analista":
      return "Analista de risco";
    case "fornecedor":
      return "Fornecedor";
    case "interno":
      return l.dono ?? "Equipe interna";
    default:
      return "Sem plano";
  }
}

/** "Venceu há 3 dias", "Venceu ontem", "Vence hoje" ou null (a tela mostra a data). */
export function prazoCurto(due: string, hoje: string): string | null {
  const n = dias(hoje, due);
  if (n < -1) return `Venceu há ${(-n).toLocaleString("pt-BR")} dias`;
  if (n === -1) return "Venceu ontem";
  if (n === 0) return "Vence hoje";
  return null;
}

/**
 * CSV da lista (separador ";", BOM fica com a rota). O título do achado é texto livre: célula que
 * começa com = + - @ vira texto literal, para não virar fórmula no Excel (injeção de CSV).
 */
export function achadosCsv(linhas: LinhaAchado[], sev: Record<Severidade, string>, fmtDia: (d: string) => string): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["fornecedor", "achado", "severidade", "com_quem", "prazo", "vencido", "para_validar", "com_fornecedor", "proximo_passo", "grave_sem_risco"];
  const rows = linhas.map((l) =>
    [l.vendor_name, l.title, sev[l.severity], comQuemTexto(l), fmtDia(l.due_date), l.vencido ? "sim" : "não", l.paraValidar ? "sim" : "não", l.comFornecedor ? "sim" : "não", PASSO_LABEL[l.passo], l.sem_risco ? "sim" : "não"]
      .map(cell)
      .join(";"),
  );
  return [head.join(";"), ...rows].join("\r\n") + "\r\n";
}
