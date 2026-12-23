import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleCheck, ClipboardList, FileDown, LogOut, ShieldCheck, Wrench } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { FlashError } from "@/components/ui/flash-error";
import { Badge } from "@/components/ui/badge";
import { Brand } from "@/components/brand";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EvidenceForm } from "@/components/portal/evidence-form";
import { formatBytes, type EvidenceFile } from "@/lib/evidence/rules";
import { createClient } from "@/lib/supabase/server";
import { NotificationBell } from "@/components/notifications/bell";
import { cn } from "@/lib/utils";
import { vendorSignOut } from "./actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Portal do fornecedor", robots: { index: false, follow: false } };

type Q = {
  id: string;
  name: string;
  status: string;
  due_date: string;
  submitted_at: string | null;
  answered: number;
  total: number;
  /** Devolvido pelo analista (migração 083; vem de 076). */
  returned?: boolean;
  /** Perguntas do complemento aberto (migração 083; vem de 081/082). */
  complement_positions?: number[] | null;
};
type A = {
  id: string;
  title: string;
  due_date: string;
  status: "aberta" | "em_andamento" | "aguardando_validacao" | "concluida";
  evidence_note: string | null;
  submitted_at: string | null;
  validated_at: string | null;
  return_note: string | null;
};
type Dashboard = { vendor: string; contact: string; questionnaires: Q[]; actions: A[] };

const fmt = (d: string | null) => (d ? dia(d) : "–");

const Q_STATUS: Record<string, { label: string; todo: boolean }> = {
  enviado: { label: "A responder", todo: true },
  em_andamento: { label: "Em preenchimento", todo: true },
  respondido: { label: "Enviado, aguardando análise", todo: false },
  em_revisao: { label: "Em análise", todo: false },
  concluido: { label: "Concluído", todo: false },
};

const A_STATUS: Record<A["status"], string> = {
  aberta: "Aguardando sua evidência",
  em_andamento: "Aguardando sua evidência",
  aguardando_validacao: "Em validação",
  concluida: "Validada",
};

export default async function VendorPortalPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/fornecedor/entrar");

  const { data: session } = await supabase.rpc("vendor_session");
  const { data } = session ? await supabase.rpc("vendor_dashboard") : { data: null };
  const d = data as Dashboard | null;
  const { data: fileData } = d ? await supabase.rpc("vendor_evidence_files") : { data: [] };
  const files = (fileData ?? []) as EvidenceFile[];
  const today = new Date().toISOString().slice(0, 10);

  const qTodo = d?.questionnaires.filter((q) => Q_STATUS[q.status]?.todo) ?? [];
  const aTodo = d?.actions.filter((a) => a.status === "aberta" || a.status === "em_andamento") ?? [];
  // UX-14d: questionário devolvido ou com complemento pedido também conta como "devolvido pelo analista".
  const qReturned = qTodo.filter((q) => q.returned || (q.complement_positions?.length ?? 0) > 0).length;
  const returned = aTodo.filter((a) => a.return_note).length + qReturned;
  const late = [...qTodo, ...aTodo].filter((x) => x.due_date < today).length;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <Brand className="text-sm" />
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
              <ShieldCheck className="size-4" aria-hidden="true" /> Portal do fornecedor
            </span>
            <NotificationBell />
            <ActionForm action={vendorSignOut}>
              <Button type="submit" size="sm" variant="ghost"><LogOut aria-hidden="true" /> Sair</Button>
            </ActionForm>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {!d ? (
          <Card className="p-8 text-center">
            <h1 className="text-xl font-semibold">Sem acesso ao portal</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Este e-mail não está cadastrado como contato ativo de um fornecedor. Fale com o analista da empresa contratante.
            </p>
          </Card>
        ) : (
          <>
            <div>
              <p className="text-sm text-muted-foreground">Olá, {d.contact}</p>
              <h1 className="text-2xl font-semibold tracking-tight">{d.vendor}</h1>
            </div>

            <FlashError key={crypto.randomUUID()} />
            {sp.ok && (
              <Alert variant="info" role="status"><CircleCheck aria-hidden="true" /><span>Evidência enviada. O analista vai validar.</span></Alert>
            )}

            <section aria-labelledby="todo-title" className="grid gap-3 sm:grid-cols-4">
              <h2 id="todo-title" className="sr-only">O que fazer</h2>
              <Kpi label="Questionários a responder" value={qTodo.length} />
              <Kpi label="Ações aguardando evidência" value={aTodo.length} />
              <Kpi label="Devolvidas pelo analista" value={returned} warn={returned > 0} />
              <Kpi label="Vencidas" value={late} danger={late > 0} />
            </section>

            <Card id="questionarios" className="scroll-mt-6 p-5">
              <h2 className="flex items-center gap-2 font-semibold"><ClipboardList className="size-4" aria-hidden="true" /> Questionários</h2>
              <ul className="mt-3 divide-y">
                {d.questionnaires.map((q) => {
                  const base = Q_STATUS[q.status] ?? { label: q.status, todo: false };
                  const nComp = q.complement_positions?.length ?? 0;
                  // UX-14d (homologação da UX-14c): o estado diz o que o analista pediu.
                  const st = nComp > 0
                    ? { label: nComp === 1 ? "Complemento pedido em 1 pergunta" : `Complemento pedido em ${nComp} perguntas`, todo: true }
                    : q.returned && base.todo
                      ? { label: "Devolvido para correção", todo: true }
                      : base;
                  const isLate = st.todo && q.due_date < today;
                  return (
                    <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-medium">{q.name}</p>
                        <p className={cn("text-xs", isLate ? "font-medium text-destructive" : "text-muted-foreground")}>
                          Prazo {fmt(q.due_date)}{isLate && " (vencido)"} · {q.answered}/{q.total} respondidas
                          {q.submitted_at && ` · enviado em ${fmt(q.submitted_at)}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={st.todo ? "warning" : q.status === "concluido" ? "success" : "outline"}>{st.label}</Badge>
                        {st.todo && !isLate ? (
                          <Link href={`/fornecedor/questionario/${q.id}`} className={buttonVariants({ size: "sm" })}>{nComp > 0 ? "Complementar" : q.returned ? "Corrigir" : "Responder"}</Link>
                        ) : (
                          <Link href={`/fornecedor/questionario/${q.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>Ver respostas</Link>
                        )}
                      </div>
                    </li>
                  );
                })}
                {d.questionnaires.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nenhum questionário.</li>}
              </ul>
            </Card>

            <Card id="acoes" className="scroll-mt-6 p-5">
              <h2 className="flex items-center gap-2 font-semibold"><Wrench className="size-4" aria-hidden="true" /> Plano de ação</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Para cada ação, descreva a correção e anexe a evidência (documento, print, relatório). O analista valida ou devolve com
                uma observação. Use só dados sintéticos nesta demonstração.
              </p>
              <ul className="mt-3 space-y-3">
                {d.actions.map((a) => {
                  const pending = a.status === "aberta" || a.status === "em_andamento";
                  const isLate = pending && a.due_date < today;
                  const mine = files.filter((f) => f.action_id === a.id);
                  return (
                    <li key={a.id} className="space-y-2 rounded-lg border p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="font-medium">{a.title}</p>
                        <Badge variant={a.status === "concluida" ? "success" : pending ? "warning" : "outline"}>{A_STATUS[a.status]}</Badge>
                      </div>
                      <p className={cn("text-xs", isLate ? "font-medium text-destructive" : "text-muted-foreground")}>
                        Prazo {fmt(a.due_date)}{isLate && " (vencido)"}
                        {a.submitted_at && ` · evidência enviada em ${fmt(a.submitted_at)}`}
                        {a.validated_at && ` · validada em ${fmt(a.validated_at)}`}
                      </p>
                      {a.return_note && (
                        <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm">Devolvida pelo analista: {a.return_note}</p>
                      )}
                      {!pending && a.evidence_note && <p className="text-sm text-muted-foreground">Sua evidência: {a.evidence_note}</p>}
                      {mine.length > 0 && (
                        <ul className="space-y-1 text-sm">
                          {mine.map((f) => (
                            <li key={f.id}>
                              <a href={`/evidencia/${f.id}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                                <FileDown className="size-4" aria-hidden="true" /> {f.file_name}
                              </a>
                              <span className="ml-2 text-xs text-muted-foreground">{formatBytes(f.size_bytes)} · {fmt(f.created_at)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {pending && <EvidenceForm actionId={a.id} alreadySent={mine.length} defaultEvidence={a.evidence_note ?? ""} />}
                    </li>
                  );
                })}
                {d.actions.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nenhuma ação.</li>}
              </ul>
            </Card>
          </>
        )}
        <p className="text-center text-xs text-muted-foreground">Projeto de portfólio · dados sintéticos · não envie informação real</p>
      </main>
    </div>
  );
}

function Kpi({ label, value, warn, danger }: { label: string; value: number; warn?: boolean; danger?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", danger && "text-destructive", warn && "text-warning")}>{value}</p>
    </Card>
  );
}
