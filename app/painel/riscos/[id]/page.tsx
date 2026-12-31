import { ancoraRisco } from "@/lib/riscos/filtro";
import { semPlano } from "@/lib/riscos/lista";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { BackLink } from "@/components/app/back-link";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { requireStaff } from "@/lib/vendors/session";
import { ACTIVE_RISK_CATEGORIES, CELL_CLASS, LEVEL_CLASS, LEVEL_LABEL, RESPONSES, RISK_CATEGORIES, RISK_SOURCES, RISK_STATUS, ROLE_LABEL, riskLevel } from "@/lib/vendors/labels";
import { AvisoProvaRepetida, type ProvaRepetida } from "@/components/risk/aviso-prova";
import { celulas, controlesDaFicha, historico, RESPOSTA_EXPLICADA, situacaoApetite } from "@/lib/riscos/ficha";
import { canReadAuditLog } from "@/lib/rbac";
import { dia, hojeISO } from "@/lib/datas";
import { Alert } from "@/components/ui/alert";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { CloseRiskForm } from "@/components/vendors/close-risk-form";
import { ACTION_COLUMNS, RiskPlan, type RemediationAction } from "@/components/vendors/actions-section";
import { PROPOSAL_COLUMNS, PropostasDoRisco, type ActionProposal } from "@/components/risk/propostas";
import type { EvidenceFile } from "@/lib/evidence/rules";
import { FlashMessage } from "@/components/vendors/flash";
import { reviewRiskFromSheet } from "@/app/painel/fornecedores/findings-actions";
import { DecidirRisco, type Assinatura, type PedidoEncerramento, type PedidoQueda } from "@/components/risk/decidir-risco";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ficha do risco" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Risco = {
  code: string;
  id: string;
  vendor_id: string | null;
  source_ref: string | null;
  title: string;
  category: keyof typeof RISK_CATEGORIES;
  source: keyof typeof RISK_SOURCES;
  likelihood: number;
  impact: number;
  inherent_score: number;
  residual_likelihood: number;
  residual_impact: number;
  residual_score: number;
  target_likelihood: number | null;
  target_impact: number | null;
  target_score: number | null;
  target_date: string | null;
  existing_controls: string | null;
  response: keyof typeof RESPONSES;
  status: keyof typeof RISK_STATUS;
  risk_owner_id: string | null;
  owner_name: string | null;
  due_date: string | null;
  next_review_at: string | null;
  review_reason: string | null;
  created_at: string;
  created_by: string | null;
  last_reviewed_at: string | null;
  last_reviewed_by: string | null;
  last_review_note: string | null;
  closed_at: string | null;
  closed_by: string | null;
  closure_reason: string | null;
  closure_evidence: string | null;
};

/**
 * Ficha do risco (UX-11, item 39; página 27 do desenho): um risco inteiro numa página, vindo do
 * Registro de riscos, com a sessão da pessoa (RLS de vendor_risks, escopo 040). UX-17g7: revisar e
 * encerrar ficam aqui também, para qualquer origem (o risco de privacidade não tem fornecedor);
 * o banco (review_risk e close_vendor_risk, 097) confere papel, escopo e trilha. A queda da nota e o
 * encerramento esperam a segunda pessoa no quadro "decidir", no alto da ficha.
 */
export default async function FichaRiscoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!UUID.test(id)) notFound();
  const { supabase, name, role, userId } = await requireStaff();

  const { data } = await supabase
    .from("vendor_risks")
    .select(
      "id, code, vendor_id, source_ref, title, category, source, likelihood, impact, inherent_score, residual_likelihood, residual_impact, residual_score, target_likelihood, target_impact, target_score, target_date, existing_controls, response, status, risk_owner_id, owner_name, due_date, next_review_at, review_reason, created_at, created_by, last_reviewed_at, last_reviewed_by, last_review_note, closed_at, closed_by, closure_reason, closure_evidence",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const r = data as Risco;

  const semFornecedor = !r.vendor_id;
  const [{ data: reg }, { data: vendor }, { data: aceites }, { data: revisoes }, { data: members }, { data: acoes }, { data: triagem }, { data: encerramentos }, { data: minhasAssinaturas }, { data: provas }, { data: propostasData }, { data: acesso }] = await Promise.all([
    supabase.from("risk_register").select("appetite, above_appetite, has_plan, acceptance_status").eq("id", id).maybeSingle(),
    semFornecedor ? Promise.resolve({ data: null }) : supabase.from("vendors").select("name, status").eq("id", r.vendor_id!).maybeSingle(),
    supabase.from("risk_acceptances").select("status, created_at, decided_at, decided_by, requested_by, valid_until, closed_at, decision_note, acceptance_approvals(level, approver_id, decision, decided_at, note), acceptance_opinions(author_id, created_at)").eq("risk_id", id),
    supabase.from("risk_review_requests").select("id, status, likelihood, impact, category, note, before_inherent, requested_at, requested_by, decided_at, decided_by, before_residual, res_likelihood, res_impact, decision_note").eq("risk_id", id),
    supabase.rpc("list_members"),
    supabase.from("remediation_actions").select(ACTION_COLUMNS).eq("risk_id", id),
    // Risco de privacidade nasce da triagem de RIPD (037): a ficha leva à última triagem ligada a ele (104 permite mais de uma).
    r.source === "privacidade" ? supabase.from("ripd_screenings").select("id, code").eq("risk_id", id).order("concluded_at", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    supabase
      .from("risk_closure_requests")
      .select("id, status, reason, evidence, residual_score, required_levels, requested_by, requested_at, decided_by, decided_at, decision_note, risk_closure_approvals(level, approver_id, decision, note, decided_at), risk_closure_files(id, file_name)")
      .eq("risk_id", id)
      .order("requested_at", { ascending: false }),
    supabase.rpc("my_pending_risk_closures"),
    supabase.rpc("shared_proofs", { p_risks: [id] }),
    supabase.from("action_proposals").select(PROPOSAL_COLUMNS).eq("risk_id", id),
    supabase.rpc("risk_owner_access", { p_risk: id }), // 107: nulo para quem não cobra nem decide
  ]);
  const propostas = (propostasData ?? []) as ActionProposal[];
  // Arquivos das ações internas: só o risco sem fornecedor mostra o plano aqui.
  const idsAcoes = semFornecedor ? ((acoes ?? []) as { id: string }[]).map((a) => a.id) : [];
  const { data: arquivosData } = idsAcoes.length
    ? await supabase.from("evidence_files").select("id, action_id, file_name, size_bytes, sha256, created_at").in("action_id", idsAcoes).order("created_at")
    : { data: [] };
  const nomes = new Map(((members ?? []) as { user_id: string; display_name: string; role: string }[]).map((m) => [m.user_id, m]));
  const quem = (uid: string | null) => {
    const m = uid ? nomes.get(uid) : undefined;
    return m ? `${m.display_name}${m.role && ROLE_LABEL[m.role as keyof typeof ROLE_LABEL] ? `, ${ROLE_LABEL[m.role as keyof typeof ROLE_LABEL]}` : ""}` : null;
  };
  const fichaFornecedor = semFornecedor ? null : `/painel/fornecedores/${r.vendor_id}?aba=riscos#${ancoraRisco(r.code)}`;
  const planoUrl = semFornecedor ? "#plano" : `/painel/fornecedores/${r.vendor_id}?aba=achados#plano`;
  const tri = triagem as { id: string; code: string } | null;
  const v = vendor as { name: string; status: string } | null;
  const origem = semFornecedor
    ? `${RISK_SOURCES[r.source] ?? r.source}, ${tri?.code ?? r.source_ref ?? "sem referência"}`
    : `${RISK_SOURCES[r.source] ?? r.source}, ${v?.name ?? "fornecedor"}`;
  const equipe = role === "admin" || role === "analyst";
  const aberto = r.status !== "encerrado";
  // Revisão vencida é ponto de auditoria: o risco ficou sem a revisão periódica no prazo (achado da homologação da UX-11).
  const revisaoVencida = !!r.next_review_at && r.next_review_at.slice(0, 10) < hojeISO();
  const limite = (reg as { appetite: number | null } | null)?.appetite ?? null;
  const registro = reg as { has_plan: boolean | null; acceptance_status: "pendente" | "aprovado" | null } | null;
  // 111 (item 91): tratar sem nenhuma ação é promessa sem plano. Mesma conta da lista.
  const faltaPlano = !!registro && semPlano({ ...r, ...registro, acceptance_valid_until: null, last_closed_acceptance_status: null, above_appetite: false });
  const nivel = riskLevel(r.residual_score);
  const dono = quem(r.risk_owner_id)?.split(",")[0] ?? r.owner_name ?? "sem dono";
  const pedidos = (encerramentos ?? []) as unknown as (PedidoEncerramento & {
    status: string;
    decided_by: string | null;
    decided_at: string | null;
    risk_closure_approvals: Assinatura[];
    risk_closure_files: { id: string; file_name: string }[];
  })[];
  const encerramento = pedidos.find((p) => p.status === "pendente");
  const queda = ((revisoes ?? []) as (PedidoQueda & { status: string })[]).find((q) => q.status === "pendente");
  const minhaVez = ((minhasAssinaturas ?? []) as { request_id: string; level: string }[]).find((p) => p.request_id === encerramento?.id)?.level;
  const provaFinal = pedidos.find((p) => p.status === "aprovado")?.risk_closure_files ?? [];
  const eventos = historico(r, (aceites ?? []) as never[], (revisoes ?? []) as never[], dia, pedidos);
  const acoesAbertas = ((acoes ?? []) as { status: string }[]).filter((a) => a.status !== "concluida" && a.status !== "cancelada").length;

  return (
    <AppShell active="/painel/riscos" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <BackLink href="/painel/riscos" label="Voltar para o registro de riscos" />
            <Breadcrumbs items={[{ label: "Registro de riscos", href: "/painel/riscos" }, { label: r.code }]} />
            <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight">{r.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{r.code}</span>.{" "}
              {/* Sem ponto duplo quando o nome termina em ponto (ex.: "S.A."). */}
              {`Origem: ${origem}`.replace(/\.$/, "")}. Dono: {dono}. {RISK_CATEGORIES[r.category]} · {RISK_STATUS[r.status]}.
            </p>
            {aberto && acesso && (
              <p className="mt-1 text-sm text-muted-foreground">
                {(acesso as { last: string | null }).last ? `Último login do dono: ${dia((acesso as { last: string }).last)}.` : "O dono ainda não entrou na plataforma."}
              </p>
            )}
          </div>
          {equipe && aberto && (
            <div className="flex flex-wrap gap-2">
              {/* UX-17g7: revisar e encerrar ficam na própria ficha, venha o risco de onde vier. <a> para reabrir o details. */}
              {!encerramento && (
                <a href="?revisar=1#revisar" className={buttonVariants({ variant: "outline" })}>
                  Editar
                </a>
              )}
              {!encerramento && !queda && <a href="?encerrar=1#encerrar" className={buttonVariants({ variant: "outline" })}>
                Encerrar risco
              </a>}
            </div>
          )}
        </div>

        <FlashMessage ok={sp.ok} />
        <AvisoProvaRepetida provas={(provas ?? []) as ProvaRepetida[]} />

        {aberto && (
          <DecidirRisco
            riskId={r.id}
            categoria={r.category}
            dono={dono}
            queda={queda}
            podeDecidirQueda={(role === "ciso" || role === "committee") && queda?.requested_by !== userId}
            encerramento={encerramento}
            assinaturas={encerramento?.risk_closure_approvals ?? []}
            arquivos={encerramento?.risk_closure_files ?? []}
            minhaVez={minhaVez}
            equipe={equipe}
            nome={(uid) => quem(uid)}
          />
        )}

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card data-tour="matriz" className="p-5">
            <h2 className="text-lg font-semibold">Onde o risco está</h2>
            <div className="mt-4 grid grid-cols-[1.5rem_repeat(5,minmax(0,1fr))] gap-1.5" role="img" aria-label={`Matriz 5 por 5. Antes dos controles: probabilidade ${r.likelihood}, impacto ${r.impact}. Hoje: probabilidade ${r.residual_likelihood}, impacto ${r.residual_impact}.${r.target_score != null ? ` Alvo: probabilidade ${r.target_likelihood}, impacto ${r.target_impact}.` : ""}`}>
              {celulas(r).map((c) => (
                <Cel key={`${c.p}-${c.i}`} p={c.p} i={c.i} marcas={c.marcas} />
              ))}
              <span />
              {[1, 2, 3, 4, 5].map((i) => (
                <span key={i} className="pt-1 text-center text-xs text-muted-foreground" aria-hidden="true">
                  {i}
                </span>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Vertical: probabilidade. Horizontal: impacto.</p>
            <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <Campo t="Antes dos controles" v={String(r.inherent_score)} />
              <Campo t="Hoje" v={`${r.residual_score}, ${LEVEL_LABEL[nivel]}`} />
              <Campo t="Alvo" v={r.target_score != null ? `${r.target_score}${r.target_date ? ` até ${dia(r.target_date)}` : ""}` : "Sem alvo"} />
            </dl>
            {controlesDaFicha(r) && (
              <p className="mt-3 border-t pt-3 text-sm">
                <span className="text-muted-foreground">Controles existentes: </span>
                {controlesDaFicha(r)}
              </p>
            )}
          </Card>

          <div className="space-y-5">
            <Card className="p-5">
              <h2 className="text-lg font-semibold">Resposta: {RESPONSES[r.response]?.toLowerCase() ?? r.response}</h2>
              <p className="mt-2 text-sm">{RESPOSTA_EXPLICADA[r.response]}</p>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <Campo t="Prazo" v={r.due_date ? dia(r.due_date) : "Sem prazo"} />
                <Campo t="Limite aceito" v={limite != null ? String(limite) : "–"} />
                <div>
                  <dt className="text-muted-foreground">Situação</dt>
                  <dd className="mt-0.5 font-medium">
                    {aberto ? situacaoApetite(r.residual_score, limite) : "Encerrado"}
                    <span className={cn("ml-2 rounded-full px-2 py-0.5 text-xs font-semibold", LEVEL_CLASS[nivel])}>{LEVEL_LABEL[nivel]}</span>
                  </dd>
                </div>
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={planoUrl} className={buttonVariants()}>
                  {faltaPlano && equipe ? "Criar plano de ação" : `Ver plano de ação${acoesAbertas ? ` (${acoesAbertas})` : ""}`}
                </Link>
                {tri && (
                  <Link href={`/painel/privacidade/ripd/${tri.id}`} className={buttonVariants({ variant: "outline" })}>
                    Ver a triagem {tri.code}
                  </Link>
                )}
                {equipe && aberto && !encerramento && (
                  <a href="?revisar=1#revisar" className={buttonVariants({ variant: "outline" })}>
                    Mudar resposta
                  </a>
                )}
                {equipe && aberto && fichaFornecedor && !r.risk_owner_id && (
                  <Link href={fichaFornecedor} className={buttonVariants({ variant: "outline" })}>
                    Definir dono
                  </Link>
                )}
              </div>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-muted-foreground">Tratar, aceitar, transferir ou evitar: o que cada uma quer dizer</summary>
                <ul className="mt-2 space-y-1">
                  {Object.entries(RESPOSTA_EXPLICADA).map(([k, t]) => (
                    <li key={k}>{t}</li>
                  ))}
                </ul>
              </details>
              {faltaPlano && (
                <Alert variant="warning" className="mt-3">
                  <span>Sem plano: a resposta é tratar, mas não há nenhuma ação no risco nem num achado ligado a ele.</span>
                </Alert>
              )}
              {aberto && !r.due_date && r.response !== "aceitar" && (
                <Alert variant="warning" className="mt-3">
                  {semFornecedor
                    ? "Sem prazo: este risco foi registrado sem data. Crie uma ação com prazo no plano abaixo."
                    : "Sem prazo: o prazo vem do achado ou do plano de ação do fornecedor. Abra o plano para definir."}
                </Alert>
              )}
              {aberto && r.review_reason ? (
                <Alert variant="warning" className="mt-3">
                  <span className="break-words">Este risco pede nova revisão. {r.review_reason}</span>
                </Alert>
              ) : r.next_review_at && aberto && (revisaoVencida ? (
                <Alert variant="warning" className="mt-3">
                  Revisão vencida desde {dia(r.next_review_at)}. Revise o risco para confirmar a nota e a resposta.
                </Alert>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">Revisar até {dia(r.next_review_at)}.</p>
              ))}
            </Card>

            <Card className="p-5">
              <h2 className="text-lg font-semibold">Histórico</h2>
              <ol className="mt-3 space-y-3">
                {eventos.slice(0, 6).map((e, k) => (
                  <li key={k}>
                    <p className="break-words font-medium">{e.titulo}</p>
                    {e.nota && <p className="break-words text-sm">Motivo: {e.nota}</p>}
                    <p className="text-xs text-muted-foreground">
                      {dia(e.quando)}
                      {quem(e.quem) ? `, ${quem(e.quem)}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
              {r.closure_reason && (
                <p className="mt-3 break-words text-sm text-muted-foreground">
                  Motivo do encerramento: {r.closure_reason}
                  {r.closure_evidence && <span className="block">Prova: {r.closure_evidence}</span>}
                  {provaFinal.map((f) => (
                    <a key={f.id} href={`/evidencia/${f.id}`} className="block text-primary-text underline underline-offset-2">{f.file_name}</a>
                  ))}
                </p>
              )}
              {(canReadAuditLog(role) || r.vendor_id) && (
                <Link
                  href={canReadAuditLog(role) ? `/painel/trilha?registro=${r.id}&periodo=tudo` : `/painel/fornecedores/${r.vendor_id}?aba=historico`}
                  className="mt-3 inline-block text-sm font-medium text-primary-text underline underline-offset-2"
                >
                  Ver tudo
                </Link>
              )}
            </Card>
          </div>
        </div>

        {semFornecedor && (
          <RiskPlan
            riskId={r.id}
            actions={(acoes ?? []) as RemediationAction[]}
            members={(members ?? []) as { user_id: string; display_name: string; is_active: boolean }[]}
            userId={userId}
            isStaff={equipe}
            today={hojeISO()}
            canAdd={equipe && aberto}
            ownerName={dono}
            files={(arquivosData ?? []) as EvidenceFile[]}
            proposals={propostas}
            canDecide={role === "analyst"}
          />
        )}

        <PropostasDoRisco
          riskId={r.id}
          propostas={propostas.filter((p) => p.kind === "acao")}
          nome={(uid) => quem(uid)?.split(",")[0] ?? null}
          userId={userId}
          canDecide={role === "analyst"}
          canPropose={aberto && r.risk_owner_id === userId}
          hoje={hojeISO()}
        />

        {equipe && aberto && !encerramento && (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Card id="revisar" className="scroll-mt-6 p-5">
              <details open={sp.revisar === "1"}>
                <summary className="cursor-pointer text-lg font-semibold">Revisar o risco</summary>
                <p className="mt-2 text-sm text-muted-foreground">
                  Notas antes e depois dos controles, alvo, categoria e resposta. Queda de dois níveis, de mais de 8 pontos ou que põe o risco dentro do limite aceito vira pedido para o CISO ou o comitê aprovar. Para aceitar o risco, use o aceite com alçada.
                </p>
                <ActionForm action={reviewRiskFromSheet.bind(null, r.id)} className="mt-4 space-y-4">
                  <fieldset className="grid grid-cols-2 gap-3">
                    <legend className="mb-1 text-sm font-medium">Antes dos controles (P × I)</legend>
                    <Numero name="likelihood" label="Probabilidade" v={r.likelihood} />
                    <Numero name="impact" label="Impacto" v={r.impact} />
                  </fieldset>
                  <fieldset className="grid grid-cols-2 gap-3">
                    <legend className="mb-1 text-sm font-medium">Hoje (P × I, até o de antes)</legend>
                    <Numero name="residual_likelihood" label="Probabilidade" v={r.residual_likelihood} />
                    <Numero name="residual_impact" label="Impacto" v={r.residual_impact} />
                  </fieldset>
                  <fieldset className="grid grid-cols-3 gap-3">
                    <legend className="mb-1 text-sm font-medium">Alvo (opcional)</legend>
                    <Numero name="target_likelihood" label="Probabilidade" v={r.target_likelihood} opcional max={r.likelihood} />
                    <Numero name="target_impact" label="Impacto" v={r.target_impact} opcional max={r.impact} />
                    <div>
                      <Label htmlFor="target_date">Até</Label>
                      <Input id="target_date" name="target_date" type="date" defaultValue={r.target_date ?? ""} />
                    </div>
                  </fieldset>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="category">Categoria</Label>
                      <Select id="category" name="category" defaultValue={r.category in ACTIVE_RISK_CATEGORIES ? r.category : ""}>
                        {!(r.category in ACTIVE_RISK_CATEGORIES) && <option value="">{RISK_CATEGORIES[r.category]} (manter)</option>}
                        {Object.entries(ACTIVE_RISK_CATEGORIES).map(([k, l]) => (
                          <option key={k} value={k}>{l}</option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="response">Resposta</Label>
                      <Select id="response" name="response" defaultValue={r.response === "aceitar" ? "" : r.response}>
                        {r.response === "aceitar" && <option value="">Aceitar (manter)</option>}
                        <option value="tratar">Tratar</option>
                        <option value="evitar">Evitar</option>
                        <option value="transferir">Transferir</option>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="note">O que mudou</Label>
                    <Textarea id="note" name="note" required minLength={10} maxLength={1000} rows={2} placeholder="Ex.: o fornecedor ativou MFA; a probabilidade caiu de 4 para 2." />
                    <p className="mt-1 text-xs text-muted-foreground">Vai para a trilha de auditoria.</p>
                  </div>
                  <Button type="submit">Registrar revisão</Button>
                </ActionForm>
              </details>
            </Card>

            <Card id="encerrar" className="scroll-mt-6 p-5">
              <details open={sp.encerrar === "1"}>
                <summary className="cursor-pointer text-lg font-semibold">Encerrar o risco</summary>
                <p className="mt-2 text-sm text-muted-foreground">
                  Quando o risco deixou de existir. Precisa de motivo e de prova, e só vale depois das mesmas assinaturas do aceite: o dono do risco e, conforme a nota, o CISO ou o comitê.
                </p>
                {queda ? (
                  <Alert variant="warning" className="mt-3">Há um pedido para baixar a nota. Ele precisa ser decidido antes do encerramento.</Alert>
                ) : (
                  <CloseRiskForm vendorId={r.vendor_id} riskId={r.id} fromSheet wide />
                )}
              </details>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function Numero({ name, label, v, opcional = false, max = 5 }: { name: string; label: string; v: number | null; opcional?: boolean; max?: number }) {
  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type="number" min={1} max={max} required={!opcional} defaultValue={v ?? ""} />
    </div>
  );
}

function Campo({ t, v }: { t: string; v: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{t}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">{v}</dd>
    </div>
  );
}

function Cel({ p, i, marcas }: { p: number; i: number; marcas: string[] }) {
  return (
    <>
      {i === 1 && (
        <span className="flex items-center justify-center text-xs text-muted-foreground" aria-hidden="true">
          {p}
        </span>
      )}
      <span
        aria-hidden="true"
        className={cn(
          "flex h-11 items-center justify-center rounded-md text-center text-xs font-semibold leading-tight",
          CELL_CLASS[riskLevel(p * i)],
          marcas.length > 0 && "border-2 border-foreground",
        )}
      >
        {marcas.join(" · ")}
      </span>
    </>
  );
}
