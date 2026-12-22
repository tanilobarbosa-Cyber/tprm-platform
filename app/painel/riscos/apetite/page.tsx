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
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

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

  const { data, error } = await supabase
    .from("risk_appetite")
    .select("id, category, max_residual, statement, next_review_at, superseded_at, rationale, status, proposed_by, proposed_at, decided_by, decided_at, decision_note")
    .order("proposed_at", { ascending: false });
  if (error) console.error("[appetite] list", error.message);
  const rows = (data ?? []) as Appetite[];

  const { data: memberData } = await supabase.rpc("list_members");
  const members = (memberData ?? []) as { user_id: string; display_name: string }[];
  const who = (uid: string | null) => (uid ? members.find((m) => m.user_id === uid)?.display_name ?? "–" : "carga inicial (sintética)");

  const current = Object.keys(ACTIVE_RISK_CATEGORIES).map((c) => ({
    category: c as keyof typeof ACTIVE_RISK_CATEGORIES,
    row: rows.find((r) => r.category === c && r.status === "vigente"),
    proposal: rows.find((r) => r.category === c && r.status === "proposto"),
  }));
  const today = new Date().toISOString().slice(0, 10);
  const canPropose = role === "ciso"; // admin is a technical role: never proposes business risk
  const isCommittee = role === "committee";

  return (
    <AppShell active="/painel/riscos/apetite" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Registro de riscos", href: "/painel/riscos" }, { label: "Apetite de risco" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Apetite de risco</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            O apetite é o maior risco residual que a empresa aceita em cada categoria. Acima dele, o aceite exige o comitê e vale no
            máximo 3 meses. O CISO propõe, o comitê aprova, e quem propôs não aprova. O admin é papel técnico e não decide apetite. Nada é editado ou apagado: cada
            mudança é uma nova versão, guardada na trilha.
          </p>
        </div>

        <FlashMessage ok={sp.ok} />

        <Card className="rola-x relative overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">Apetite vigente por categoria</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Categoria</th>
                <th scope="col" className="px-4 py-3 font-medium">Apetite (residual máximo)</th>
                <th scope="col" className="px-4 py-3 font-medium">Declaração de apetite</th>
                <th scope="col" className="px-4 py-3 font-medium">Aprovado por</th>
                <th scope="col" className="px-4 py-3 font-medium">Próxima revisão</th>
              </tr>
            </thead>
            <tbody>
              {current.map(({ category, row, proposal }) => (
                <tr key={category} className="border-b align-top last:border-0">
                  <td className="px-4 py-3 font-medium">{ACTIVE_RISK_CATEGORIES[category]}</td>
                  <td className="px-4 py-3">
                    {row ? (
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", LEVEL_CLASS[riskLevel(row.max_residual)])}>
                        até {row.max_residual} · {LEVEL_LABEL[riskLevel(row.max_residual)]}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-destructive">sem apetite definido</span>
                    )}
                    {proposal && <Badge variant="outline" className="mt-1 block w-fit text-[10px]">proposta: até {proposal.max_residual}</Badge>}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{row?.statement ?? "–"}</td>
                  <td className="px-4 py-3 text-xs">
                    {row ? `${who(row.decided_by)} em ${fmt(row.decided_at)}` : "–"}
                  </td>
                  <td className={cn("px-4 py-3 text-xs", row?.next_review_at && row.next_review_at < today && "font-medium text-destructive")}>
                    {fmt(row?.next_review_at ?? null)}
                    {row?.next_review_at && row.next_review_at < today && <span className="block">revisão vencida</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {rows.some((r) => r.status === "proposto") && (
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Propostas aguardando o comitê</h2>
            {rows.filter((r) => r.status === "proposto").map((p) => (
              <div key={p.id} className="space-y-2 rounded-lg border p-4 text-sm">
                <p>
                  <span className="font-medium">{ACTIVE_RISK_CATEGORIES[p.category]}</span>: até {p.max_residual} · proposto por {who(p.proposed_by)} em {fmt(p.proposed_at)}
                </p>
                <p>{p.statement}</p>
                <p className="text-muted-foreground">Justificativa: {p.rationale}</p>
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
        )}

        {canPropose && (
          <Card className="p-5">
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

        <Card className="rola-x relative overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Histórico</caption>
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
              {rows.map((r) => (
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
      </div>
    </AppShell>
  );
}
