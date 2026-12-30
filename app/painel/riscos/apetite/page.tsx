import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { LogoutButton } from "../../LogoutButton";
import { requireStaff } from "@/lib/vendors/session";
import { ACTIVE_RISK_CATEGORIES, LEVEL_CLASS, LEVEL_LABEL, ROLE_LABEL, riskLevel } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { decideAppetite, proposeAppetite } from "../actions";
import { dia, hojeISO } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { Abas } from "@/components/ui/abas";
import { buttonVariants } from "@/components/ui/button";
import { ABAS_APETITE, acimaDoLimite, efeitoProposta, textoAcima, verbo, type AbaApetite, type RiscoApetite } from "@/lib/riscos/apetite";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Apetite de risco" };

type Appetite = {
  id: string;
  category: keyof typeof ACTIVE_RISK_CATEGORIES;
  max_residual: number;
  statement: string;
  next_review_at: string | null;
  superseded_at: string | null;
  rationale: string;
  status: "proposto" | "vigente" | "substituido" | "recusado";
  proposed_by: string | null;
  proposed_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
};

const STATUS_LABEL: Record<Appetite["status"], string> = {
  proposto: "Proposto, aguardando o comitê",
  vigente: "Vigente",
  substituido: "Substituído",
  recusado: "Recusado",
};

const fmt = (d: string | null) => (d ? dia(d) : "–");

export default async function ApetitePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role, userId } = await requireStaff();

  const [{ data, error }, { data: memberData }, { data: regData }] = await Promise.all([
    supabase
      .from("risk_appetite")
      .select("id, category, max_residual, statement, next_review_at, superseded_at, rationale, status, proposed_by, proposed_at, decided_by, decided_at, decision_note")
      .order("proposed_at", { ascending: false }),
    supabase.rpc("list_members"),
    // Mesma conta da visão risk_register (025): residual acima do apetite, risco não encerrado. A RLS limita ao escopo.
    supabase.from("risk_register").select("category, residual_score, status").limit(5000),
  ]);
  if (error) console.error("[appetite] list", error.message);
  const rows = (data ?? []) as Appetite[];
  const riscos = (regData ?? []) as RiscoApetite[];
  const members = (memberData ?? []) as { user_id: string; display_name: string }[];
  const who = (uid: string | null) => (uid ? members.find((m) => m.user_id === uid)?.display_name ?? "–" : "carga inicial (sintética)");

  const current = Object.keys(ACTIVE_RISK_CATEGORIES).map((c) => ({
    category: c as keyof typeof ACTIVE_RISK_CATEGORIES,
    row: rows.find((r) => r.category === c && r.status === "vigente"),
    proposal: rows.find((r) => r.category === c && r.status === "proposto"),
  }));
  const limiteAtual = (c: string) => current.find((x) => x.category === c)?.row?.max_residual ?? null;
  const propostas = rows.filter((r) => r.status === "proposto");
  const historico = rows.filter((r) => r.status !== "proposto");
  const today = hojeISO();
  const canPropose = role === "ciso"; // admin is a technical role: never proposes business risk
  const isCommittee = role === "committee";
  const aba: AbaApetite = ABAS_APETITE.find((a) => a.id === sp.aba)?.id ?? "vigente";

  const vigente = (
    <div className="space-y-4">
      {current
        .filter((c) => c.proposal)
        .map(({ category, row, proposal }) => (
          <div key={proposal!.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4">
            <div className="text-sm">
              <p className="font-medium">
                O CISO propôs {verbo(row?.max_residual, proposal!.max_residual)} {ACTIVE_RISK_CATEGORIES[category]}
                {row && row.max_residual !== proposal!.max_residual ? ` de ${row.max_residual} para ${proposal!.max_residual}` : ` em ${proposal!.max_residual}`}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {efeitoProposta(riscos, category, row?.max_residual, proposal!.max_residual)} Espera o comitê desde {fmt(proposal!.proposed_at)}.
              </p>
            </div>
            {/* <a> e não Link: a mesma rota com outra aba precisa reabrir as abas. */}
            <a href="?aba=propostas" className={buttonVariants({ variant: "outline" })}>
              Ver proposta
            </a>
          </div>
        ))}
      <Card className="rola-x relative overflow-x-auto p-0">
        <table className="w-full text-sm">
          <caption className="sr-only">Apetite vigente por assunto</caption>
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Assunto</th>
              <th scope="col" className="px-4 py-3 font-medium">Limite</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3 font-medium">Acima dele</th>
              <th scope="col" className="px-4 py-3 font-medium">O que isso quer dizer</th>
              <th scope="col" className="px-4 py-3 font-medium">Revisão</th>
            </tr>
          </thead>
          <tbody>
            {current.map(({ category, row }) => {
              // Aceito com carta não conta: é o mesmo número do Registro, que este link abre.
              const acima = acimaDoLimite(riscos.filter((r) => r.status !== "aceito"), category, row?.max_residual);
              const vencida = !!row?.next_review_at && row.next_review_at < today;
              return (
                <tr key={category} className="border-b align-top last:border-0">
                  <td className="px-4 py-3 font-medium">{ACTIVE_RISK_CATEGORIES[category]}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {row ? (
                      <>
                        <span className="font-semibold tabular-nums">{row.max_residual}</span>, {LEVEL_LABEL[riskLevel(row.max_residual)]}
                      </>
                    ) : (
                      <span className="text-xs font-medium text-destructive">Sem apetite definido</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {acima > 0 ? (
                      <a href="/painel/riscos?aba=acima" className="font-medium text-destructive hover:underline">
                        {textoAcima(acima)}
                      </a>
                    ) : (
                      textoAcima(acima)
                    )}
                  </td>
                  <td className="px-4 py-3">{row?.statement ?? "–"}</td>
                  <td className={cn("whitespace-nowrap px-4 py-3 tabular-nums", vencida && "font-medium text-destructive")}>
                    {fmt(row?.next_review_at ?? null)}
                    {vencida && <span className="block text-xs">revisão vencida</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );

  const propostasPainel = (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Propostas esperando o comitê</h2>
        {propostas.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma proposta esperando o comitê.</p>}
            {propostas.map((p) => (
              <div key={p.id} className="space-y-2 rounded-lg border p-4 text-sm">
                <p>
                  <span className="font-medium">{ACTIVE_RISK_CATEGORIES[p.category]}</span>: {limiteAtual(p.category) === p.max_residual ? `limite segue ${p.max_residual}` : `de ${limiteAtual(p.category) ?? "sem limite"} para ${p.max_residual}`}, proposto por {who(p.proposed_by)} em {fmt(p.proposed_at)}
                </p>
                <p>{p.statement}</p>
                <p className="text-muted-foreground">Justificativa: {p.rationale}</p>
                <p className="text-xs text-muted-foreground">{efeitoProposta(riscos, p.category, limiteAtual(p.category), p.max_residual)}</p>
                {isCommittee && p.proposed_by !== userId ? (
                  <ActionForm action={decideAppetite.bind(null, p.id)} className="space-y-2">
                    <Label htmlFor={`n-${p.id}`} className="text-xs">Parecer do comitê (vai para a trilha de auditoria)</Label>
                    <Textarea id={`n-${p.id}`} name="note" required minLength={10} maxLength={1000} />
                    <div className="flex gap-2">
                      <Button type="submit" name="decision" value="aprovar" size="sm">Aprovar</Button>
                      <Button type="submit" name="decision" value="recusar" size="sm" variant="outline">Recusar</Button>
                    </div>
                  </ActionForm>
                ) : (
                  <p className="text-xs text-muted-foreground">Só o comitê decide, e nunca quem propôs.</p>
                )}
              </div>
            ))}
      </Card>
      {canPropose && (
          <Card id="propor" className="scroll-mt-6 p-5">
            <h2 className="font-semibold">Propor novo apetite</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              A proposta só vale depois da aprovação do comitê. Se o novo apetite for menor, aceites abertos acima dele sem o comitê são invalidados e o risco volta para revisão.
            </p>
            <ActionForm action={proposeAppetite} className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="category">Categoria</Label>
                <Select id="category" name="category" required defaultValue="">
                  <option value="" disabled>Escolha</option>
                  {Object.entries(ACTIVE_RISK_CATEGORIES).map(([k, l]) => (
                    <option key={k} value={k}>{l}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="max_residual">Residual máximo (1 a 25)</Label>
                <Input id="max_residual" name="max_residual" type="number" min={1} max={25} required />
              </div>
              <div className="space-y-2 sm:col-span-3">
                <Label htmlFor="statement">Declaração de apetite (como a diretoria vai ler)</Label>
                <Textarea id="statement" name="statement" required minLength={10} maxLength={1000} placeholder="Ex.: aceitamos risco de segurança até moderado; acima disso, só com tratamento." />
              </div>
              <div className="space-y-2 sm:col-span-3">
                <Label htmlFor="rationale">Justificativa da mudança</Label>
                <Textarea id="rationale" name="rationale" required minLength={10} maxLength={1000} />
              </div>
              <div className="sm:col-span-3">
                <Button type="submit">Enviar ao comitê</Button>
              </div>
            </ActionForm>
          </Card>
      )}
    </div>
  );

  const historicoPainel = (
    <Card className="rola-x relative overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">Histórico de versões do apetite</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Categoria</th>
                <th scope="col" className="px-4 py-3 font-medium">Apetite</th>
                <th scope="col" className="px-4 py-3 font-medium">Situação</th>
                <th scope="col" className="px-4 py-3 font-medium">Vigência</th>
                <th scope="col" className="px-4 py-3 font-medium">Proposto</th>
                <th scope="col" className="px-4 py-3 font-medium">Decidido</th>
              </tr>
            </thead>
            <tbody>
              {historico.map((r) => (
                <tr key={r.id} className="border-b align-top last:border-0">
                  <td className="px-4 py-3">{ACTIVE_RISK_CATEGORIES[r.category]}</td>
                  <td className="px-4 py-3 tabular-nums">{r.max_residual}</td>
                  <td className="px-4 py-3 text-xs">{STATUS_LABEL[r.status]}</td>
                  <td className="px-4 py-3 text-xs">
                    {r.decided_at && (r.status === "vigente" || r.status === "substituido") ? `${fmt(r.decided_at)} a ${r.superseded_at ? fmt(r.superseded_at) : "hoje"}` : "–"}
                  </td>
                  <td className="px-4 py-3 text-xs">{who(r.proposed_by)} · {fmt(r.proposed_at)}</td>
                  <td className="px-4 py-3 text-xs">
                    {r.decided_at ? `${who(r.decided_by)} · ${fmt(r.decided_at)}` : "–"}
                    {r.decision_note && <span className="block text-muted-foreground">{r.decision_note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
    </Card>
  );

  return (
    <AppShell active="/painel/riscos/apetite" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Riscos", href: "/painel/riscos" }, { label: "Apetite de risco" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Apetite de risco</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              O maior risco que a empresa aceita sem pedir ao comitê. Acima dele, o aceite exige o comitê e vale no máximo 3 meses. O
              CISO propõe, o comitê aprova, e quem propôs não aprova. Cada mudança vira uma versão nova, guardada na trilha.
            </p>
          </div>
          {canPropose && (
            <a href="?aba=propostas#propor" className={buttonVariants()}>
              Propor mudança
            </a>
          )}
        </div>

        <FlashMessage ok={sp.ok} />

        <Abas
          label="Apetite de risco"
          inicial={aba}
          abas={ABAS_APETITE.map((a) => ({ id: a.id, label: a.label, count: a.id === "propostas" ? propostas.length : undefined }))}
          paineis={{ vigente, propostas: propostasPainel, historico: historicoPainel }}
          ancoras={{ propor: "propostas" }}
        />
      </div>
    </AppShell>
  );
}
