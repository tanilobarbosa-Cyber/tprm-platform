import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck, FileDown, Paperclip, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/field";
import { AnswerFiles } from "@/components/portal/answer-files";
import { formatBytes, type AnswerFile } from "@/lib/evidence/rules";
import { createClient } from "@/lib/supabase/server";
import { ANSWER_LABEL, DOMAIN, INTEGRATION_ANSWERS, INTEGRATION_SCENARIOS } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { vendorSaveAssessment } from "../../questionario-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Questionário de segurança", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmt = (d: string) => new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("pt-BR");

type Q = {
  id: string;
  vendor: string;
  questionnaire: string;
  contact_name: string;
  due_date: string;
  status: string;
  editable: boolean;
  items: { position: number; domain: string; question: string; evidence_hint: string | null; mandatory?: boolean; rationale?: string | null; na_allowed?: boolean }[];
  integration?: { answer: string | null; scenarios: string[]; answered_at: string | null } | null;
  answers: { position: number; answer: string; comment: string | null; evidence_note: string | null; na_justification: string | null }[];
  files: AnswerFile[];
};

/** Questionnaire answered with the vendor contact's own session (migration 023). */
export default async function VendorQuestionnairePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/fornecedor/entrar");
  const { data } = await supabase.rpc("vendor_assessment_open", { p_assessment: id });
  const q = data as Q | null;
  if (!q) notFound();

  const readOnly = !q.editable;
  const total = q.items.length;
  const done = q.answers.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const filesOf = (p: number) => q.files.filter((f) => f.position === p);
  const needFile = q.answers.filter((a) => (a.answer === "sim" || a.answer === "parcial") && filesOf(a.position).length === 0).length;
  const mandatoryItems = q.items.filter((i) => i.mandatory);
  const domains = Object.keys(DOMAIN).filter((d) => q.items.some((i) => i.domain === d && !i.mandatory));
  const integ = q.integration ?? null;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4">
          <Brand className="text-sm" />
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-4" aria-hidden="true" /> Portal do fornecedor
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <Link href="/fornecedor#questionarios" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" /> Voltar ao portal
        </Link>
        <div>
          <p className="text-sm text-muted-foreground">{q.vendor}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{q.questionnaire}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Olá, {q.contact_name}. Prazo: <strong className="text-foreground">até {fmt(q.due_date)}</strong>. Salve quando quiser e
            volte depois.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso">
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-sm tabular-nums">{done}/{total}</span>
          </div>
        </div>

        {sp.erro && (
          <Alert variant="destructive" role="alert">
            <CircleAlert aria-hidden="true" />
            <span>{sp.erro.slice(0, 300)}</span>
          </Alert>
        )}
        {(sp.ok || readOnly) && (
          <Alert variant="info" role="status">
            <CircleCheck aria-hidden="true" />
            <span>
              {readOnly
                ? q.status === "enviado" || q.status === "em_andamento"
                  ? "O prazo deste questionário venceu. Fale com o analista para prorrogar."
                  : "Questionário enviado. Obrigado! O analista vai revisar e pode pedir complementos. Abaixo, suas respostas (só leitura)."
                : "Respostas salvas."}
            </span>
          </Alert>
        )}

        {!readOnly && (
          <Card className="space-y-1 p-4 text-sm text-muted-foreground">
            <p>
              <strong className="text-foreground">Sim</strong> ou <strong className="text-foreground">Parcial</strong> pedem{" "}
              <strong className="text-foreground">um arquivo de evidência</strong> (política, relatório, print de configuração) e uma
              frase dizendo o que ele comprova. <strong className="text-foreground">N/A</strong> pede uma justificativa técnica.
            </p>
            <p>
              Arquivos: PDF, PNG ou JPG, até 5 MB, no máximo 3 por pergunta. Depois de enviado, o arquivo não pode ser trocado nem
              apagado (trilha de auditoria). Use só dados sintéticos nesta demonstração.
            </p>
            {needFile > 0 && (
              <p className="font-medium text-warning">{needFile} resposta(s) Sim/Parcial ainda sem arquivo.</p>
            )}
          </Card>
        )}

        <form action={vendorSaveAssessment.bind(null, q.id)} className="space-y-6">
          <section aria-labelledby="integracao" className="space-y-3">
            <h2 id="integracao" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Integração entre sistemas</h2>
            <Card className="space-y-3 p-4">
              <fieldset disabled={readOnly} className="space-y-3">
                <legend className="text-sm font-medium">
                  O seu sistema vai se integrar aos sistemas internos da nossa empresa (troca de dados ou conexão direta)? Uso só pelo
                  navegador, sem ligação com nossos sistemas, é &quot;não&quot;.
                </legend>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(INTEGRATION_ANSWERS).map(([k, l]) => (
                    <label key={k} className="flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                      <input type="radio" name="integration_answer" value={k} defaultChecked={integ?.answer === k} className="size-4" />
                      {l}
                    </label>
                  ))}
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Se sim, como (marque todos que se aplicam):</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(INTEGRATION_SCENARIOS).map(([k, l]) => (
                      <label key={k} className="flex items-start gap-2 text-sm">
                        <input type="checkbox" name="integration_scenarios" value={k} defaultChecked={integ?.scenarios?.includes(k)} className="mt-0.5 size-4" />
                        {l}
                      </label>
                    ))}
                  </div>
                </div>
              </fieldset>
            </Card>
          </section>

          {[
            ...(mandatoryItems.length ? [{ key: "obrigatorios", title: "Requisitos obrigatórios da empresa", items: mandatoryItems }] : []),
            ...domains.map((d) => ({ key: d, title: DOMAIN[d], items: q.items.filter((i) => i.domain === d && !i.mandatory) })),
          ].map((g) => (
            <section key={g.key} aria-labelledby={`d-${g.key}`} className="space-y-3">
              <h2 id={`d-${g.key}`} className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</h2>
              {g.key === "obrigatorios" && (
                <p className="text-sm text-muted-foreground">
                  Sem estes itens a contratação não segue, salvo aprovação formal da empresa. Responda primeiro e anexe a evidência.
                </p>
              )}
              {g.items
                .map((i) => {
                  const a = q.answers.find((x) => x.position === i.position);
                  const files = filesOf(i.position);
                  const missing = (a?.answer === "sim" || a?.answer === "parcial") && files.length === 0;
                  return (
                    <Card key={i.position} className={cn("space-y-3 p-4", missing && !readOnly && "border-warning/60")}>
                      <input type="hidden" name="position" value={i.position} />
                      <fieldset disabled={readOnly} className="space-y-3">
                        <legend className="text-sm font-medium">
                          <span className="mr-1 tabular-nums text-muted-foreground">{i.position}.</span>
                          {i.question}
                          {i.rationale && <span className="mt-1 block text-xs font-normal text-muted-foreground">Por que exigimos: {i.rationale}</span>}
                        </legend>
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(ANSWER_LABEL).filter(([k]) => k !== "na" || i.na_allowed !== false).map(([k, l]) => (
                            <label key={k} className="flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                              <input type="radio" name={`a-${i.position}`} value={k} defaultChecked={a?.answer === k} className="size-4" />
                              {l}
                            </label>
                          ))}
                        </div>
                        {i.na_allowed === false && (
                          <p className="text-xs text-muted-foreground">Controle de bloqueio ou obrigatório: não aceita N/A.</p>
                        )}
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <label htmlFor={`e-${i.position}`} className="text-xs text-muted-foreground">
                              O que o arquivo comprova (Sim/Parcial){i.evidence_hint && `: ${i.evidence_hint}`}
                            </label>
                            <Input id={`e-${i.position}`} name={`e-${i.position}`} defaultValue={a?.evidence_note ?? ""} maxLength={500} />
                          </div>
                          <div>
                            <label htmlFor={`n-${i.position}`} className="text-xs text-muted-foreground">Justificativa técnica (N/A)</label>
                            <Input id={`n-${i.position}`} name={`n-${i.position}`} defaultValue={a?.na_justification ?? ""} maxLength={1000} />
                          </div>
                        </div>
                        <div>
                          <label htmlFor={`c-${i.position}`} className="text-xs text-muted-foreground">Comentário (opcional)</label>
                          <Textarea id={`c-${i.position}`} name={`c-${i.position}`} defaultValue={a?.comment ?? ""} maxLength={2000} rows={2} />
                        </div>
                      </fieldset>
                      {files.length > 0 && (
                        <ul className="space-y-1 text-sm">
                          {files.map((f) => (
                            <li key={f.id}>
                              <a href={`/evidencia/${f.id}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                                <FileDown className="size-4" aria-hidden="true" /> {f.file_name}
                              </a>
                              <span className="ml-2 text-xs text-muted-foreground">{formatBytes(f.size_bytes)} · {fmt(f.created_at)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {!readOnly && <AnswerFiles assessmentId={q.id} position={i.position} alreadySent={files.length} />}
                      {missing && !readOnly && (
                        <p className="flex items-center gap-1 text-xs font-medium text-warning">
                          <Paperclip className="size-3" aria-hidden="true" /> Falta anexar o arquivo desta resposta.
                        </p>
                      )}
                    </Card>
                  );
                })}
            </section>
          ))}
          {!readOnly && (
            <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 py-4 backdrop-blur">
              <p className="mr-auto text-xs text-muted-foreground">Salve antes de sair. Arquivos já ficam gravados ao anexar.</p>
              <Button type="submit" name="intent" value="salvar" variant="outline">Salvar e continuar depois</Button>
              <Button type="submit" name="intent" value="enviar">Enviar respostas</Button>
            </div>
          )}
        </form>
        <p className="text-center text-xs text-muted-foreground">Projeto de portfólio · dados sintéticos · não envie informação real</p>
      </main>
    </div>
  );
}
