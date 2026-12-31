import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Abas } from "@/components/ui/abas";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { APPROVAL_LEVEL, LEVEL_CLASS, LEVEL_LABEL, ROLE_LABEL, riskLevel } from "@/lib/vendors/labels";
import { ABAS_ACEITES, abasDoAceite, contar, passaDoPrazo, SITUACAO_ACEITE, venceLogo, type AbaAceites, type AceiteLista } from "@/lib/riscos/aceites";
import { cn } from "@/lib/utils";
import { dia, diaHora, hojeISO } from "@/lib/datas";
import { LogoutButton } from "../../LogoutButton";
import { assinarAceite } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Aceites de risco" };

type Pending = { acceptance_id: string; level: string; risk_id: string; vendor_id: string | null };

type Row = AceiteLista & {
  risk_id: string;
  justification: string;
  compensating_controls: string | null;
  requested_by: string | null;
  created_at: string;
  decided_at: string | null;
  decision_note: string | null;
  required_levels: string[];
  above_appetite: boolean;
  vendor_risks: {
    title: string;
    residual_score: number;
    due_date: string | null;
    vendor_id: string | null;
    source_ref: string | null;
    risk_owner_id: string | null;
    vendors: { name: string } | null;
  } | null;
  risk_acceptance_letters: { id: string } | { id: string }[] | null;
};

type Sig = { acceptance_id: string; level: string; decision: string; note: string | null; approver_id: string | null; decided_at: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AceitesPage({ searchParams }: { searchParams: Promise<{ aba?: string; id?: string; ok?: string }> }) {
  const sp = await searchParams;
  const { supabase, name, role, userId } = await requireStaff();
  const hoje = hojeISO();

  // O banco decide o que esta pessoa pode assinar (papel, dono do risco, segregação de funções).
  const [{ data: queue }, { data: allData, error: allErr }, { data: memberData }] = await Promise.all([
    supabase.rpc("my_pending_approvals"),
    supabase
      .from("risk_acceptances")
      .select(
        "id, risk_id, status, valid_until, justification, compensating_controls, requested_by, created_at, decided_at, decision_note, required_levels, above_appetite, vendor_risks(title, residual_score, due_date, vendor_id, source_ref, risk_owner_id, vendors(name)), risk_acceptance_letters(id)",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.rpc("list_members"),
  ]);
  if (allErr) console.error("[aceites] lista", allErr.message);
  const fila = (queue ?? []) as Pending[];
  const naFila = new Set(fila.map((p) => p.acceptance_id));
  const all = (allData ?? []) as unknown as Row[];
  const members = (memberData ?? []) as { user_id: string; display_name: string }[];
  const nome = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name ?? null;
  const n = contar(all, hoje, naFila);

  // Aba inicial: a pedida, senão a da fila, senão Vigentes. O aceite aberto à direita vem de ?id=.
  const pedida = ABAS_ACEITES.find((a) => a.id === sp.aba)?.id;
  const escolhido = UUID.test(sp.id ?? "") ? all.find((a) => a.id === sp.id) : undefined;
  const inicial: AbaAceites = pedida ?? (escolhido ? abasDoAceite(escolhido, hoje)[0] : all.some((a) => a.status === "pendente") ? "espera" : "vigentes");
  const daAba = (aba: AbaAceites) =>
    all
      .filter((a) => abasDoAceite(a, hoje).includes(aba))
      // Na fila da pessoa primeiro; depois o que vence antes.
      .sort((x, y) => Number(naFila.has(y.id)) - Number(naFila.has(x.id)) || (aba === "historico" ? 0 : x.valid_until.localeCompare(y.valid_until)));
  const aberto = escolhido ?? daAba(inicial)[0];

  // Assinaturas e apetite só do aceite aberto.
  const [{ data: sigData }, { data: regData }] = aberto
    ? await Promise.all([
        supabase.from("acceptance_approvals").select("acceptance_id, level, decision, note, approver_id, decided_at").eq("acceptance_id", aberto.id),
        supabase.from("risk_register").select("appetite").eq("id", aberto.risk_id).maybeSingle(),
      ])
    : [{ data: [] }, { data: null }];
  const sigs = (sigData ?? []) as Sig[];
  const limite = (regData as { appetite: number | null } | null)?.appetite ?? null;

  // 058 (C2.1): quedas grandes de risco esperam o CISO ou o comitê. A RLS limita aos riscos do escopo.
  const { data: dropData } =
    role === "ciso" || role === "committee"
      ? await supabase
          .from("risk_review_requests")
          .select("id, risk_id, before_residual, res_likelihood, res_impact, requested_at, vendor_risks(title, vendor_id)")
          .eq("status", "pendente")
          .order("requested_at")
      : { data: [] };
  const drops = (dropData ?? []) as unknown as {
    id: string;
    risk_id: string;
    before_residual: number;
    res_likelihood: number;
    res_impact: number;
    requested_at: string;
    vendor_risks: { title: string; vendor_id: string | null } | null;
  }[];

  // 097 (R1): encerramentos que esperam a assinatura desta pessoa (dono, CISO ou comitê).
  const { data: closingQueue } = await supabase.rpc("my_pending_risk_closures");
  const closingIds = [...new Set(((closingQueue ?? []) as { request_id: string }[]).map((c) => c.request_id))];
  const { data: closingData } = closingIds.length
    ? await supabase.from("risk_closure_requests").select("id, risk_id, residual_score, requested_at, vendor_risks(title)").in("id", closingIds).order("requested_at")
    : { data: [] };
  const closings = (closingData ?? []) as unknown as { id: string; risk_id: string; residual_score: number; requested_at: string; vendor_risks: { title: string } | null }[];

  // Sem ponto final no nome ("S.A."), para a frase seguinte não sair com "..".
  const origem = (a: Row) =>
    (a.vendor_risks?.vendors?.name ?? (a.vendor_risks?.source_ref ? `Privacidade, ${a.vendor_risks.source_ref}` : "Sem fornecedor")).replace(/\.$/, "");

  const lista = (aba: AbaAceites) => {
    const itens = daAba(aba);
    if (itens.length === 0) {
      const vazio: Record<AbaAceites, string> = {
        espera: "Nenhum pedido de aceite em aberto.",
        vigentes: "Nenhum aceite vigente.",
        vencem: "Nenhum aceite vence nos próximos 30 dias.",
        historico: "Nada no histórico ainda.",
      };
      return <p className="text-sm text-muted-foreground">{vazio[aba]}</p>;
    }
    return (
      <ul className="space-y-2">
        {itens.map((a) => {
          const atual = aberto?.id === a.id;
          return (
            <li key={a.id}>
              {/* <a> e não Link: a mesma rota com outro ?id= precisa abrir o aceite à direita. */}
              <a
                href={`?aba=${aba}&id=${a.id}`}
                aria-current={atual ? "true" : undefined}
                className={cn(
                  "block rounded-lg border p-3 text-sm hover:bg-muted/50",
                  atual && "border-primary bg-primary/10 hover:bg-primary/10",
                )}
              >
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {a.vendor_risks?.title ?? "Risco"}
                  {naFila.has(a.id) && <Badge variant="warning">Falta você</Badge>}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {origem(a)}.{" "}
                  {a.status === "pendente"
                    ? `Pedido em ${dia(a.created_at)}`
                    : a.status === "aprovado"
                      ? `Até ${dia(a.valid_until)}${venceLogo(a, hoje) ? ", vence em breve" : ""}`
                      : `${SITUACAO_ACEITE[a.status]}${a.decided_at ? ` em ${dia(a.decided_at)}` : ""}`}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    );
  };

  const detalhe = aberto && (() => {
    const r = aberto.vendor_risks;
    const lvl = riskLevel(r?.residual_score ?? 0);
    const letter = Array.isArray(aberto.risk_acceptance_letters) ? aberto.risk_acceptance_letters[0] : aberto.risk_acceptance_letters;
    const minhaVez = fila.find((p) => p.acceptance_id === aberto.id)?.level;
    return (
      <Card className="space-y-5 p-5" aria-labelledby="aceite-titulo">
        <div>
          <h2 id="aceite-titulo" className="text-lg font-semibold">
            <Link href={`/painel/riscos/${aberto.risk_id}`} className="hover:underline">{r?.title ?? "Risco"}</Link>
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {origem(aberto)}. {SITUACAO_ACEITE[aberto.status]}
            {aberto.above_appetite && " · acima do apetite"}.
          </p>
        </div>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Risco hoje</dt>
            <dd className="mt-0.5">
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_CLASS[lvl])}>
                {r?.residual_score}, {LEVEL_LABEL[lvl]}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Limite aceito</dt>
            <dd className="mt-0.5 font-medium">{limite ?? "Sem apetite definido"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{aberto.status === "pendente" ? "Validade pedida" : "Validade"}</dt>
            <dd className="mt-0.5 font-medium tabular-nums">{dia(aberto.valid_until)}</dd>
          </div>
          {passaDoPrazo(aberto.valid_until, r?.due_date ?? null) && (aberto.status === "pendente" || aberto.status === "aprovado") && (
            <div className="rounded-md border border-warning/40 bg-warning/5 p-3 sm:col-span-3">
              <dt className="font-medium">O aceite passa do prazo de tratamento</dt>
              <dd className="mt-0.5">O prazo do risco é {dia(r!.due_date!)}, e o tratamento continua devido nessa data.</dd>
            </div>
          )}
          <div className="sm:col-span-3">
            <dt className="text-muted-foreground">Motivo</dt>
            <dd className="mt-0.5 font-medium">{aberto.justification}</dd>
          </div>
          <div className="sm:col-span-3">
            <dt className="text-muted-foreground">O que reduz o risco até lá</dt>
            <dd className="mt-0.5 font-medium">{aberto.compensating_controls || "Não informado no pedido."}</dd>
          </div>
          <div className="sm:col-span-3">
            <dt className="text-muted-foreground">Pedido</dt>
            <dd className="mt-0.5">{nome(aberto.requested_by) ?? "Carga de demonstração"}, em {diaHora(aberto.created_at)}</dd>
          </div>
        </dl>

        <section aria-labelledby="assinaturas" className="border-t pt-4">
          <h3 id="assinaturas" className="font-semibold">Assinaturas</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Baixo e moderado: dono do risco. Alto: dono e CISO. Crítico, fornecedor crítico ou acima do apetite: dono e comitê. Quem
            registrou o risco ou pediu o aceite não assina, e ninguém assina dois níveis. O banco garante as regras.
          </p>
          <ol className="mt-3 divide-y">
            {aberto.required_levels.map((level) => {
              const sig = sigs.find((s) => s.level === level);
              const quem = level === "owner" ? nome(r?.risk_owner_id ?? null) : null;
              return (
                <li key={level} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-medium">{APPROVAL_LEVEL[level]}</p>
                    <p className="text-xs text-muted-foreground">
                      {sig ? nome(sig.approver_id) ?? "–" : quem ?? (level === "owner" ? "Dono do risco" : APPROVAL_LEVEL[level])}
                      {sig?.note && `: "${sig.note}"`}
                    </p>
                  </div>
                  <p className={cn("text-right text-sm", minhaVez === level && "font-semibold")}>
                    {sig
                      ? `${sig.decision === "aprovado" ? "Assinou" : "Recusou"} em ${diaHora(sig.decided_at)}`
                      : aberto.status !== "pendente"
                        ? "Não assinou"
                        : minhaVez === level
                          ? "Falta você"
                          : "Aguardando"}
                  </p>
                </li>
              );
            })}
          </ol>

          {aberto.status === "pendente" && minhaVez && (
            <ActionForm action={assinarAceite.bind(null, aberto.id, minhaVez)} className="mt-2 space-y-3">
              <div className="space-y-2">
                <Label htmlFor="note">Nota {minhaVez === "owner" ? "do dono do risco" : minhaVez === "ciso" ? "do CISO" : "do comitê"}</Label>
                <Textarea id="note" name="note" rows={3} maxLength={1000} aria-describedby="note-ajuda" />
                <p id="note-ajuda" className="text-xs text-muted-foreground">Opcional para assinar; para recusar, escreva o motivo (mínimo 10 caracteres). Vai para a trilha de auditoria.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" name="decision" value="aprovado">Assinar o aceite</Button>
                <Button type="submit" name="decision" value="rejeitado" variant="outline">Recusar com motivo</Button>
              </div>
            </ActionForm>
          )}
          {aberto.status === "pendente" && !minhaVez && (
            <p className="mt-2 text-sm text-muted-foreground">Este pedido não espera a sua assinatura.</p>
          )}
          {aberto.decision_note && aberto.status !== "pendente" && (
            <p className="mt-2 text-sm">
              <span className="text-muted-foreground">Nota da decisão: </span>
              {aberto.decision_note}
            </p>
          )}
          {letter && (
            <Link href={`/painel/riscos/aceites/${aberto.id}/carta`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
              Ver a carta de aceite
            </Link>
          )}
        </section>
      </Card>
    );
  })();

  const painel = (aba: AbaAceites) => (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card className="h-fit space-y-3 p-5">
        <h2 className="font-semibold">{aba === "espera" ? "Pedidos" : ABAS_ACEITES.find((a) => a.id === aba)?.label}</h2>
        {lista(aba)}
      </Card>
      {/* O detalhe só vai na aba aberta, para não repetir o formulário (ids) nas abas escondidas. */}
      {aba === inicial ? detalhe || <Card className="p-5 text-sm text-muted-foreground">Escolha um aceite na lista.</Card> : (
        <Card className="h-fit p-5 text-sm text-muted-foreground">Escolha um aceite na lista para ver o risco, o motivo e as assinaturas.</Card>
      )}
    </div>
  );

  return (
    <AppShell active="/painel/riscos/aceites" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Riscos", href: "/painel/riscos" }, { label: "Aceites de risco" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Aceites de risco</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Riscos que a empresa decide manter, por tempo limitado. Cada aceite aprovado gera uma carta congelada com hash, que serve de evidência
            para auditoria.
          </p>
        </div>
        <FlashMessage ok={sp.ok} />

        {drops.length > 0 && (
          <Card className="space-y-2 p-5">
            <h2 className="font-semibold">Quedas de risco esperando você</h2>
            <p className="text-sm text-muted-foreground">Notas que caem dois níveis, mais de 8 pontos ou para dentro do limite aceito. O risco só muda depois da sua aprovação.</p>
            <ul className="space-y-1 text-sm">
              {drops.map((d) => (
                <li key={d.id}>
                  {/* 097: a decisão fica na ficha do risco, que existe também para risco sem fornecedor. */}
                  <Link href={`/painel/riscos/${d.risk_id}#decidir`} className="font-medium hover:underline">
                    {d.vendor_risks?.title ?? "Risco"}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    residual {d.before_residual} para {d.res_likelihood * d.res_impact}, pedido em {dia(d.requested_at)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {closings.length > 0 && (
          <Card className="space-y-2 p-5">
            <h2 className="font-semibold">Encerramentos esperando você</h2>
            <p className="text-sm text-muted-foreground">O risco segue aberto até todas as assinaturas. Confira a prova antes de assinar.</p>
            <ul className="space-y-1 text-sm">
              {closings.map((c) => (
                <li key={c.id}>
                  <Link href={`/painel/riscos/${c.risk_id}#decidir`} className="font-medium hover:underline">
                    {c.vendor_risks?.title ?? "Risco"}
                  </Link>{" "}
                  <span className="text-muted-foreground">nota {c.residual_score}, pedido em {dia(c.requested_at)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Abas
          label="Aceites de risco"
          inicial={inicial}
          abas={ABAS_ACEITES.map((a) => ({ id: a.id, label: a.label, count: n[a.id] }))}
          paineis={Object.fromEntries(ABAS_ACEITES.map((a) => [a.id, painel(a.id)]))}
        />
      </div>
    </AppShell>
  );
}
