import { canReadVendorContacts } from "@/lib/rbac";
import { loadAssessmentContacts } from "@/lib/vendors/assessment-contacts";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { dia } from "@/lib/datas";
import { ASSESSMENT_STATUS, ASSESSMENT_STATUS_CLASS, effectiveStatus, ROLE_LABEL, TIER_CLASS, TIER_LABEL } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";
import { plural } from "@/lib/plural";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Avaliações" };

type Row = {
  id: string;
  questionnaire_id: string;
  vendor_id: string;
  due_date: string;
  status: string;
  sent_at: string | null;
  first_opened_at: string | null;
  submitted_at: string | null;
  is_demo: boolean;
};

const fmt = (d: string | null) => (d ? dia(d) : "–");

export default async function AcompanhamentoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const today = new Date().toISOString().slice(0, 10);

  const { data } = await supabase
    .from("assessments")
    .select("id, questionnaire_id, vendor_id, due_date, status, sent_at, first_opened_at, submitted_at, is_demo")
    .order("due_date");
  const all = (data ?? []) as Row[];
  const ids = all.map((a) => a.id);
  const qids = [...new Set(all.map((a) => a.questionnaire_id))];
  const vids = [...new Set(all.map((a) => a.vendor_id))];
  // Contato da avaliação (039): só analista, admin e Encarregado; para os demais a coluna some.
  const showContact = canReadVendorContacts(role);
  const contacts = await loadAssessmentContacts(supabase, role, ids);

  const [{ data: ans }, { data: items }, { data: vendors }] = ids.length
    ? await Promise.all([
        supabase.from("assessment_answers").select("assessment_id").in("assessment_id", ids),
        supabase.from("questionnaire_items").select("questionnaire_id").in("questionnaire_id", qids),
        supabase.from("vendors").select("id, name, tier").in("id", vids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const answered = (id: string) => ((ans ?? []) as { assessment_id: string }[]).filter((x) => x.assessment_id === id).length;
  const total = (qid: string) => ((items ?? []) as { questionnaire_id: string }[]).filter((x) => x.questionnaire_id === qid).length;
  const vendor = (id: string) => ((vendors ?? []) as { id: string; name: string; tier: number | null }[]).find((v) => v.id === id);

  const withStatus = all.map((a) => ({ ...a, eff: effectiveStatus(a.status, a.due_date, today) }));
  const rows = withStatus
    .filter((a) => !sp.status || a.eff === sp.status)
    .filter((a) => !sp.tier || String(vendor(a.vendor_id)?.tier ?? "") === sp.tier);
  const countOf = (s: string) => withStatus.filter((a) => a.eff === s).length;

  return (
    <AppShell active="/painel/avaliacoes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Avaliações" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Avaliações</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Questionários enviados aos fornecedores: prazo, quanto já foi respondido e quem está atrasado.
            </p>
          </div>
          <Link href="/painel/questionarios" className="text-sm font-medium text-primary hover:underline">
            Enviar novo: monte ou abra um questionário →
          </Link>
        </div>

        <FlashMessage ok={sp.ok} />

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            ["enviado", "Enviados, sem abrir"],
            ["em_andamento", "Em andamento"],
            ["vencido", "Vencidos"],
            ["respondido", "Aguardando revisão"],
            ["concluido", "Concluídos"],
          ].map(([s, l]) => (
            <Link key={s} href={sp.status === s ? "/painel/avaliacoes" : `/painel/avaliacoes?status=${s}`} className="rounded-xl">
              <Card className={cn("h-full p-4 hover:border-primary", sp.status === s && "border-primary ring-1 ring-primary")}>
                <p className="text-xs text-muted-foreground">{l}</p>
                <p className={cn("mt-1 text-2xl font-semibold tabular-nums", s === "vencido" && countOf(s) > 0 && "text-destructive")}>{countOf(s)}</p>
              </Card>
            </Link>
          ))}
        </div>

        <form className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="status" className="sr-only">Status</label>
            <Select id="status" name="status" defaultValue={sp.status ?? ""}>
              <option value="">Todos os status</option>
              {Object.entries(ASSESSMENT_STATUS).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="tier" className="sr-only">Tier</label>
            <Select id="tier" name="tier" defaultValue={sp.tier ?? ""}>
              <option value="">Todos os tiers</option>
              <option value="1">Tier 1</option>
              <option value="2">Tier 2</option>
              <option value="3">Tier 3</option>
            </Select>
          </div>
          <Button type="submit" variant="outline">Filtrar</Button>
        </form>

        <Card className="rola-x relative overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">Questionários enviados</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Fornecedor</th>
                {showContact && <th scope="col" className="px-4 py-3 font-medium">Contato</th>}
                <th scope="col" className="px-4 py-3 font-medium">Enviado</th>
                <th scope="col" className="px-4 py-3 font-medium">Prazo</th>
                <th scope="col" className="px-4 py-3 font-medium">Respondido</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const v = vendor(a.vendor_id);
                const t = total(a.questionnaire_id);
                const pct = t ? Math.round((answered(a.id) / t) * 100) : 0;
                const late = a.eff === "vencido" ? Math.round((Date.parse(today) - Date.parse(a.due_date)) / 86_400_000) : 0;
                return (
                  <tr key={a.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <Link href={`/painel/avaliacoes/${a.id}`} className="font-medium hover:underline">{v?.name ?? "–"}</Link>
                      {v?.tier && (
                        <span className={cn("ml-2 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", TIER_CLASS[v.tier])}>
                          {TIER_LABEL[v.tier]}
                        </span>
                      )}
                    </td>
                    {showContact && (
                      <td className="px-4 py-3">
                        {contacts.get(a.id)?.contact_name ?? "–"}
                        <span className="block text-xs text-muted-foreground">{contacts.get(a.id)?.contact_email}</span>
                      </td>
                    )}
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {fmt(a.sent_at)}
                      <span className="block text-xs text-muted-foreground">{a.first_opened_at ? `aberto ${fmt(a.first_opened_at)}` : a.sent_at ? "não aberto" : ""}</span>
                    </td>
                    <td className={cn("whitespace-nowrap px-4 py-3 tabular-nums", late > 0 && "font-medium text-destructive")}>
                      {fmt(a.due_date)}
                      {late > 0 && <span className="block text-xs">{plural(late, "dia", "dias")} de atraso</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Percentual respondido">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="tabular-nums text-xs">{pct}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", ASSESSMENT_STATUS_CLASS[a.eff])}>
                        {ASSESSMENT_STATUS[a.eff]}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={showContact ? 6 : 5} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum questionário enviado. Abra um questionário salvo e use &quot;Enviar ao fornecedor&quot;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
    </AppShell>
  );
}
