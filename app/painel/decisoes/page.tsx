import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Scale } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { Abas } from "@/components/ui/abas";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { DECISION_STATUS, DOMAIN, LEVEL_LABEL, ROLE_LABEL, VERDICT_CLASS, VERDICT_EXTRA_LABEL, type RiskLevel } from "@/lib/vendors/labels";
import { agrupar, comQuem, haQuanto, podeAprovar, prazoVencimento, soComite, venceEm, type LinhaDecisao } from "@/lib/vendors/decisoes";
import { dia, diaHora, hojeISO, somarMeses } from "@/lib/datas";
import { isReadOnlyRole } from "@/lib/rbac";
import { DecisionContext } from "@/components/vendors/decision-context";
import { motivoDoVeto } from "@/lib/vendors/decision-sheet";
import { CAUSA_TEXTO } from "@/lib/vendors/decision-sheet";
import { motivosTexto, QUADRO_VAZIO, validadePrevista, seloVeredito, type QuadroDecisao } from "@/lib/vendors/quadro-decisao";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";
import { decideException } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Decisões" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Omit<LinhaDecisao, "vendor_name" | "is_critical" | "tier"> & {
  final_score: number | null;
  grade: string | null;
  justification: string;
  approval_note: string | null;
  approval_reasons: string[] | null;
  vendors: { name: string; is_critical: boolean; tier: number | null } | { name: string; is_critical: boolean; tier: number | null }[] | null;
};

type Foto = {
  blockers: { code: string; title: string; reason: string }[] | null;
  domain_floors: { domain: string; score: number; effect?: string }[] | null;
  verdicts: Record<string, { label: string; min?: number }> | null;
};

/** 098: achado da avaliação com as exceções decididas por CISO ou comitê. */
type AchadoExcecao = {
  id: string;
  title: string;
  severity: RiskLevel;
  status: string;
  is_blocker: boolean;
  severity_reason: string | null;
  closure_note: string | null;
  finding_events: { kind: string; before: { severity?: RiskLevel }; note: string; created_by: string; created_at: string }[] | null;
};

/**
 * Decisões (UX-8, item 19; página 4 do desenho). Lida com a sessão da pessoa: a RLS de
 * vendor_decisions decide o que aparece. Aprovar e recusar vão para o approve_vendor_decision,
 * que confere papel, MFA e segregação de funções de novo.
 */
export default async function DecisoesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, userId, name, role } = await requireStaff();
  const hoje = hojeISO();

  const { data, error } = await supabase
    .from("vendor_decisions")
    .select(
      "id, vendor_id, assessment_id, status, verdict, computed_verdict, is_exception, decided_by, decided_at, valid_until, exception_valid_until, final_score, grade, justification, approval_note, approval_reasons, vendors(name, is_critical, tier)",
    )
    .order("decided_at", { ascending: false })
    .limit(500);
  if (error) console.error("[decisoes] list", error.message);
  const rows = ((data ?? []) as unknown as Row[]).map((r) => {
    const v = Array.isArray(r.vendors) ? r.vendors[0] : r.vendors;
    return { ...r, vendor_name: v?.name ?? "Fornecedor", is_critical: !!v?.is_critical, tier: v?.tier ?? null };
  });
  const g = agrupar(rows, role, userId, hoje);
  const aprova = role === "ciso" || role === "committee";
  const byId = new Map(rows.map((r) => [r.id, r]));
  const sel = (UUID.test(sp.d ?? "") ? g.esperando.concat(g.comOutros).find((d) => d.id === sp.d) : undefined) ?? g.esperando[0] ?? g.comOutros[0];
  const selRow = sel ? byId.get(sel.id) : undefined;

  // Detalhe do pedido escolhido: o fornecedor inteiro (099), os bloqueios da foto e o nome de quem pediu.
  const [{ data: ctx, error: ctxErr }, { data: members }, { data: exData }, { data: foto }] = selRow
    ? await Promise.all([
        supabase.rpc("decision_context", { p_assessment: selRow.assessment_id }),
        supabase.rpc("list_members"),
        // 098: bloqueio nasce crítico; se não está crítico e aberto (ou corrigido), alguém decidiu isso.
        supabase
          .from("findings")
          .select("id, title, severity, status, is_blocker, severity_reason, closure_note, finding_events(kind, before, after, note, created_by, created_at)")
          .eq("assessment_id", selRow.assessment_id),
        supabase
          .from("vendor_decisions")
          .select("blockers:snapshot->blockers, domain_floors:snapshot->domain_floors, verdicts:snapshot->config->verdicts")
          .eq("id", selRow.id)
          .maybeSingle(),
      ])
    : [{ data: null, error: null }, { data: [] }, { data: [] }, { data: null }];
  if (ctxErr) console.error("[decisoes] context", ctxErr.message);
  const quadro = (ctx as QuadroDecisao | null) ?? QUADRO_VAZIO;
  // 101: a decisão pode acabar antes, no último prazo do plano ou no primeiro aceite a vencer.
  const previsao = sel && quadro.validity ? validadePrevista(quadro.validity, { exigePlano: sel.verdict === "condicional_a", vetado: sel.verdict === "vetado" }, hoje) : null;
  const f0 = foto as unknown as Foto | null;
  const veto = selRow && f0 ? motivoDoVeto({ computed_verdict: selRow.computed_verdict, blockers: f0.blockers ?? [], domain_floors: f0.domain_floors ?? [], config: { verdicts: f0.verdicts ?? undefined } }, selRow.final_score, DOMAIN) : null;
  const porque = selRow ? (selRow.approval_reasons ?? (selRow.is_exception ? ["veredito"] : [])) : [];
  // Risco que passou do limite depois do pedido: a assinatura simples não cobre, e o banco recusa.
  const mudou = !!selRow && !selRow.is_exception && quadro.risks_above.length > 0;
  // Achado de bloqueio rebaixado ou descartado, e toda exceção de CISO ou comitê: quem aprova a decisão precisa ver.
  const rebaixados = ((exData ?? []) as unknown as AchadoExcecao[])
    .map((f) => ({ ...f, ex: (f.finding_events ?? []).filter((e) => e.kind === "excecao").sort((a, b) => b.created_at.localeCompare(a.created_at))[0] }))
    .filter((f) => f.ex || (f.is_blocker && (f.severity !== "critico" || f.status === "descartado")));
  const nomeDe = (id?: string) => ((members ?? []) as { user_id: string; display_name: string }[]).find((m) => m.user_id === id)?.display_name;
  const quemPediu = ((members ?? []) as { user_id: string; display_name: string }[]).find((m) => m.user_id === selRow?.decided_by)?.display_name;

  const curto = (k: string) => (VERDICT_EXTRA_LABEL[k] ?? LABEL[k] ?? k).split(" (")[0];
  const ficha = (d: { vendor_id: string; id: string }) => `/painel/fornecedores/${d.vendor_id}/decisoes/${d.id}`;

  const esperando = (
    <div className="grid items-start gap-4 lg:grid-cols-5">
      <Card className="p-5 lg:col-span-2">
        <h2 className="font-semibold">Pedidos esperando</h2>
        {g.esperando.length === 0 && g.comOutros.length === 0 ? (
          <EmptyState icon={Scale} title="Nenhum pedido esperando" description="Quando uma decisão do analista precisar de outra pessoa, ela aparece aqui." />
        ) : (
          <>
            <ul className="mt-3 space-y-2">
              {g.esperando.map((d) => (
                <li key={d.id}>
                  <PedidoLink d={d} ativo={d.id === sel?.id} hoje={hoje} curto={curto} />
                </li>
              ))}
            </ul>
            {g.esperando.length === 0 && aprova && <p className="mt-3 text-sm text-muted-foreground">Nenhum pedido que você possa aprovar.</p>}
            {g.comOutros.length > 0 && (
              <>
                <h3 className="mt-4 text-sm font-medium">Com outra pessoa</h3>
                <ul className="mt-2 space-y-2">
                  {g.comOutros.map((d) => (
                    <li key={d.id}>
                      <PedidoLink d={d} ativo={d.id === sel?.id} hoje={hoje} curto={curto} extra={comQuem(d, userId)} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Vem para cá a decisão mais branda que a calculada, com risco acima do limite, de fornecedor Tier 1 ou crítico. O veto vale na hora.</p>
      </Card>

      {sel && selRow && (
        <Card className="p-5 lg:col-span-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {sel.vendor_name}
              {sel.tier && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">Tier {sel.tier}</span>}
              {sel.is_critical && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">Fornecedor crítico</span>}
            </h2>
            <Link href={ficha(sel)} className="text-sm font-medium text-primary-text underline underline-offset-2">Ver a ficha da decisão</Link>
          </div>
          <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-3">
            <Campo t="Calculado pela regra" v={curto(sel.computed_verdict)} />
            <Campo t="Pedido do analista" v={curto(sel.verdict)} />
            <Campo t="Nota" v={selRow.final_score == null ? "Sem nota" : `${selRow.final_score} de 100${selRow.grade ? `, conceito ${selRow.grade}` : ""}`} />
            <div className="sm:col-span-3">
              <dt className="text-muted-foreground">Motivo do pedido</dt>
              <dd className="mt-0.5 whitespace-pre-wrap break-words font-medium">{selRow.justification}</dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-muted-foreground">Por que pede assinatura</dt>
              <dd className="mt-0.5 font-medium">{porque.length > 0 ? `Porque ${motivosTexto(porque)}.` : "–"}</dd>
            </div>
            {veto && (
              <div className="sm:col-span-3">
                <dt className="text-muted-foreground">Por que o cálculo vetou</dt>
                <dd className="mt-0.5 break-words font-medium">{veto.charAt(0).toUpperCase() + veto.slice(1)}.</dd>
                {(f0?.blockers?.length ?? 0) > 0 && (
                  <dd className="mt-1">
                    <ul className="list-disc pl-5">{f0!.blockers!.map((x) => <li key={x.code} className="break-words">{x.code}: {x.reason}</li>)}</ul>
                  </dd>
                )}
              </div>
            )}
            {rebaixados.length > 0 && (
              <div className="sm:col-span-3">
                <dt className="text-muted-foreground">Achados rebaixados ou descartados por exceção</dt>
                <dd className="mt-1">
                  <ul className="space-y-2">
                    {rebaixados.map((f) => (
                      <li key={f.id} className="break-words rounded-md border border-warning/40 px-3 py-2">
                        <span className="font-medium">{f.title}</span>
                        <span className="block text-muted-foreground">
                          {f.is_blocker ? "Controle de bloqueio. " : ""}
                          {f.status === "descartado"
                            ? "Descartado"
                            : `De ${LEVEL_LABEL[f.ex?.before.severity ?? "critico"]} para ${LEVEL_LABEL[f.severity]}`}
                          {f.ex && ` por ${nomeDe(f.ex.created_by) ?? "alguém da equipe"}, em ${dia(f.ex.created_at)}`}.{" "}
                          {f.ex?.note ?? (f.status === "descartado" ? f.closure_note : f.severity_reason)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
            <Campo t="Quem pediu" v={sel.decided_by === userId ? "Você" : (quemPediu ?? "–")} />
            <Campo t="Quando" v={diaHora(sel.decided_at)} />
          </dl>

          <div className="mt-5 border-t pt-4">
            {ctxErr ? <p className="text-sm text-destructive">Não deu para carregar os riscos e achados do fornecedor. Abra a ficha antes de decidir.</p> : <DecisionContext q={quadro} vendorId={sel.vendor_id} />}
          </div>

          <div className="mt-5 border-t pt-4">
            {podeAprovar(sel, role, userId) ? (
              <ActionForm action={decideException.bind(null, sel.id)} className="space-y-3">
                <h3 className="font-semibold">Sua decisão</h3>
                <div className="space-y-1">
                  <Label htmlFor="note">Justificativa (mín. 10 caracteres, vale para aprovar ou recusar)</Label>
                  <Textarea id="note" name="note" required minLength={10} maxLength={1000} rows={3} />
                </div>
                {sel.is_exception && <div className="space-y-1">
                  <Label htmlFor="valid_until">Válida até</Label>
                  <Input
                    id="valid_until"
                    name="valid_until"
                    type="date"
                    min={amanha(hoje)}
                    max={somarMeses(hoje, 12)}
                    defaultValue={somarMeses(hoje, 6)}
                    aria-describedby="valid-hint"
                    className="w-48"
                  />
                  <p id="valid-hint" className="text-xs text-muted-foreground">No máximo 12 meses. Só vale para aprovar.{previsao && previsao.causa !== "ciclo" && ` A decisão acaba antes se chegar primeiro: ${CAUSA_TEXTO[previsao.causa]}, em ${dia(previsao.ate)}.`}</p>
                </div>}
                {mudou && (
                  <p className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
                    Um risco passou do limite depois deste pedido. A assinatura simples não cobre isso: recuse com o motivo, e o analista pede a exceção.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {!mudou && <ConfirmSubmit
                    label={sel.is_exception ? "Aprovar exceção" : "Assinar decisão"}
                    title={sel.is_exception ? `Aprovar a exceção: ${sel.vendor_name}?` : `Assinar a decisão: ${sel.vendor_name}?`}
                    consequence={sel.is_exception ? `A decisão "${curto(sel.verdict)}" entra em vigor até a data escolhida. O calculado é "${curto(sel.computed_verdict)}". Sua aprovação fica na trilha e não pode ser desfeita.` : `A decisão "${curto(sel.verdict)}" entra em vigor agora e vale até ${previsao ? `${dia(previsao.ate)} (${CAUSA_TEXTO[previsao.causa]})` : "a próxima reavaliação"}. Sua assinatura fica na trilha e não pode ser desfeita.`}
                    confirmLabel={sel.is_exception ? "Aprovar exceção" : "Assinar decisão"}
                    name="decisao"
                    value="aprovar"
                  />}
                  <ConfirmSubmit
                    variant="outline"
                    label="Recusar com motivo"
                    title={`Recusar o pedido: ${sel.vendor_name}?`}
                    consequence="A decisão pedida não entra em vigor e o analista precisa registrar outra. A recusa e o motivo ficam na trilha e não podem ser desfeitos."
                    confirmLabel="Recusar pedido"
                    confirmVariant="destructive"
                    name="decisao"
                    value="recusar"
                  />
                </div>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted-foreground">
                {comQuem(sel, userId)}. {sel.decided_by === userId ? "Segregação de funções: quem decidiu não assina a própria decisão." : soComite(sel) && role === "ciso" ? "Fornecedor crítico, hoje ou quando a decisão foi pedida: só o comitê assina." : ""}
              </p>
            )}
          </div>
        </Card>
      )}
    </div>
  );

  const tabela = (lista: (typeof rows)[number][], vazio: string, legenda: string, venc = false) =>
    lista.length === 0 ? (
      <Card className="p-5">
        <EmptyState icon={Scale} title={vazio} />
      </Card>
    ) : (
      <Card className="rola-x relative overflow-x-auto p-0">
        <table className="w-full text-sm">
          <caption className="sr-only">{legenda}</caption>
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">Fornecedor</th>
              <th scope="col" className="px-4 py-2 font-medium">Decidido</th>
              <th scope="col" className="px-4 py-2 font-medium">Calculado</th>
              <th scope="col" className="px-4 py-2 font-medium">{venc ? "Vence" : "Situação"}</th>
              <th scope="col" className="px-4 py-2 font-medium">Data</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((d) => {
              const v = venceEm(d);
              return (
                <tr key={d.id} className="border-b last:border-0">
                  <td className="px-4 py-2">
                    <Link href={ficha(d)} className="font-medium text-primary-text underline-offset-2 hover:underline">{d.vendor_name}</Link>
                    {d.tier && <span className="text-xs text-muted-foreground"> · Tier {d.tier}</span>}
                  </td>
                  <td className="px-4 py-2">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", seloVeredito(d.status, "").neutro ? "bg-muted text-foreground" : VERDICT_CLASS[d.verdict])}>{seloVeredito(d.status, curto(d.verdict)).texto}</span>
                    {d.is_exception && <span className="ml-1 text-xs text-muted-foreground">exceção</span>}
                  </td>
                  <td className="px-4 py-2">{curto(d.computed_verdict)}</td>
                  <td className="px-4 py-2">{venc && v ? prazoVencimento(v, hoje) : d.status === "vigente" ? (v ? `Vale até ${dia(v)}` : "Vigente") : DECISION_STATUS[d.status] ?? d.status}</td>
                  <td className="px-4 py-2 tabular-nums">{venc && v ? dia(v) : dia(d.decided_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    );

  const paineis: Record<string, ReactNode> = {
    esperando,
    vigentes: tabela(g.vigentes, "Nenhuma decisão vigente", "Decisões vigentes"),
    vencem: (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Decisões e exceções que vencem nos próximos 60 dias. Ao vencer, o fornecedor precisa de reavaliação e de uma decisão nova.</p>
        {tabela(g.vencem, "Nada vence nos próximos 60 dias", "Decisões que vencem em 60 dias", true)}
      </div>
    ),
    historico: tabela(g.historico, "Nenhuma decisão substituída, recusada ou vencida", "Histórico de decisões"),
  };

  return (
    <AppShell active="/painel/decisoes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Decisões" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Decisões</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tudo o que foi decidido sobre fornecedores e o que espera {aprova ? "a sua aprovação" : "aprovação"}.
            {isReadOnlyRole(role) && " Você vê sem poder alterar."}
          </p>
        </div>
        <FlashMessage ok={sp.ok} />
        {/* key: depois de aprovar ou recusar, a ação manda para outra aba; sem remontar, a aba aberta não mudaria. */}
        <Abas
          key={`${sp.aba ?? ""}-${sp.d ?? ""}`}
          label="Decisões"
          inicial={sp.aba ?? "esperando"}
          abas={[
            { id: "esperando", label: aprova ? "Esperando você" : "Esperando aprovação", count: g.esperando.length },
            { id: "vigentes", label: "Vigentes", count: g.vigentes.length },
            { id: "vencem", label: "Vencem em 60 dias", count: g.vencem.length },
            { id: "historico", label: "Histórico" },
          ]}
          paineis={paineis}
        />
      </div>
    </AppShell>
  );
}

const LABEL: Record<string, string> = {
  aprovado: "Aprovado",
  condicional_b: "Condicional B",
  condicional_a: "Condicional A",
  vetado: "Vetado",
};

function amanha(hoje: string): string {
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function Campo({ t, v }: { t: string; v: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{t}</dt>
      <dd className="mt-0.5 font-medium">{v}</dd>
    </div>
  );
}

function PedidoLink({
  d,
  ativo,
  hoje,
  curto,
  extra,
}: {
  d: LinhaDecisao;
  ativo: boolean;
  hoje: string;
  curto: (k: string) => string;
  extra?: string;
}) {
  return (
    <Link
      href={`?aba=esperando&d=${d.id}`}
      aria-current={ativo ? "true" : undefined}
      className={cn("block rounded-lg border p-3 text-sm", ativo ? "border-primary bg-primary/10" : "hover:bg-muted")}
    >
      <span className="block font-medium">{d.vendor_name}</span>
      <span className="block text-xs text-muted-foreground">
        {d.tier ? `Tier ${d.tier}. ` : ""}
        {haQuanto(hojeISO(new Date(d.decided_at)), hoje)}
        {extra ? `. ${extra}` : ""}
      </span>
      <span className="block text-xs text-muted-foreground">
        {d.is_exception ? "Exceção" : "Assinatura"}. {d.computed_verdict === d.verdict ? curto(d.verdict) : `De ${curto(d.computed_verdict)} para ${curto(d.verdict)}`}
      </span>
    </Link>
  );
}
