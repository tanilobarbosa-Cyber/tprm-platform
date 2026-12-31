/**
 * Busca as tarefas da Início (UX-6). Tudo com a sessão da pessoa: o RLS do banco decide o que
 * ela enxerga, e as regras de papel abaixo só espelham o que o banco aceitaria (docs/rbac.md).
 * Nenhuma escrita aqui: a tela só lê e leva ao lugar onde a ação acontece.
 *
 * Fonte de cada tarefa (o botão leva à tela que já faz a ação):
 * - Validar correção: remediation_actions em aguardando_validacao, nunca de quem enviou ou é dono (SoD).
 * - Revisar respostas: assessments respondido ou em_revisao (admin e analista).
 * - Registrar decisão: última avaliação concluída do fornecedor sem decisão (analista, como decide_vendor).
 * - Reavaliar fornecedor: vendors.next_review_at vencido ou nos próximos 30 dias (admin e analista).
 * - Avaliar solicitação: vendor_requests enviada por outra pessoa (só analista, 102).
 * - Triagem de RIPD: rascunho de quem preencheu; o Encarregado vê todos para dar o parecer, menos os que devolveu
 *   (104). Operação viva sem nenhuma triagem também entra, como na lista de Triagens (item 27).
 * - Achado, ação do plano e risco: onde a pessoa é a dona (owner_id / risk_owner_id).
 * - Assinar aceite: my_pending_approvals (o banco já aplica papel, dono e SoD).
 * - Fornecedor vetado: vendor_veto_tasks aberta, para o dono de negócio (101, R14).
 * - Quedas de risco, exceções, apetite e modelo: pedidos pendentes de outra pessoa (CISO e comitê).
 */
import { esperaParecer, recusaParada } from "@/lib/riscos/aceites";
import { soComite } from "@/lib/vendors/decisoes";
import type { createClient } from "@/lib/supabase/server";
import { RISK_CATEGORIES } from "@/lib/vendors/labels";

/** Quem assina, no meio da frase ("Com o CISO, desde ontem"). Níveis de risk_acceptances.required_levels. */
const COM_QUEM: Record<string, string> = { owner: "o dono do risco", ciso: "o CISO", committee: "o comitê" };
import { canSeeRipd, canFillRipd } from "@/lib/privacy/ripd";
import { esperaResposta } from "@/lib/privacy/ripd-lista";
import { canEditRopa, canSeeRopa } from "@/lib/privacy/ropa";
import { situacaoTriagem, transferenciaPendente } from "@/lib/privacy/ropa-lista";
import { TOUR_VENDOR } from "@/lib/demo/tour";
import { casoInicio, type CasoInicio, type LinhaCasoInicio, type NumerosVisitante } from "@/lib/inicio/visitante";
import { plural } from "@/lib/plural";
import { isReadOnlyRole } from "@/lib/rbac";
import { faltaRisco, type Severidade } from "@/lib/vendors/achados";
import { dia as diaBR } from "@/lib/datas";
import { desde, diasEntre, type Aguardando, type Tarefa } from "@/lib/inicio/tarefas";

type Db = Awaited<ReturnType<typeof createClient>>;

export type SituacaoModulo = { modulo: "vendors" | "privacy" | "risk"; titulo: string; texto: string; href: string };

export type Inicio = { tarefas: Tarefa[]; aguardando: Aguardando[]; situacao: SituacaoModulo[] };

const nomeDe = (v: unknown): string => {
  const one = Array.isArray(v) ? v[0] : v;
  return (one as { name?: string } | null)?.name ?? "Fornecedor";
};
const tituloDe = (v: unknown): { title: string; vendor_id: string | null } => {
  const one = Array.isArray(v) ? v[0] : v;
  const r = one as { title?: string; vendor_id?: string | null } | null;
  return { title: r?.title ?? "Risco", vendor_id: r?.vendor_id ?? null };
};
const dia = (ts: string) => ts.slice(0, 10);
/** Data de calendário (aaaa-mm-dd) como dd/mm/aaaa, sem fuso. */
const brData = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Soma 30 dias a uma data do calendário. */
function mais30(hoje: string): string {
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 30);
  return d.toISOString().slice(0, 10);
}

export async function carregarInicio(supabase: Db, userId: string, role: string | null, hoje: string): Promise<Inicio> {
  // Visitante e auditor só leem (027, 064): sem tarefas, só a situação dos módulos.
  if (isReadOnlyRole(role)) return { tarefas: [], aguardando: [], situacao: await carregarSituacao(supabase, role) };
  const staff = role === "admin" || role === "analyst";
  const approver = role === "ciso" || role === "committee";
  const none = Promise.resolve({ data: [] as unknown[] });

  const [
    acoes,
    revisoes,
    concluidas,
    reavaliar,
    solicitacoes,
    ripd,
    semTriagem,
    achados,
    acoesMinhas,
    riscos,
    aceites,
    quedas,
    excecoes,
    apetite,
    modelo,
    meusAceites,
    minhasQuedas,
    meuApetite,
    meuModelo,
    minhasExcecoes,
    comFornecedor,
    encerramentos,
    meusEncerramentos,
    prorrogacoes,
    minhasProrrogacoes,
    quedasDeTier,
    minhasQuedasDeTier,
    graves,
    vetos,
    pareceres,
    aceitesRecusados,
    propostas,
    minhasPropostas,
    contestacoes,
  ] = await Promise.all([
    staff
      ? supabase
          .from("remediation_actions")
          .select("id, vendor_id, risk_id, title, due_date, submitted_by, owner_id, vendors(name)")
          .eq("status", "aguardando_validacao")
          .limit(50)
      : none,
    staff
      ? supabase
          .from("assessments")
          .select("id, vendor_id, status, vendors(name)")
          .in("status", ["respondido", "em_revisao"])
          .limit(50)
      : none,
    role === "analyst"
      ? supabase
          .from("assessments")
          .select("id, vendor_id, closed_at, vendors(name)")
          .eq("status", "concluido")
          .order("closed_at", { ascending: false })
          .limit(200)
      : none,
    staff
      ? supabase
          .from("vendors")
          .select("id, name, tier, next_review_at")
          .in("status", ["ativo", "em_contratacao"])
          .lte("next_review_at", mais30(hoje))
          .limit(50)
      : none,
    // 102 (R3 e R9): só o analista tria, e nunca o próprio pedido.
    role === "analyst"
      ? supabase.from("vendor_requests").select("id, vendor_name, expected_start").eq("status", "enviada").neq("requester_id", userId).limit(50)
      : none,
    canFillRipd(role) || role === "dpo"
      ? (() => {
          const q = supabase.from("ripd_screenings").select("id, code, activity_name, status, returned_at, answered_at").eq("status", "rascunho").limit(50);
          return role === "dpo" ? q : q.or(`created_by.eq.${userId},filled_by.eq.${userId}`);
        })()
      : none,
    // 105: operação sem triagem, com a triagem velha ou com a transferência por definir. A conta é da lista.
    canFillRipd(role) && canSeeRopa(role)
      ? supabase
          .from("processing_activities")
          .select("id, code, name, material_changed_at, material_change, international_transfer, transfer_country_codes, transfer_mechanism, ripd_screenings(status, concluded_at)")
          .neq("status", "encerrada")
          .order("code")
          .limit(1000)
      : none,
    supabase
      .from("findings")
      .select("id, vendor_id, title, due_date, vendors(name)")
      .eq("owner_id", userId)
      .in("status", ["aberto", "em_tratamento"])
      .limit(50),
    supabase
      .from("remediation_actions")
      .select("id, vendor_id, risk_id, title, due_date, vendors(name)")
      .eq("owner_id", userId)
      .eq("owner_party", "interno")
      .in("status", ["aberta", "em_andamento"])
      .limit(50),
    supabase
      .from("risk_register")
      .select("id, title, vendor_id, vendor_name, due_date")
      .eq("risk_owner_id", userId)
      .in("status", ["aberto", "em_tratamento"])
      .limit(50),
    supabase.rpc("my_pending_approvals"),
    approver
      ? supabase
          .from("risk_review_requests")
          .select("id, risk_id, requested_by, vendor_risks(title, vendor_id)")
          .eq("status", "pendente")
          .neq("requested_by", userId)
          .limit(50)
      : none,
    approver
      ? supabase
          .from("vendor_decisions")
          .select("id, vendor_id, decided_by, is_exception, approval_reasons, vendors(name, is_critical)")
          .eq("status", "pendente")
          .neq("decided_by", userId)
          .limit(50)
      : none,
    role === "committee"
      ? supabase.from("risk_appetite").select("id, category").eq("status", "proposto").neq("proposed_by", userId).limit(10)
      : none,
    role === "committee"
      ? supabase.from("scorecard_model_proposals").select("id, base_version").eq("status", "pendente").neq("proposed_by", userId).limit(5)
      : none,
    supabase
      .from("risk_acceptances")
      .select("id, created_at, required_levels, vendor_risks(title, vendor_id)")
      .eq("status", "pendente")
      .eq("requested_by", userId)
      .limit(20),
    supabase
      .from("risk_review_requests")
      .select("id, risk_id, requested_at, vendor_risks(title, vendor_id)")
      .eq("status", "pendente")
      .eq("requested_by", userId)
      .limit(20),
    supabase.from("risk_appetite").select("id, category, proposed_at").eq("status", "proposto").eq("proposed_by", userId).limit(10),
    supabase.from("scorecard_model_proposals").select("id, base_version, proposed_at").eq("status", "pendente").eq("proposed_by", userId).limit(5),
    supabase
      .from("vendor_decisions")
      .select("id, vendor_id, decided_at, is_exception, approval_reasons, vendors(name, is_critical)")
      .eq("status", "pendente")
      .eq("decided_by", userId)
      .limit(20),
    staff
      ? supabase
          .from("assessments")
          .select("id, vendor_id, due_date, vendors(name)")
          .in("status", ["enviado", "em_andamento"])
          .order("due_date")
          .limit(20)
      : none,
    supabase.rpc("my_pending_risk_closures"),
    supabase
      .from("risk_closure_requests")
      .select("id, risk_id, requested_at, required_levels, vendor_risks(title, vendor_id)")
      .eq("status", "pendente")
      .eq("requested_by", userId)
      .limit(20),
    // 098 (R4): da segunda prorrogação em diante, o CISO decide.
    role === "ciso"
      ? supabase.from("finding_extension_requests").select("id, finding_id, vendor_id, findings(title)").eq("status", "pendente").neq("requested_by", userId).limit(50)
      : none,
    supabase
      .from("finding_extension_requests")
      .select("id, finding_id, vendor_id, requested_at, findings(title)")
      .eq("status", "pendente")
      .eq("requested_by", userId)
      .limit(20),
    // 100 (R3): o CISO decide a queda de tier.
    role === "ciso"
      ? supabase.from("vendor_tier_requests").select("id, vendor_id, from_tier, to_tier, vendors(name)").eq("status", "pendente").neq("requested_by", userId).limit(50)
      : none,
    supabase
      .from("vendor_tier_requests")
      .select("id, vendor_id, requested_at, vendors(name)")
      .eq("status", "pendente")
      .eq("requested_by", userId)
      .limit(20),
    // 098 (R6): achado alto ou crítico sem risco ligado nem motivo.
    staff
      ? supabase
          .from("findings")
          .select("id, severity, risk_waiver_reason, finding_risks(vendor_risks(status))")
          .in("status", ["aberto", "em_tratamento"])
          .in("severity", ["alto", "critico"])
          .is("risk_waiver_reason", null)
          .limit(1000)
      : none,
    // 101 (R14): fornecedor vetado que ainda espera restrição ou saída.
    supabase.from("vendor_veto_tasks").select("id, vendor_id, due_date, vendors(name, business_owner_id)").eq("status", "aberta").limit(100),
    // 103 (R10): aceite de segurança acima do limite espera o parecer do CISO.
    role === "ciso"
      ? supabase
          .from("risk_acceptances")
          .select("id, status, valid_until, needs_ciso_opinion, acceptance_opinions(id), vendor_risks(title, vendor_id)")
          .eq("status", "pendente")
          .eq("needs_ciso_opinion", true)
          .neq("requested_by", userId)
          .limit(50)
      : none,
    // 103 (item 73): aceite recusado e nada feito com o risco depois.
    role === "analyst"
      ? supabase
          .from("risk_acceptances")
          .select("id, risk_id, decided_at, decision_note, vendor_risks(title, status, last_reviewed_at, remediation_actions(created_at), risk_acceptances(created_at))")
          .eq("status", "rejeitado")
          .order("decided_at", { ascending: false })
          .limit(50)
      : none,
    // 107 (R15): ação ou prazo que o dono propôs, para o analista decidir.
    role === "analyst"
      ? supabase
          .from("action_proposals")
          .select("id, kind, risk_id, title, due_date, remediation_actions(vendor_id, risk_id)")
          .eq("status", "pendente")
          .neq("proposed_by", userId)
          .limit(50)
      : none,
    supabase
      .from("action_proposals")
      .select("id, kind, risk_id, title, proposed_at, remediation_actions(vendor_id, risk_id)")
      .eq("status", "pendente")
      .eq("proposed_by", userId)
      .limit(20),
    // 109 (R16): o fornecedor contestou uma correção; só o analista decide.
    role === "analyst"
      ? supabase
          .from("action_disputes")
          .select("id, raised_at, remediation_actions(id, title, vendor_id, risk_id, due_date, vendors(name))")
          .eq("status", "pendente")
          .limit(50)
      : none,
  ]);

  type Row = Record<string, unknown>;
  const rows = (r: { data: unknown }) => ((r.data ?? []) as Row[]);
  const s = (v: unknown) => (v == null ? null : String(v));
  // 106: ação de risco sem fornecedor fica na ficha do risco.
  const linkDoPlano = (a: Row) => (a.vendor_id ? `/painel/fornecedores/${a.vendor_id}#plano` : `/painel/riscos/${a.risk_id}#plano`);
  const linkDaProposta = (p: Row) => (p.kind === "acao" ? `/painel/riscos/${p.risk_id}#propostas` : linkDoPlano(([p.remediation_actions ?? {}].flat()[0] ?? {}) as Row));
  const tarefas: Tarefa[] = [];

  for (const a of rows(acoes)) {
    if (a.submitted_by === userId || a.owner_id === userId) continue; // SoD: o banco recusaria
    tarefas.push({
      key: `acao-${a.id}`,
      titulo: "Validar correção",
      detalhe: a.vendor_id ? `${nomeDe(a.vendors)} · ${a.title}` : String(a.title),
      modulo: a.vendor_id ? "vendors" : "risk",
      prazo: s(a.due_date),
      acao: "Validar",
      href: linkDoPlano(a),
    });
  }
  for (const a of rows(revisoes)) {
    tarefas.push({
      key: `rev-${a.id}`,
      titulo: "Revisar respostas do questionário",
      detalhe: nomeDe(a.vendors),
      modulo: "vendors",
      prazo: null,
      acao: "Revisar",
      href: `/painel/avaliacoes/${a.id}`,
    });
  }

  // Registrar decisão: só a avaliação concluída mais recente de cada fornecedor.
  const ultima = new Map<string, Row>();
  for (const a of rows(concluidas)) if (!ultima.has(String(a.vendor_id))) ultima.set(String(a.vendor_id), a);
  if (ultima.size) {
    const ids = [...ultima.values()].map((a) => String(a.id));
    const { data: dec } = await supabase.from("vendor_decisions").select("assessment_id").in("assessment_id", ids).neq("status", "recusada");
    const decididas = new Set(((dec ?? []) as Row[]).map((d) => String(d.assessment_id)));
    for (const a of ultima.values()) {
      if (decididas.has(String(a.id))) continue;
      tarefas.push({
        key: `dec-${a.id}`,
        titulo: "Registrar decisão",
        detalhe: nomeDe(a.vendors),
        modulo: "vendors",
        prazo: null,
        acao: "Decidir",
        href: `/painel/fornecedores/${a.vendor_id}/perfil-risco`,
      });
    }
  }

  for (const v of rows(reavaliar)) {
    tarefas.push({
      key: `reav-${v.id}`,
      titulo: "Reavaliar fornecedor",
      detalhe: `${v.name}${v.tier ? ` · Tier ${v.tier}` : ""}`,
      modulo: "vendors",
      prazo: s(v.next_review_at),
      acao: "Abrir",
      href: `/painel/fornecedores/${v.id}`,
    });
  }
  for (const r of rows(solicitacoes)) {
    tarefas.push({
      key: `sol-${r.id}`,
      titulo: "Avaliar solicitação de contratação",
      // Item 83: a data de início é de quem pede, não é prazo da triagem.
      detalhe: `${r.vendor_name}${r.expected_start ? `, quer começar em ${brData(String(r.expected_start))}` : ""}`,
      modulo: "vendors",
      prazo: null,
      acao: "Avaliar",
      href: `/painel/solicitacoes?aba=triar&id=${r.id}`,
    });
  }
  for (const r of rows(ripd)) {
    const parecer = role === "dpo";
    const pergunta = esperaResposta(r as { status: string; returned_at: string | null; answered_at: string | null });
    if (parecer && pergunta) continue; // espera quem preencheu: vai para "Aguardando"
    tarefas.push({
      key: `ripd-${r.id}`,
      titulo: parecer ? "Dar parecer na triagem de RIPD" : pergunta ? "Responder ao Encarregado na triagem de RIPD" : "Completar triagem de RIPD",
      detalhe: `${r.code}, rascunho · ${r.activity_name}`,
      modulo: "privacy",
      prazo: null,
      acao: parecer ? "Revisar" : pergunta ? "Responder" : "Continuar",
      href: `/painel/privacidade/ripd/${r.id}`,
    });
  }
  for (const o of rows(semTriagem)) {
    const situacao = situacaoTriagem(s(o.material_changed_at), (o.ripd_screenings ?? []) as { status: string; concluded_at: string | null }[]);
    if (situacao === "nenhuma" || situacao === "mudou") {
      tarefas.push({
        key: `semripd-${o.id}`,
        titulo: situacao === "mudou" ? "Refazer a triagem de RIPD" : "Fazer a triagem de RIPD",
        detalhe: `${o.code}, ${situacao === "mudou" ? `mudou: ${o.material_change ?? "dados da operação"}` : "sem triagem"} · ${o.name}`,
        modulo: "privacy",
        prazo: null,
        acao: "Fazer triagem",
        href: `/painel/privacidade/ropa/${o.id}?triagem=1#ripd`,
      });
    } else if (canEditRopa(role) && transferenciaPendente(o as unknown as Parameters<typeof transferenciaPendente>[0])) {
      // R18: "não sei" é pendência. Uma tarefa por operação: a triagem vem antes.
      tarefas.push({
        key: `transf-${o.id}`,
        titulo: "Definir a transferência internacional",
        detalhe: `${o.code} · ${o.name}`,
        modulo: "privacy",
        prazo: null,
        acao: "Definir",
        href: `/painel/privacidade/ropa/${o.id}?editar=1#transferencia`,
      });
    }
  }
  for (const f of rows(achados)) {
    tarefas.push({
      key: `ach-${f.id}`,
      titulo: "Tratar achado",
      detalhe: `${nomeDe(f.vendors)} · ${f.title}`,
      modulo: "vendors",
      prazo: s(f.due_date),
      acao: "Abrir",
      href: `/painel/fornecedores/${f.vendor_id}#achados`,
    });
  }
  for (const a of rows(acoesMinhas)) {
    tarefas.push({
      key: `minha-${a.id}`,
      titulo: "Concluir ação do plano",
      detalhe: a.vendor_id ? `${nomeDe(a.vendors)} · ${a.title}` : String(a.title),
      modulo: a.vendor_id ? "vendors" : "risk",
      prazo: s(a.due_date),
      acao: "Abrir",
      href: linkDoPlano(a),
    });
  }
  for (const r of rows(riscos)) {
    tarefas.push({
      key: `risco-${r.id}`,
      titulo: "Tratar risco",
      detalhe: `${r.title}${r.vendor_name ? ` · ${r.vendor_name}` : ""}`,
      modulo: "risk",
      prazo: s(r.due_date),
      acao: "Abrir",
      href: r.vendor_id ? `/painel/fornecedores/${r.vendor_id}#riscos` : `/painel/riscos/${r.id}`,
    });
  }

  // my_pending_approvals devolve uma linha por nível; uma tarefa por aceite basta.
  const aceiteVisto = new Set<string>();
  const aceiteRows = rows(aceites);
  const encerrarRows = rows(encerramentos);
  const riscoIds = [...new Set([...aceiteRows, ...encerrarRows].map((a) => String(a.risk_id)))];
  const { data: riscosAceite } = riscoIds.length
    ? await supabase.from("vendor_risks").select("id, title").in("id", riscoIds)
    : { data: [] };
  const tituloRisco = new Map(((riscosAceite ?? []) as Row[]).map((r) => [String(r.id), String(r.title)]));
  for (const a of aceiteRows) {
    const id = String(a.acceptance_id);
    if (aceiteVisto.has(id)) continue;
    aceiteVisto.add(id);
    tarefas.push({
      key: `aceite-${id}`,
      titulo: "Assinar aceite de risco",
      detalhe: tituloRisco.get(String(a.risk_id)) ?? "Risco",
      modulo: "risk",
      prazo: null,
      acao: "Assinar",
      href: `/painel/riscos/aceites?id=${id}`,
    });
  }
  for (const a of rows(pareceres)) {
    const tem = [a.acceptance_opinions ?? []].flat().length > 0;
    if (!esperaParecer(a as { status: string; valid_until: string; needs_ciso_opinion: boolean }, tem, hoje)) continue;
    tarefas.push({
      key: `parecer-${a.id}`,
      titulo: "Dar parecer sobre aceite de risco",
      detalhe: tituloDe(a.vendor_risks).title,
      modulo: "risk",
      prazo: null,
      acao: "Dar parecer",
      href: `/painel/riscos/aceites?id=${a.id}`,
    });
  }
  for (const a of rows(aceitesRecusados)) {
    const r = [a.vendor_risks ?? []].flat()[0] as
      | { title: string; status: string; last_reviewed_at: string | null; remediation_actions: { created_at: string }[]; risk_acceptances: { created_at: string }[] }
      | undefined;
    if (!r) continue;
    const parada = recusaParada({
      decided_at: s(a.decided_at),
      risco: {
        status: r.status,
        last_reviewed_at: r.last_reviewed_at,
        acoes: (r.remediation_actions ?? []).map((x) => x.created_at),
        aceites: (r.risk_acceptances ?? []).map((x) => x.created_at),
      },
    });
    if (!parada) continue;
    tarefas.push({
      key: `recusado-${a.id}`,
      titulo: "Tratar risco com aceite recusado",
      detalhe: `${r.title} · Motivo: ${String(a.decision_note ?? "não informado")}`,
      modulo: "risk",
      prazo: null,
      acao: "Abrir",
      href: `/painel/riscos/${a.risk_id}`,
    });
  }
  for (const e of encerrarRows) {
    tarefas.push({
      key: `encerrar-${e.request_id}`,
      titulo: "Assinar encerramento de risco",
      detalhe: tituloRisco.get(String(e.risk_id)) ?? "Risco",
      modulo: "risk",
      prazo: null,
      acao: "Assinar",
      href: `/painel/riscos/${e.risk_id}#decidir`,
    });
  }
  for (const q of rows(quedas)) {
    const r = tituloDe(q.vendor_risks);
    tarefas.push({
      key: `queda-${q.id}`,
      titulo: "Aprovar queda de risco",
      detalhe: r.title,
      modulo: "risk",
      prazo: null,
      acao: "Decidir",
      href: `/painel/riscos/${q.risk_id}#decidir`,
    });
  }
  for (const c of rows(contestacoes)) {
    const a = ([c.remediation_actions ?? {}].flat()[0] ?? {}) as Row;
    tarefas.push({
      key: `contesta-${c.id}`,
      titulo: "Responder contestação do fornecedor",
      detalhe: `${nomeDe(a.vendors)} · ${a.title}`,
      modulo: "vendors",
      prazo: s(a.due_date),
      acao: "Responder",
      href: linkDoPlano(a),
    });
  }
  for (const p of rows(propostas)) {
    tarefas.push({
      key: `proposta-${p.id}`,
      titulo: p.kind === "acao" ? "Decidir ação proposta" : "Decidir prazo proposto",
      detalhe: `${p.title} · até ${diaBR(String(p.due_date))}`,
      modulo: "risk",
      prazo: null,
      acao: "Decidir",
      href: linkDaProposta(p),
    });
  }
  for (const q of rows(prorrogacoes)) {
    tarefas.push({
      key: `prorroga-${q.id}`,
      titulo: "Aprovar prorrogação de achado",
      detalhe: tituloDe(q.findings).title,
      modulo: "vendors",
      prazo: null,
      acao: "Decidir",
      href: `/painel/fornecedores/${q.vendor_id}?aba=achados#achado-${q.finding_id}`,
    });
  }
  for (const t of rows(vetos)) {
    const v = (Array.isArray(t.vendors) ? t.vendors[0] : t.vendors) as { name?: string; business_owner_id?: string | null } | null;
    // Só para quem o banco deixa registrar: o dono de negócio ou, sem dono, o analista.
    if (v?.business_owner_id ? v.business_owner_id !== userId : role !== "analyst") continue;
    tarefas.push({
      key: `veto-${t.id}`,
      titulo: "Agir sobre fornecedor vetado",
      detalhe: nomeDe(t.vendors),
      modulo: "vendors",
      prazo: s(t.due_date),
      acao: "Abrir",
      href: `/painel/fornecedores/${t.vendor_id}#veto`,
    });
  }
  for (const q of rows(quedasDeTier)) {
    tarefas.push({
      key: `tier-${q.id}`,
      titulo: "Decidir queda de tier",
      detalhe: `${nomeDe(q.vendors)} · Tier ${q.from_tier} para Tier ${q.to_tier}`,
      modulo: "vendors",
      prazo: null,
      acao: "Decidir",
      href: `/painel/fornecedores/${q.vendor_id}#queda-de-tier`,
    });
  }
  const semRisco = rows(graves).filter((f) =>
    faltaRisco({
      severity: f.severity as Severidade,
      risk_waiver_reason: null,
      riscos: ((f.finding_risks ?? []) as { vendor_risks: { status: string } | { status: string }[] | null }[]).map((x) =>
        Array.isArray(x.vendor_risks) ? x.vendor_risks[0]?.status : x.vendor_risks?.status,
      ),
    }),
  ).length;
  if (semRisco > 0) {
    tarefas.push({
      key: "graves-sem-risco",
      titulo: "Ligar achado grave a um risco",
      detalhe: semRisco === 1 ? "1 achado alto ou crítico sem risco ligado" : `${semRisco.toLocaleString("pt-BR")} achados altos ou críticos sem risco ligado`,
      modulo: "vendors",
      prazo: null,
      acao: "Ver",
      href: "/painel/achados?f=sem_risco",
    });
  }
  for (const d of rows(excecoes)) {
    const v = (Array.isArray(d.vendors) ? d.vendors[0] : d.vendors) as { name?: string; is_critical?: boolean } | null;
    if (soComite({ is_critical: v?.is_critical, approval_reasons: d.approval_reasons as string[] | null }) && role !== "committee") continue; // só o comitê assina a decisão de crítico
    tarefas.push({
      key: `exc-${d.id}`,
      titulo: d.is_exception ? "Aprovar exceção" : "Assinar decisão",
      detalhe: v?.name ?? "Fornecedor",
      modulo: "vendors",
      prazo: null,
      acao: "Decidir",
      href: `/painel/decisoes?aba=esperando&d=${d.id}`, // UX-8: o pedido inteiro num lugar só
    });
  }
  for (const a of rows(apetite)) {
    tarefas.push({
      key: `apet-${a.id}`,
      titulo: "Decidir apetite de risco",
      detalhe: RISK_CATEGORIES[a.category as keyof typeof RISK_CATEGORIES] ?? String(a.category),
      modulo: "risk",
      prazo: null,
      acao: "Decidir",
      href: "/painel/riscos/apetite",
    });
  }
  for (const m of rows(modelo)) {
    tarefas.push({
      key: `mod-${m.id}`,
      titulo: "Decidir mudança do modelo do scorecard",
      detalhe: `Base ${m.base_version}`,
      modulo: "vendors",
      prazo: null,
      acao: "Decidir",
      href: "/painel/modelo-scorecard",
    });
  }

  const aguardando: (Aguardando & { desde: string })[] = [];
  for (const a of rows(meusAceites)) {
    const r = tituloDe(a.vendor_risks);
    const quem = ((a.required_levels ?? []) as string[]).map((l) => COM_QUEM[l] ?? l).join(" e ");
    aguardando.push({
      key: `w-aceite-${a.id}`,
      titulo: `Aceite do risco ${r.title}`,
      situacao: `Com ${quem || "quem aprova"}, ${desde(dia(String(a.created_at)), hoje)}`,
      href: "/painel/riscos/aceites",
      desde: String(a.created_at),
    });
  }
  if (role === "dpo") {
    for (const r of rows(ripd)) {
      if (!esperaResposta(r as { status: string; returned_at: string | null; answered_at: string | null })) continue;
      aguardando.push({
        key: `w-ripd-${r.id}`,
        titulo: `Triagem ${r.code}: ${r.activity_name}`,
        situacao: `Com quem preencheu, ${desde(dia(String(r.returned_at)), hoje)}`,
        href: `/painel/privacidade/ripd/${r.id}`,
        desde: String(r.returned_at),
      });
    }
  }
  for (const p of rows(minhasPropostas)) {
    aguardando.push({
      key: `w-proposta-${p.id}`,
      titulo: `${p.kind === "acao" ? "Ação proposta" : "Prazo proposto"}: ${p.title}`,
      situacao: `Com o analista, ${desde(dia(String(p.proposed_at)), hoje)}`,
      href: linkDaProposta(p),
      desde: String(p.proposed_at),
    });
  }
  for (const q of rows(minhasProrrogacoes)) {
    aguardando.push({
      key: `w-prorroga-${q.id}`,
      titulo: `Prorrogação do achado ${tituloDe(q.findings).title}`,
      situacao: `Com o CISO, ${desde(dia(String(q.requested_at)), hoje)}`,
      href: `/painel/fornecedores/${q.vendor_id}?aba=achados#achado-${q.finding_id}`,
      desde: String(q.requested_at),
    });
  }
  for (const q of rows(minhasQuedasDeTier)) {
    aguardando.push({
      key: `w-tier-${q.id}`,
      titulo: `Queda de tier: ${nomeDe(q.vendors)}`,
      situacao: `Com o CISO, ${desde(dia(String(q.requested_at)), hoje)}`,
      href: `/painel/fornecedores/${q.vendor_id}#queda-de-tier`,
      desde: String(q.requested_at),
    });
  }
  for (const q of rows(minhasQuedas)) {
    const r = tituloDe(q.vendor_risks);
    aguardando.push({
      key: `w-queda-${q.id}`,
      titulo: `Queda do risco ${r.title}`,
      situacao: `Com o CISO ou o comitê, ${desde(dia(String(q.requested_at)), hoje)}`,
      href: `/painel/riscos/${q.risk_id}#decidir`,
      desde: String(q.requested_at),
    });
  }
  for (const e of rows(meusEncerramentos)) {
    const quem = ((e.required_levels ?? []) as string[]).map((l) => COM_QUEM[l] ?? l).join(" e ");
    aguardando.push({
      key: `w-encerrar-${e.id}`,
      titulo: `Encerramento do risco ${tituloDe(e.vendor_risks).title}`,
      situacao: `Com ${quem || "quem aprova"}, ${desde(dia(String(e.requested_at)), hoje)}`,
      href: `/painel/riscos/${e.risk_id}#decidir`,
      desde: String(e.requested_at),
    });
  }
  for (const a of rows(meuApetite)) {
    aguardando.push({
      key: `w-apet-${a.id}`,
      titulo: `Apetite de ${RISK_CATEGORIES[a.category as keyof typeof RISK_CATEGORIES] ?? a.category}`,
      situacao: `Com o comitê, ${desde(dia(String(a.proposed_at)), hoje)}`,
      href: "/painel/riscos/apetite",
      desde: String(a.proposed_at),
    });
  }
  for (const m of rows(meuModelo)) {
    aguardando.push({
      key: `w-mod-${m.id}`,
      titulo: `Mudança do modelo do scorecard (base ${m.base_version})`,
      situacao: `Com o comitê, ${desde(dia(String(m.proposed_at)), hoje)}`,
      href: "/painel/modelo-scorecard",
      desde: String(m.proposed_at),
    });
  }
  for (const d of rows(minhasExcecoes)) {
    const v = (Array.isArray(d.vendors) ? d.vendors[0] : d.vendors) as { name?: string; is_critical?: boolean } | null;
    aguardando.push({
      key: `w-exc-${d.id}`,
      titulo: `${d.is_exception ? "Exceção" : "Decisão"}: ${v?.name ?? "fornecedor"}`,
      situacao: `Com ${soComite({ is_critical: v?.is_critical, approval_reasons: d.approval_reasons as string[] | null }) ? "o comitê" : "o CISO ou o comitê"}, ${desde(dia(String(d.decided_at)), hoje)}`,
      href: `/painel/decisoes?aba=esperando&d=${d.id}`,
      desde: String(d.decided_at),
    });
  }
  for (const a of rows(comFornecedor)) {
    const due = String(a.due_date);
    const d = diasEntre(hoje, due);
    const prazo = d < 0 ? `venceu há ${plural(-d, "dia", "dias")}` : d === 0 ? "vence hoje" : `vence em ${plural(d, "dia", "dias")}`;
    aguardando.push({
      key: `w-quest-${a.id}`,
      titulo: `Questionário da ${nomeDe(a.vendors)}`,
      situacao: `Com o fornecedor, ${prazo}`,
      href: `/painel/avaliacoes/${a.id}`,
      desde: due,
    });
  }
  aguardando.sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0));

  return {
    tarefas,
    aguardando: aguardando.slice(0, 6).map(({ desde: _d, ...w }) => w),
    situacao: await carregarSituacao(supabase, role),
  };
}

/** Início do visitante (UX-17i2): só leitura, com a RLS e as funções que ele já podia usar. */
export async function carregarVisitante(supabase: Db): Promise<{ n: NumerosVisitante; caso: CasoInicio | null }> {
  const head = { count: "exact" as const, head: true };
  const ativos = ["aberto", "em_tratamento"];
  const [forn, crit, oper, risc, acima, caso] = await Promise.all([
    supabase.from("vendors").select("id", head).neq("status", "encerrado"),
    supabase.from("vendors").select("id", head).neq("status", "encerrado").eq("is_critical", true),
    supabase.from("processing_activities").select("id", head),
    supabase.from("risk_register").select("id", head).in("status", ativos),
    supabase.from("risk_register").select("id", head).in("status", ativos).eq("above_appetite", true),
    supabase
      .from("vendors")
      .select(
        "name, is_critical, vendor_decisions(status, decided_at, assessments(assessment_answers(answer), answer_evidence_files(id), answer_reviews(position, verdict), questionnaires(questionnaire_items(position, code))))",
      )
      .eq("is_demo", true)
      .eq("name", TOUR_VENDOR)
      .limit(1)
      .maybeSingle(),
  ]);
  if (caso.error) console.error("[inicio visitante]", caso.error.message);
  return {
    n: { fornecedores: forn.count ?? 0, criticos: crit.count ?? 0, operacoes: oper.count ?? 0, riscos: risc.count ?? 0, acima: acima.count ?? 0 },
    caso: casoInicio(caso.data as unknown as LinhaCasoInicio | null),
  };
}

/** "Situação por módulo": contagens que o RLS deixa a pessoa ver. Só aparece o módulo que ela lê. */
async function carregarSituacao(supabase: Db, role: string | null): Promise<SituacaoModulo[]> {
  const head = { count: "exact" as const, head: true };
  const ripd = canSeeRipd(role);
  const ropa = canSeeRopa(role);
  const [forn, crit, aval, ativ, rasc, sem, abertos, acima] = await Promise.all([
    supabase.from("vendors").select("id", head).neq("status", "encerrado"),
    supabase.from("vendors").select("id", head).neq("status", "encerrado").eq("is_critical", true),
    supabase.from("assessments").select("id", head).in("status", ["enviado", "em_andamento", "respondido", "em_revisao"]),
    ropa ? supabase.from("processing_activities").select("id", head) : Promise.resolve({ count: null }),
    ripd ? supabase.from("ripd_screenings").select("id", head).eq("status", "rascunho") : Promise.resolve({ count: null }),
    ripd && ropa
      ? supabase.from("processing_activities").select("material_changed_at, ripd_screenings(status, concluded_at)").neq("status", "encerrada").limit(1000)
      : Promise.resolve({ data: null }),
    supabase.from("risk_register").select("id", head).in("status", ["aberto", "em_tratamento"]),
    supabase.from("risk_register").select("id", head).in("status", ["aberto", "em_tratamento"]).eq("above_appetite", true),
  ]);
  const n = (r: { count: number | null }) => r.count ?? 0;
  const aFazer = ((sem.data ?? []) as { material_changed_at: string | null; ripd_screenings: { status: string; concluded_at: string | null }[] }[]).filter((o) =>
    ["nenhuma", "mudou"].includes(situacaoTriagem(o.material_changed_at, o.ripd_screenings)),
  ).length;

  const out: SituacaoModulo[] = [
    {
      modulo: "vendors",
      titulo: "Terceiros",
      texto: `${plural(n(forn), "fornecedor", "fornecedores")}, ${plural(n(crit), "crítico", "críticos")}, ${plural(n(aval), "avaliação em andamento", "avaliações em andamento")}`,
      href: "/painel/fornecedores",
    },
  ];
  if (ropa || ripd) {
    const partes: string[] = [];
    if (ropa) partes.push(plural(n(ativ), "operação no ROPA", "operações no ROPA"));
    if (ripd) partes.push(plural(n(rasc) + aFazer, "triagem de RIPD para concluir", "triagens de RIPD para concluir")); // mesma conta da aba "Para concluir"
    out.push({
      modulo: "privacy",
      titulo: "Privacidade",
      texto: partes.join(", "),
      href: ropa ? "/painel/privacidade/ropa" : "/painel/privacidade/ripd",
    });
  }
  out.push({
    modulo: "risk",
    titulo: "Riscos",
    texto: `${plural(n(abertos), "risco aberto", "riscos abertos")}, ${plural(n(acima), "acima do apetite", "acima do apetite")}`,
    href: "/painel/riscos",
  });
  return out;
}
