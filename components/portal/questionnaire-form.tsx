"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircleAlert, CircleCheck, FileDown, Loader2, MessageSquarePlus, ShieldAlert } from "lucide-react";
import { AnswerFiles } from "@/components/portal/answer-files";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/field";
import { vendorSaveAnswer, vendorSaveIntegration, vendorSubmitAssessment } from "@/app/fornecedor/questionario-actions";
import { formatBytes, type AnswerFile } from "@/lib/evidence/rules";
import { MISSING_LABEL, buildSections, missingFor, pendingList, sectionProgress, type ReviewAnswer } from "@/lib/vendors/questionnaire-review";
import { cn } from "@/lib/utils";
import { dia, hora } from "@/lib/datas";
import { plural } from "@/lib/plural";
import { RolaXFoco } from "@/components/ui/rola-x-foco";

export type QItem = {
  position: number;
  domain: string;
  question: string;
  evidence_hint: string | null;
  mandatory?: boolean;
  rationale?: string | null;
  na_allowed?: boolean;
  gate_question?: string | null;
  detail_label?: string | null;
};
type Draft = { answer: string; comment: string; evidence: string; na: string; gate: string; detail: string };
const EMPTY: Draft = { answer: "", comment: "", evidence: "", na: "", gate: "", detail: "" };
type SaveState = "idle" | "saving" | "saved" | "error";

const TYPING_DELAY_MS = 1200;
const time = (iso: string) => hora(iso);
const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const day = (iso: string) => dia(iso);

/**
 * Vendor questionnaire (U1, mockups approved on 20/12/2026). Shows only the
 * field each answer needs, groups questions in sections with their own
 * progress, saves each question by itself and ends in a review step that lists
 * what still blocks sending. The rules live in the database; this screen only
 * guides (see lib/vendors/questionnaire-review.ts).
 */
export function QuestionnaireForm(props: {
  assessmentId: string;
  contactName: string;
  readOnly: boolean;
  items: QItem[];
  answers: {
    position: number;
    answer: string;
    comment: string | null;
    evidence_note: string | null;
    na_justification: string | null;
    gate_answer?: string | null;
    detail?: string | null;
  }[];
  files: AnswerFile[];
  integration: { answer: string | null; scenarios: string[] } | null;
  domainLabels: Record<string, string>;
  answerLabels: Record<string, string>;
  integrationAnswers: Record<string, string>;
  integrationScenarios: Record<string, string>;
}) {
  const { assessmentId, readOnly, items, files } = props;
  const [drafts, setDrafts] = useState<Record<number, Draft>>(() =>
    Object.fromEntries(
      props.answers.map((a) => [
        a.position,
        {
          answer: a.answer,
          comment: a.comment ?? "",
          evidence: a.evidence_note ?? "",
          na: a.na_justification ?? "",
          gate: a.gate_answer ?? "",
          detail: a.detail ?? "",
        },
      ]),
    ),
  );
  const [state, setState] = useState<Record<number, SaveState>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [openComment, setOpenComment] = useState<Record<number, boolean>>({});
  const [integ, setInteg] = useState(() => ({ answer: props.integration?.answer ?? "", scenarios: props.integration?.scenarios ?? [] }));
  const [integState, setIntegState] = useState<SaveState>("idle");
  const [integError, setIntegError] = useState<string | null>(null);
  const [declared, setDeclared] = useState(false);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const latest = useRef(drafts);
  latest.current = drafts;

  const filesAt = useCallback((p: number) => files.filter((f) => f.position === p).length, [files]);
  const sections = useMemo(() => buildSections(items, props.domainLabels), [items, props.domainLabels]);
  const reviewAnswers: ReviewAnswer[] = Object.entries(drafts)
    .filter(([, d]) => d.answer || d.gate)
    .map(([p, d]) => ({ position: Number(p), answer: d.answer, evidence_note: d.evidence, na_justification: d.na, gate_answer: d.gate, detail: d.detail }));
  const pending = pendingList(items, reviewAnswers, filesAt, sections);
  const totalDone = items.length - pending.length;
  const saving = Object.values(state).includes("saving") || integState === "saving";
  const failed = Object.values(state).includes("error") || integState === "error";

  const save = useCallback(
    async (position: number) => {
      const d = latest.current[position];
      if (!d || (!d.answer && d.gate !== "nao") || readOnly) return;
      setState((s) => ({ ...s, [position]: "saving" }));
      const res = await vendorSaveAnswer(assessmentId, position, d);
      if (res.ok) {
        setState((s) => ({ ...s, [position]: "saved" }));
        setErrors(({ [position]: _drop, ...rest }) => rest);
        setLastSaved(res.savedAt);
      } else {
        setState((s) => ({ ...s, [position]: "error" }));
        setErrors((e) => ({ ...e, [position]: res.error }));
      }
    },
    [assessmentId, readOnly],
  );

  // Flush pending text saves if the tab is hidden or closed.
  useEffect(() => {
    const flush = () => {
      for (const [p, t] of Object.entries(timers.current)) {
        clearTimeout(t);
        delete timers.current[Number(p)];
        void save(Number(p));
      }
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [save]);

  function update(position: number, patch: Partial<Draft>, now: boolean) {
    setDrafts((d) => {
      const next = { ...d, [position]: { ...(d[position] ?? EMPTY), ...patch } };
      latest.current = next;
      return next;
    });
    clearTimeout(timers.current[position]);
    if (now) {
      delete timers.current[position];
      void save(position);
    } else {
      timers.current[position] = setTimeout(() => {
        delete timers.current[position];
        void save(position);
      }, TYPING_DELAY_MS);
    }
  }

  function flushOne(position: number) {
    if (timers.current[position]) {
      clearTimeout(timers.current[position]);
      delete timers.current[position];
      void save(position);
    }
  }

  async function saveIntegration(next: { answer: string; scenarios: string[] }) {
    setInteg(next);
    if (!next.answer || readOnly) return;
    setIntegState("saving");
    const res = await vendorSaveIntegration(next.answer, next.scenarios);
    if (res.ok) {
      setIntegState("saved");
      setIntegError(null);
      setLastSaved(res.savedAt);
    } else {
      setIntegState("error");
      setIntegError(res.error);
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
      <RolaXFoco />
      <nav aria-label="Seções do questionário" className="min-w-0 md:sticky md:top-4 md:self-start">
        <Card className="space-y-3 p-3">
          <div className="text-xs text-muted-foreground" role="status" aria-live="polite">
            {readOnly ? (
              "Somente leitura"
            ) : saving ? (
              <span className="flex items-center gap-1"><Loader2 className="size-3 animate-spin" aria-hidden="true" /> Salvando…</span>
            ) : failed ? (
              <span className="flex items-center gap-1 text-destructive"><CircleAlert className="size-3" aria-hidden="true" /> Algo não foi salvo</span>
            ) : lastSaved ? (
              <span className="flex items-center gap-1"><CircleCheck className="size-3 text-success" aria-hidden="true" /> Salvo automaticamente às {time(lastSaved)}</span>
            ) : (
              "Cada resposta é salva sozinha"
            )}
          </div>
          <div>
            <div className="mb-1 flex justify-between text-xs"><span>Prontas para enviar</span><span className="tabular-nums">{totalDone}/{items.length}</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={totalDone} aria-valuemin={0} aria-valuemax={items.length} aria-label="Perguntas prontas para enviar">
              <div className="h-full rounded-full bg-primary" style={{ width: `${items.length ? (totalDone / items.length) * 100 : 0}%` }} />
            </div>
          </div>
          <ol className="flex gap-1 rola-x relative overflow-x-auto text-sm md:flex-col md:overflow-visible">
            <li className="shrink-0">
              <a href="#integracao" className="flex justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted">
                <span>Integração</span>
                <span className="tabular-nums text-muted-foreground">{integ.answer ? "1/1" : "0/1"}</span>
              </a>
            </li>
            {sections.map((s) => {
              const pr = sectionProgress(s, items, reviewAnswers, filesAt);
              return (
                <li key={s.key} className="shrink-0">
                  <a href={`#s-${s.key}`} className="flex justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted">
                    <span className={cn(s.key === "obrigatorios" && "font-medium")}>{s.title}</span>
                    <span className={cn("tabular-nums", pr.done === pr.total ? "text-success" : "text-muted-foreground")}>{pr.done}/{pr.total}</span>
                  </a>
                </li>
              );
            })}
            {!readOnly && (
              <li className="shrink-0">
                <a href="#revisar" className="flex justify-between gap-2 rounded px-2 py-1.5 font-medium text-primary hover:bg-muted">
                  Revisar e enviar
                </a>
              </li>
            )}
          </ol>
        </Card>
      </nav>

      <div className="min-w-0 space-y-8">
        <section id="integracao" aria-labelledby="h-integracao" className="scroll-mt-4 space-y-3">
          <h2 id="h-integracao" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Integração entre sistemas</h2>
          <Card className="space-y-3 p-4">
            <fieldset disabled={readOnly} className="space-y-3">
              <legend className="text-sm font-medium">
                O seu sistema vai se integrar aos sistemas internos da nossa empresa (troca de dados ou conexão direta)? Uso só pelo navegador, sem
                ligação com nossos sistemas, é &quot;não&quot;.
              </legend>
              <div className="flex flex-wrap gap-2">
                {Object.entries(props.integrationAnswers).map(([k, l]) => (
                  <label key={k} className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                    <input type="radio" name="integration_answer" value={k} checked={integ.answer === k} onChange={() => saveIntegration({ ...integ, answer: k })} className="size-4" />
                    {l}
                  </label>
                ))}
              </div>
              {integ.answer === "sim" && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Como (marque todos que se aplicam):</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(props.integrationScenarios).map(([k, l]) => (
                      <label key={k} className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={integ.scenarios.includes(k)}
                          onChange={(e) =>
                            saveIntegration({ ...integ, scenarios: e.target.checked ? [...integ.scenarios, k] : integ.scenarios.filter((x) => x !== k) })
                          }
                          className="mt-0.5 size-4"
                        />
                        {l}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {integError && <p className="text-xs text-destructive" role="alert">{integError}</p>}
            </fieldset>
          </Card>
        </section>

        {sections.map((s) => (
          <section key={s.key} id={`s-${s.key}`} aria-labelledby={`h-${s.key}`} className="scroll-mt-4 space-y-3">
            <h2 id={`h-${s.key}`} className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{s.title}</h2>
            {s.key === "obrigatorios" && (
              <p className="text-sm text-muted-foreground">
                Sem estes itens a contratação não segue, salvo aprovação formal da empresa. Responda primeiro e anexe a evidência.
              </p>
            )}
            {s.positions.map((p) => {
              const i = items.find((x) => x.position === p)!;
              const d = drafts[p] ?? EMPTY;
              const its = files.filter((f) => f.position === p);
              const touched = !!(d.answer || d.gate);
              const miss = touched
                ? missingFor(i, { position: p, answer: d.answer, evidence_note: d.evidence, na_justification: d.na, gate_answer: d.gate, detail: d.detail }, its.length)
                : [];
              // U2 (061): pergunta de entrada. "Não" encerra a pergunta (o banco grava N/A e o analista dá o parecer).
              const gated = !!i.gate_question;
              const closedByGate = gated && d.gate === "nao";
              const showMain = !gated || d.gate === "sim";
              const needsFile = showMain && (d.answer === "sim" || d.answer === "parcial");
              const showComment = showMain && (d.answer === "nao" || openComment[p] || !!d.comment);
              return (
                <Card key={p} id={`q-${p}`} className={cn("scroll-mt-4 space-y-3 p-4", !readOnly && miss.length > 0 && "border-warning/60")}>
                  <fieldset disabled={readOnly} className="space-y-3">
                    <legend className="text-sm font-medium">
                      <span className="mr-1 tabular-nums text-muted-foreground">{p}.</span>
                      {/* Com pergunta de entrada, ela vem primeiro; a pergunta principal só aparece com "Sim". */}
                      {gated ? i.gate_question : i.question}
                      {i.mandatory && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning">
                          <ShieldAlert className="size-3" aria-hidden="true" /> Obrigatório
                        </span>
                      )}
                      {i.rationale && <span className="mt-1 block text-xs font-normal text-muted-foreground">Por que exigimos: {i.rationale}</span>}
                    </legend>
                    {gated && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={i.gate_question ?? undefined}>
                          {[
                            ["sim", "Sim"],
                            ["nao", "Não"],
                          ].map(([k, l]) => (
                            <label key={k} className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                              <input
                                type="radio"
                                name={`g-${p}`}
                                value={k}
                                checked={d.gate === k}
                                onChange={() => update(p, k === "nao" ? { gate: k, answer: "" } : { gate: k, answer: d.answer === "na" ? "" : d.answer }, k === "nao" || !!d.answer)}
                                className="size-4"
                              />
                              {l}
                            </label>
                          ))}
                        </div>
                        {closedByGate && (
                          <p className="text-xs text-muted-foreground">
                            Pergunta encerrada: fica como &quot;não se aplica&quot;, e o analista confirma na revisão.
                          </p>
                        )}
                      </div>
                    )}
                    {gated && showMain && <p className="border-l-2 border-primary/40 pl-3 text-sm font-medium">{i.question}</p>}
                    {showMain && (
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(props.answerLabels)
                        .filter(([k]) => k !== "na" || (i.na_allowed !== false && !gated))
                        .map(([k, l]) => (
                          <label key={k} className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                            <input type="radio" name={`a-${p}`} value={k} checked={d.answer === k} onChange={() => update(p, { answer: k }, !gated || !!d.gate)} className="size-4" />
                            {l}
                          </label>
                        ))}
                    </div>
                    )}
                    {showMain && i.na_allowed === false && !gated && (
                      <p className="text-xs text-muted-foreground">Controle de bloqueio ou obrigatório: não aceita N/A.</p>
                    )}

                    {needsFile && (
                      <div className="space-y-1">
                        <label htmlFor={`e-${p}`} className="text-xs text-muted-foreground">
                          O que o arquivo comprova{i.evidence_hint && ` (ex.: ${i.evidence_hint})`}
                        </label>
                        <Input id={`e-${p}`} value={d.evidence} maxLength={500} onChange={(e) => update(p, { evidence: e.target.value }, false)} onBlur={() => flushOne(p)} />
                      </div>
                    )}
                    {needsFile && i.detail_label && (
                      <div className="space-y-1">
                        <label htmlFor={`d-${p}`} className="text-xs text-muted-foreground">{i.detail_label}</label>
                        <Textarea id={`d-${p}`} value={d.detail} maxLength={2000} rows={2} onChange={(e) => update(p, { detail: e.target.value }, false)} onBlur={() => flushOne(p)} />
                      </div>
                    )}
                    {showMain && d.answer === "na" && i.na_allowed !== false && !gated && (
                      <div className="space-y-1">
                        <label htmlFor={`n-${p}`} className="text-xs text-muted-foreground">Por que não se aplica (justificativa técnica, mín. 10 caracteres)</label>
                        <Input id={`n-${p}`} value={d.na} maxLength={1000} onChange={(e) => update(p, { na: e.target.value }, false)} onBlur={() => flushOne(p)} />
                      </div>
                    )}
                    {showComment ? (
                      <div className="space-y-1">
                        <label htmlFor={`c-${p}`} className="text-xs text-muted-foreground">
                          {d.answer === "nao" ? "Plano ou prazo para atender (opcional)" : "Comentário (opcional)"}
                        </label>
                        <Textarea id={`c-${p}`} value={d.comment} maxLength={2000} rows={2} onChange={(e) => update(p, { comment: e.target.value }, false)} onBlur={() => flushOne(p)} />
                      </div>
                    ) : (
                      showMain &&
                      d.answer &&
                      !readOnly && (
                        <button type="button" onClick={() => setOpenComment((o) => ({ ...o, [p]: true }))} className="inline-flex min-h-11 items-center gap-1 text-xs text-primary hover:underline">
                          <MessageSquarePlus className="size-3" aria-hidden="true" /> Adicionar comentário
                        </button>
                      )
                    )}
                  </fieldset>

                  {its.length > 0 && (
                    <ul className="space-y-1 text-sm">
                      {its.map((f) => (
                        <li key={f.id}>
                          <a href={`/evidencia/${f.id}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                            <FileDown className="size-4" aria-hidden="true" /> {f.file_name}
                          </a>
                          <span className="ml-2 text-xs text-muted-foreground">{formatBytes(f.size_bytes)} · {day(f.created_at)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {needsFile && !readOnly && <AnswerFiles assessmentId={assessmentId} position={p} alreadySent={its.length} />}

                  {!readOnly && (errors[p] || miss.length > 0) && (
                    <p className={cn("text-xs font-medium", errors[p] ? "text-destructive" : "text-warning")} role={errors[p] ? "alert" : undefined}>
                      {errors[p] ?? capitalize(`${miss.map((m) => MISSING_LABEL[m]).join("; ")}.`)}
                    </p>
                  )}
                </Card>
              );
            })}
          </section>
        ))}

        {!readOnly && (
          <section id="revisar" aria-labelledby="h-revisar" className="scroll-mt-4 space-y-3">
            <h2 id="h-revisar" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Revisar e enviar</h2>
            <Card className="space-y-4 p-4">
              {pending.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">{pending.length === 1 ? "Falta" : "Faltam"} {plural(pending.length, "pergunta", "perguntas")} para liberar o envio:</p>
                  <ul className="space-y-1 text-sm">
                    {pending.map((x) => (
                      <li key={x.position}>
                        <a href={`#q-${x.position}`} className="text-primary hover:underline">Pergunta {x.position}</a>
                        <span className="text-muted-foreground"> · {x.section} · {x.missing.map((m) => MISSING_LABEL[m]).join("; ")}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <Alert variant="info" role="status">
                  <CircleCheck aria-hidden="true" />
                  <span>Todas as perguntas estão respondidas, com arquivo e justificativa onde precisa.</span>
                </Alert>
              )}
              {!integ.answer && <p className="text-sm text-muted-foreground">A pergunta de integração entre sistemas ainda está em branco. Ela não bloqueia o envio, mas ajuda o analista.</p>}
              <form action={vendorSubmitAssessment.bind(null, assessmentId)} className="space-y-3">
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="declaro" value="sim" checked={declared} onChange={(e) => setDeclared(e.target.checked)} className="mt-0.5 size-4" />
                  <span>
                    Eu, <strong>{props.contactName}</strong>, declaro que as respostas e os arquivos refletem os controles em vigor hoje. O envio fica
                    registrado com o meu acesso, a data e a hora.
                  </span>
                </label>
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {saving && <span className="mr-auto text-xs text-muted-foreground">Aguarde terminar de salvar…</span>}
                  {failed && !saving && <span className="mr-auto text-xs text-destructive">Corrija o que não foi salvo antes de enviar.</span>}
                  <Button type="submit" disabled={pending.length > 0 || !declared || saving || failed}>
                    Enviar respostas
                  </Button>
                </div>
              </form>
            </Card>
          </section>
        )}
      </div>
    </div>
  );
}
