import Link from "next/link";
import { ClipboardList, Gauge } from "lucide-react";
import type { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { ASSESSMENT_STATUS, ASSESSMENT_STATUS_CLASS, effectiveStatus } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { dia } from "@/lib/datas";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Row = {
  id: string;
  questionnaire_id: string;
  due_date: string;
  status: string;
  sent_at: string | null;
  first_opened_at: string | null;
  submitted_at: string | null;
  created_at: string;
};
type Delivery = { contact_name: string; email_status: string | null; read_at: string | null };

const fmt = (d: string | null) => (d ? dia(d) : "–");

/**
 * "Avaliações" tab of the vendor page: every questionnaire sent to this
 * vendor, with status, deadline, progress and who the portal notified.
 * Delivery comes from assessment_delivery (migration 022, analyst/admin only);
 * other roles just do not see that column filled.
 */
export type VendorAssessments = Awaited<ReturnType<typeof loadVendorAssessments>>;

/** Loads the vendor's questionnaires once; used by the top banner and the tab. */
export async function loadVendorAssessments(supabase: Supabase, vendorId: string) {
  const { data } = await supabase
    .from("assessments")
    .select("id, questionnaire_id, due_date, status, sent_at, first_opened_at, submitted_at, created_at")
    .eq("vendor_id", vendorId)
    .neq("status", "cancelado")
    .order("created_at", { ascending: false })
    .limit(20);
  const rows = (data ?? []) as Row[];
  const ids = rows.map((r) => r.id);
  const qids = [...new Set(rows.map((r) => r.questionnaire_id))];
  const [{ data: qs }, { data: items }, { data: ans }] = ids.length
    ? await Promise.all([
        supabase.from("questionnaires").select("id, name").in("id", qids),
        supabase.from("questionnaire_items").select("questionnaire_id").in("questionnaire_id", qids),
        supabase.from("assessment_answers").select("assessment_id").in("assessment_id", ids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const delivery = new Map<string, Delivery[]>();
  await Promise.all(
    rows
      .filter((r) => r.status !== "rascunho")
      .slice(0, 10)
      .map(async (r) => {
        const { data: dl } = await supabase.rpc("assessment_delivery", { p_assessment: r.id });
        if (dl) delivery.set(r.id, dl as Delivery[]);
      }),
  );
  const qName = (id: string) => ((qs ?? []) as { id: string; name: string }[]).find((q) => q.id === id)?.name ?? "Questionário";
  const total = (qid: string) => ((items ?? []) as { questionnaire_id: string }[]).filter((x) => x.questionnaire_id === qid).length;
  const answered = (id: string) => ((ans ?? []) as { assessment_id: string }[]).filter((x) => x.assessment_id === id).length;
  const today = new Date().toISOString().slice(0, 10);

  return { rows, qName, total, answered, delivery, today };
}

/** Top-of-page banner: open questionnaires with deadline, progress and who was notified. */
export function OpenAssessmentBanner({ data }: { data: VendorAssessments }) {
  const { rows, qName, total, answered, delivery, today } = data;
  const open = rows.filter((r) => ["enviado", "em_andamento", "respondido", "em_revisao"].includes(r.status));
  if (open.length === 0) return null;
  return (
    <div className="space-y-2">
      {open.map((r) => {
        const eff = effectiveStatus(r.status, r.due_date, today);
        const late = eff === "vencido";
        const t = total(r.questionnaire_id);
        const done = answered(r.id);
        const pct = t ? Math.round((done / t) * 100) : 0;
        const dl = delivery.get(r.id);
        const waitingVendor = r.status === "enviado" || r.status === "em_andamento";
        return (
          <Card key={r.id} className={cn("flex flex-wrap items-center gap-x-6 gap-y-3 p-4", late ? "border-destructive/50" : "border-primary/40")}>
            <div className="min-w-56 flex-1">
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <ClipboardList className="size-4" aria-hidden="true" />
                {waitingVendor ? "Questionário com o fornecedor" : "Questionário respondido, com o analista"}
              </p>
              <Link href={`/painel/avaliacoes/${r.id}`} className="font-semibold text-primary hover:underline">{qName(r.questionnaire_id)}</Link>
              <p className="text-xs text-muted-foreground">
                Enviado em {fmt(r.sent_at)} · {r.first_opened_at ? `aberto pelo fornecedor em ${fmt(r.first_opened_at)}` : "fornecedor ainda não abriu"}
                {r.submitted_at && ` · respondido em ${fmt(r.submitted_at)}`}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Prazo</p>
              <p className={cn("font-semibold tabular-nums", late && "text-destructive")}>até {fmt(r.due_date)}{late && " (atrasado)"}</p>
            </div>
            <div className="w-40">
              <p className="text-xs text-muted-foreground">Progresso</p>
              <p className="font-semibold tabular-nums">{t ? `${done}/${t} respondidas` : "–"}</p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
            </div>
            <div className="text-xs">
              <p className="text-muted-foreground">Avisados no portal</p>
              {!dl ? (
                <p>ver na avaliação</p>
              ) : dl.length === 0 ? (
                <p className="font-medium text-destructive">ninguém (sem contato ativo)</p>
              ) : (
                <p>{dl.map((d) => `${d.contact_name}${d.read_at ? " (leu)" : ""}`).join(", ")}</p>
              )}
            </div>
            <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", ASSESSMENT_STATUS_CLASS[eff])}>
              {ASSESSMENT_STATUS[eff] ?? eff}
            </span>
          </Card>
        );
      })}
    </div>
  );
}

/** "Avaliações" tab: every questionnaire of this vendor. */
/** `canSend`: only analyst/admin build and send questionnaires (the database enforces it too). */
export function VendorAssessmentsCard({ data, vendorId, canSend }: { data: VendorAssessments; vendorId: string; canSend: boolean }) {
  const { rows, qName, total, answered, delivery, today } = data;
  return (
    <Card id="avaliacoes" className="scroll-mt-6 rola-x relative overflow-x-auto p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <ClipboardList className="size-4" aria-hidden="true" /> Avaliações (questionários)
        </h2>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link href={`/painel/fornecedores/${vendorId}/perfil-risco`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            <Gauge className="size-4" aria-hidden="true" /> Perfil de risco
          </Link>
          {canSend && (
            <Link href={`/painel/questionarios/montar?fornecedor=${vendorId}`} className="font-medium text-primary hover:underline">Enviar novo questionário →</Link>
          )}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhum questionário enviado a este fornecedor ainda.</p>
      ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">Questionários enviados a este fornecedor</caption>
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-2 font-medium">Questionário</th>
              <th scope="col" className="py-2 pr-2 font-medium">Status</th>
              <th scope="col" className="py-2 pr-2 font-medium">Prazo</th>
              <th scope="col" className="py-2 pr-2 font-medium">Progresso</th>
              <th scope="col" className="py-2 font-medium">Quem foi avisado</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => {
              const eff = effectiveStatus(r.status, r.due_date, today);
              const t = total(r.questionnaire_id);
              const done = answered(r.id);
              const dl = delivery.get(r.id);
              return (
                <tr key={r.id}>
                  <td className="py-2.5 pr-2">
                    <Link href={`/painel/avaliacoes/${r.id}`} className="font-medium text-primary hover:underline">{qName(r.questionnaire_id)}</Link>
                    <p className="text-xs text-muted-foreground">
                      {r.sent_at ? `Enviado em ${fmt(r.sent_at)}` : "Ainda não enviado"}
                      {r.first_opened_at && ` · aberto em ${fmt(r.first_opened_at)}`}
                      {r.submitted_at && ` · respondido em ${fmt(r.submitted_at)}`}
                    </p>
                  </td>
                  <td className="py-2.5 pr-2">
                    <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", ASSESSMENT_STATUS_CLASS[eff])}>
                      {ASSESSMENT_STATUS[eff] ?? eff}
                    </span>
                  </td>
                  <td className={cn("whitespace-nowrap py-2.5 pr-2 tabular-nums", eff === "vencido" && "font-medium text-destructive")}>{fmt(r.due_date)}</td>
                  <td className="py-2.5 pr-2 tabular-nums">{t ? `${done}/${t}` : "–"}</td>
                  <td className="py-2.5 text-xs">
                    {r.status === "rascunho" ? (
                      <span className="text-muted-foreground">–</span>
                    ) : !dl ? (
                      <span className="text-muted-foreground">ver na avaliação</span>
                    ) : dl.length === 0 ? (
                      <span className="font-medium text-destructive">Ninguém: o fornecedor não tem contato ativo no portal</span>
                    ) : (
                      <ul className="space-y-0.5">
                        {dl.map((d, i) => (
                          <li key={i}>
                            {d.contact_name}:{" "}
                            <span className={cn(d.email_status === "erro" && "text-destructive")}>
                              {d.email_status === "enviado" ? "e-mail enviado" : d.email_status === "erro" ? "e-mail com erro" : d.email_status === "ignorado" ? "só aviso no portal" : "e-mail na fila"}
                            </span>
                            {d.read_at && " · leu o aviso"}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}
